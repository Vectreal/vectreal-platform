import { createHash } from 'node:crypto'

import {
	apiFailureSchema,
	apiSuccessSchema,
	scenePublicationSchema
} from '@vctrl/sdk'
import { RouterContextProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SceneChangedError } from '../../../lib/domain/access/scene-lock.server'
import { agentActorContext } from '../../../lib/domain/agent/agent-actor-context'
import { EntitlementRequiredError } from '../../../lib/domain/billing/entitlement-required-error'
import { QuotaExceededError } from '../../../lib/domain/billing/quota-exceeded-error'
import { resolveRefusalReader } from '../../../lib/domain/billing/upgrade-action.server'
import { action } from './scenes.$sceneId.publication'

import type { StagedMutation } from '../../../lib/domain/agent/agent-idempotency.server'
import type { Route } from './+types/scenes.$sceneId.publication'

const mocks = vi.hoisted(() => ({
	ModelFileRequiredError: class ModelFileRequiredError extends Error {},
	recordAgentAudit: vi.fn(),
	withIdempotency: vi.fn(),
	resolveSceneMembership: vi.fn(),
	requirePublishEntitlement: vi.fn(),
	assertPublishLimits: vi.fn(),
	lockScene: vi.fn(),
	storePublishedGlb: vi.fn(),
	reclaimUploadBatch: vi.fn(),
	publishSceneWithin: vi.fn(),
	revokeScenePublicationWithin: vi.fn(),
	collectUnreferencedAssets: vi.fn()
}))

// The gate is held to every route by tests/agent-api-routes.spec.ts; a
// handler here runs on the actor the gate would have put in context.
// What a refusal offers is resolved against the database; its rules are
// held by upgrade-action.spec.ts, and this route only has to pass it on.
vi.mock('../../../lib/domain/billing/upgrade-action.server', () => ({
	resolveRefusalReader: vi.fn(async () => ({
		managesBilling: true,
		upgrade: null
	}))
}))
vi.mock('../../../lib/domain/agent/agent-request.server', () => ({
	agentGate: vi.fn()
}))

const contextFor = (actor: unknown) =>
	new RouterContextProvider(new Map([[agentActorContext, actor]]))
vi.mock(
	'../../../lib/domain/access/scene-lock.server',
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import('../../../lib/domain/access/scene-lock.server')
		>()),
		lockScene: mocks.lockScene
	})
)
vi.mock('../../../lib/domain/agent/agent-audit.server', () => ({
	recordAgentAudit: mocks.recordAgentAudit
}))
vi.mock('../../../lib/domain/agent/agent-idempotency.server', () => ({
	withIdempotency: mocks.withIdempotency
}))
vi.mock('../../../lib/domain/dashboard/dashboard-permissions.server', () => ({
	resolveSceneMembership: mocks.resolveSceneMembership
}))
vi.mock(
	'../../../lib/domain/scene/server/scene-publish.operations.server',
	() => ({
		requirePublishEntitlement: mocks.requirePublishEntitlement,
		assertPublishLimits: mocks.assertPublishLimits
	})
)
vi.mock(
	'../../../lib/domain/scene/server/scene-upload.operations.server',
	() => ({
		storePublishedGlb: mocks.storePublishedGlb
	})
)
vi.mock('../../../lib/domain/asset/asset-reclaim.server', () => ({
	reclaimUploadBatch: mocks.reclaimUploadBatch
}))
vi.mock(
	'../../../lib/domain/scene/server/scene-settings-service.server',
	() => ({
		ModelFileRequiredError: mocks.ModelFileRequiredError,
		sceneSettingsService: {
			publishSceneWithin: mocks.publishSceneWithin,
			revokeScenePublicationWithin: mocks.revokeScenePublicationWithin,
			collectUnreferencedAssets: mocks.collectUnreferencedAssets
		}
	})
)

/** The smallest valid GLB: a JSON chunk and nothing else. */
function glbBytes(): Uint8Array<ArrayBuffer> {
	const json = new TextEncoder().encode(
		JSON.stringify({ asset: { version: '2.0' } })
	)
	const chunk = new Uint8Array(Math.ceil(json.byteLength / 4) * 4).fill(0x20)
	chunk.set(json)
	const out = new Uint8Array(20 + chunk.byteLength)
	const view = new DataView(out.buffer)
	view.setUint32(0, 0x46546c67, true)
	view.setUint32(4, 2, true)
	view.setUint32(8, out.byteLength, true)
	view.setUint32(12, chunk.byteLength, true)
	view.setUint32(16, 0x4e4f534a, true)
	out.set(chunk, 20)
	return out
}

const SCENE = '3f2b6c1e-8a4d-4e7b-9c1a-2d5e6f7a8b9c'
const PROJECT = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const url = `https://vectreal.com/api/v1/scenes/${SCENE}/publication`
const actor = {
	grantId: 'grant-1',
	userId: 'user-1',
	organizationId: 'org-1',
	role: 'member',
	scopes: ['projects:read', 'scenes:publish']
}
const tx = { transaction: 'tx' }
const publishedAt = new Date('2026-10-19T08:00:00.000Z')

const post = (file: Blob | string | null = new Blob([glbBytes()])) => {
	const form = new FormData()
	if (file !== null) form.set('file', file)
	return new Request(url, { method: 'POST', body: form })
}
const postJson = (body: unknown) =>
	new Request(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
		body: JSON.stringify(body)
	})
const del = () => new Request(url, { method: 'DELETE' })

const act = (request: Request, sceneId = SCENE) =>
	action({
		request,
		params: { sceneId },
		context: contextFor(actor)
	} as unknown as Route.ActionArgs)

async function refusal(promise: Promise<unknown>) {
	const thrown = await promise.then(
		(value) => value,
		(error: unknown) => error
	)
	expect(thrown).toBeInstanceOf(Response)
	const response = thrown as Response
	return { response, body: apiFailureSchema.parse(await response.json()) }
}

/** The attempts `withIdempotency` would have undone. */
let undone: unknown[]

/** Runs a mutation the way `withIdempotency` does, minus the key table. */
async function runMutation(
	mutation: StagedMutation<unknown> | ((t: unknown) => Promise<Response>)
) {
	if (typeof mutation === 'function') return mutation(tx)
	const attempt = { claimId: 'claim-1' }
	const prepared = await mutation.prepare(attempt)
	const response =
		prepared instanceof Response
			? prepared
			: await mutation.run(tx as never, prepared)
	if (!response.ok) {
		await mutation.undo(attempt)
		undone.push(attempt)
	}
	return response
}

/** The scene as resolved for this user and operation. */
const sceneFor = (operation: string) =>
	expect.objectContaining({
		operation,
		sceneId: SCENE,
		projectId: PROJECT,
		userId: 'user-1'
	})

beforeEach(() => {
	for (const fn of Object.values(mocks)) {
		if ('mockReset' in fn) fn.mockReset()
	}
	mocks.resolveSceneMembership.mockResolvedValue({
		organizationId: 'org-1',
		projectId: PROJECT,
		role: 'member',
		isResourceOwner: false
	})
	mocks.requirePublishEntitlement.mockResolvedValue({
		granted: true,
		effectivePlan: 'pro'
	})
	mocks.assertPublishLimits.mockResolvedValue(undefined)
	mocks.storePublishedGlb.mockResolvedValue({ assetId: 'asset-glb' })
	mocks.publishSceneWithin.mockResolvedValue({
		record: { publishedAt },
		releasedAssetIds: ['asset-old', 'asset-old-bake']
	})
	mocks.revokeScenePublicationWithin.mockResolvedValue([
		'asset-live',
		'asset-live-bake'
	])
	mocks.collectUnreferencedAssets.mockResolvedValue(undefined)
	mocks.recordAgentAudit.mockResolvedValue(undefined)
	mocks.reclaimUploadBatch.mockResolvedValue([])
	undone = []
	mocks.withIdempotency.mockImplementation((_options, mutation) =>
		runMutation(mutation)
	)
})

describe('POST /api/v1/scenes/:sceneId/publication', () => {
	it('stores the GLB, publishes on the transaction, audits it, answers 200 and then collects the GLB it replaced', async () => {
		const request = post()

		const response = await act(request)

		expect(mocks.withIdempotency).toHaveBeenCalledWith(
			{
				grantId: 'grant-1',
				request,
				payload: {
					sceneId: SCENE,
					fileSha256: createHash('sha256').update(glbBytes()).digest('hex')
				}
			},
			expect.objectContaining({ prepare: expect.any(Function) })
		)
		expect(mocks.requirePublishEntitlement).toHaveBeenCalledWith('org-1')
		expect(mocks.storePublishedGlb).toHaveBeenCalledWith({
			scene: sceneFor('scene:publish'),
			bytes: glbBytes(),
			requestId: 'claim-1'
		})
		expect(mocks.assertPublishLimits).toHaveBeenCalledWith(tx, {
			sceneId: SCENE,
			projectId: PROJECT,
			organizationId: 'org-1',
			effectivePlan: 'pro',
			publishedAssetId: 'asset-glb'
		})
		expect(mocks.lockScene).toHaveBeenCalledWith(tx, sceneFor('scene:publish'))
		expect(mocks.lockScene.mock.invocationCallOrder[0]).toBeLessThan(
			mocks.assertPublishLimits.mock.invocationCallOrder[0]
		)
		expect(mocks.publishSceneWithin).toHaveBeenCalledWith(tx, {
			scene: sceneFor('scene:publish'),
			publishedAssetId: 'asset-glb'
		})
		expect(mocks.recordAgentAudit).toHaveBeenCalledWith(
			tx,
			actor,
			'scene:publish',
			SCENE
		)
		expect(response.status).toBe(200)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
		const body = await response.json()
		expect(apiSuccessSchema(scenePublicationSchema).parse(body).data).toEqual({
			publication: {
				sceneId: SCENE,
				status: 'published',
				publishedAt: publishedAt.toISOString()
			}
		})
		expect(mocks.collectUnreferencedAssets).toHaveBeenCalledWith([
			'asset-old',
			'asset-old-bake'
		])
		expect(
			mocks.collectUnreferencedAssets.mock.invocationCallOrder[0]
		).toBeGreaterThan(mocks.publishSceneWithin.mock.invocationCallOrder[0])
	})

	it('publishes with the live model on a JSON body, storing and measuring nothing', async () => {
		const response = await act(postJson({ model: 'live' }))

		expect(response.status).toBe(200)
		expect(mocks.withIdempotency.mock.calls[0][0].payload).toEqual({
			sceneId: SCENE,
			model: 'live'
		})
		expect(mocks.requirePublishEntitlement).toHaveBeenCalledWith('org-1')
		expect(mocks.storePublishedGlb).not.toHaveBeenCalled()
		expect(mocks.assertPublishLimits).not.toHaveBeenCalled()
		expect(mocks.publishSceneWithin).toHaveBeenCalledWith(tx, {
			scene: sceneFor('scene:publish'),
			publishedAssetId: undefined
		})
	})

	it('answers 409 model_file_required when the live model does not fit', async () => {
		mocks.publishSceneWithin.mockRejectedValue(
			new mocks.ModelFileRequiredError()
		)

		const { response, body } = await refusal(act(postJson({ model: 'live' })))

		expect(response.status).toBe(409)
		expect(body.code).toBe('model_file_required')
		expect(mocks.recordAgentAudit).not.toHaveBeenCalled()
		expect(mocks.collectUnreferencedAssets).not.toHaveBeenCalled()
	})

	it.each([[{}], [{ model: 'other' }], [{ model: 'live', file: 'x' }], [null]])(
		'refuses the JSON body %j, publishing nothing',
		async (body) => {
			const { response } = await refusal(act(postJson(body)))

			expect(response.status).toBe(400)
			expect(mocks.withIdempotency).not.toHaveBeenCalled()
		}
	)

	it('collects nothing for a replay, whose change committed long ago', async () => {
		mocks.withIdempotency.mockResolvedValue(
			Response.json({ success: true, data: {} }, { status: 200 })
		)

		await act(post())

		expect(mocks.collectUnreferencedAssets).not.toHaveBeenCalled()
	})

	it('collects nothing when the publish did not succeed', async () => {
		mocks.withIdempotency.mockImplementation(async (_options, mutation) => {
			await runMutation(mutation)
			return new Response('boom', { status: 503 })
		})

		await act(post())

		expect(mocks.collectUnreferencedAssets).not.toHaveBeenCalled()
	})

	it('reclaims its own upload batch when the attempt is undone', async () => {
		await act(post())
		const mutation: StagedMutation<unknown> =
			mocks.withIdempotency.mock.calls[0][1]

		await mutation.undo({ claimId: 'claim-7' })

		expect(mocks.reclaimUploadBatch).toHaveBeenCalledWith({
			requestId: 'claim-7',
			projectId: PROJECT
		})
	})

	it.each([
		[
			'read-only billing',
			new EntitlementRequiredError({
				organizationId: 'org-1',
				entitlementKey: 'scene_publish',
				plan: 'pro',
				billingState: 'unpaid',
				upgradeTo: null,
				message:
					'Publishing is unavailable: payment required to restore access.'
			}),
			402,
			'payment_required'
		],
		[
			'a plan without publishing',
			new EntitlementRequiredError({
				organizationId: 'org-1',
				entitlementKey: 'scene_publish',
				plan: 'free',
				billingState: 'none',
				upgradeTo: 'pro',
				message: 'Publishing is not available on your current plan.'
			}),
			403,
			'insufficient_plan'
		]
	])('refuses %s before storing anything', async (_, error, status, code) => {
		mocks.requirePublishEntitlement.mockRejectedValue(error)

		const response = await act(post())

		expect(response.status).toBe(status)
		expect(apiFailureSchema.parse(await response.json()).code).toBe(code)
		expect(mocks.storePublishedGlb).not.toHaveBeenCalled()
		expect(mocks.publishSceneWithin).not.toHaveBeenCalled()
	})

	it('answers a publish limit as a kept 403, publishes nothing and undoes the upload', async () => {
		mocks.assertPublishLimits.mockRejectedValue(
			new QuotaExceededError({
				organizationId: 'org-1',
				limitKey: 'scenes_published_concurrent',
				currentValue: 3,
				limit: 3,
				plan: 'free',
				upgradeTo: 'pro',
				message: 'Free plan limit reached.'
			})
		)

		const response = await act(post())

		expect(response.status).toBe(403)
		const body = await response.json()
		expect(body).toMatchObject({
			code: 'quota_exceeded',
			quota: { limitKey: 'scenes_published_concurrent' }
		})
		expect(resolveRefusalReader).toHaveBeenCalledOnce()
		expect(mocks.publishSceneWithin).not.toHaveBeenCalled()
		expect(mocks.recordAgentAudit).not.toHaveBeenCalled()
		expect(undone).toHaveLength(1)
		expect(mocks.collectUnreferencedAssets).not.toHaveBeenCalled()
	})

	it('lets any other failure propagate', async () => {
		const failure = new Error('storage down')
		mocks.storePublishedGlb.mockRejectedValue(failure)

		await expect(act(post())).rejects.toBe(failure)
	})

	it.each([
		['without a file', null],
		['with the file as text', 'glb'],
		['whose file is not a GLB', new Blob(['{}'])]
	])('refuses a body %s with 400, before taking a key', async (_, file) => {
		const { response, body } = await refusal(act(post(file)))

		expect(response.status).toBe(400)
		expect(body.code).toBe('invalid_request')
		expect(mocks.withIdempotency).not.toHaveBeenCalled()
	})
})

describe('DELETE /api/v1/scenes/:sceneId/publication', () => {
	it('takes the scene offline on the transaction, audits it, answers 200 and then collects the GLB', async () => {
		const request = del()

		const response = await act(request)

		expect(mocks.withIdempotency).toHaveBeenCalledWith(
			{ grantId: 'grant-1', request, payload: { sceneId: SCENE } },
			expect.any(Function)
		)
		expect(mocks.revokeScenePublicationWithin).toHaveBeenCalledWith(
			tx,
			sceneFor('scene:unpublish')
		)
		expect(mocks.recordAgentAudit).toHaveBeenCalledWith(
			tx,
			actor,
			'scene:unpublish',
			SCENE
		)
		expect(mocks.requirePublishEntitlement).not.toHaveBeenCalled()
		const body = await response.json()
		expect(apiSuccessSchema(scenePublicationSchema).parse(body).data).toEqual({
			publication: { sceneId: SCENE, status: 'draft', publishedAt: null }
		})
		expect(mocks.collectUnreferencedAssets).toHaveBeenCalledWith([
			'asset-live',
			'asset-live-bake'
		])
	})

	it('answers a scene that was never published as a draft and collects nothing', async () => {
		mocks.revokeScenePublicationWithin.mockResolvedValue([])

		const response = await act(del())

		expect(response.status).toBe(200)
		expect(mocks.collectUnreferencedAssets).not.toHaveBeenCalled()
	})

	it('collects nothing for a replay', async () => {
		mocks.withIdempotency.mockResolvedValue(
			Response.json({ success: true, data: {} }, { status: 200 })
		)

		await act(del())

		expect(mocks.collectUnreferencedAssets).not.toHaveBeenCalled()
	})
})

describe('/api/v1/scenes/:sceneId/publication, either method', () => {
	it.each([
		['the user cannot see', null, SCENE],
		[
			"is in another organization than the grant's",
			{ organizationId: 'org-2', projectId: PROJECT, role: 'owner' },
			SCENE
		]
	])('answers 404 for a scene %s', async (_, membership, sceneId) => {
		mocks.resolveSceneMembership.mockResolvedValue(membership)

		const { response, body } = await refusal(act(post(), sceneId))

		expect(response.status).toBe(404)
		expect(body.code).toBe('not_found')
		expect(mocks.withIdempotency).not.toHaveBeenCalled()
	})

	it('answers 404 for a scene id that is not a uuid, without a query', async () => {
		const { response } = await refusal(act(del(), 'not-a-uuid'))

		expect(response.status).toBe(404)
		expect(mocks.resolveSceneMembership).not.toHaveBeenCalled()
	})

	it.each([
		['publish', post],
		['unpublish', del]
	])("refuses to %s with 403 when the user's role may not", async (_, make) => {
		mocks.resolveSceneMembership.mockResolvedValue({
			organizationId: 'org-1',
			projectId: PROJECT,
			role: 'guest'
		})

		const { response, body } = await refusal(act(make()))

		expect(response.status).toBe(403)
		expect(body.code).toBe('insufficient_role')
		expect(mocks.withIdempotency).not.toHaveBeenCalled()
	})
})

it.each([
	['publish', 'publishSceneWithin', () => act(post())],
	['take offline', 'revokeScenePublicationWithin', () => act(del())]
] as const)(
	'answers 409 scene_busy to a %s when the scene moved since it was checked',
	async (_, write, send) => {
		mocks[write].mockRejectedValue(new SceneChangedError())

		const { response, body } = await refusal(send())

		expect(response.status).toBe(409)
		expect(body.code).toBe('scene_busy')
	}
)
