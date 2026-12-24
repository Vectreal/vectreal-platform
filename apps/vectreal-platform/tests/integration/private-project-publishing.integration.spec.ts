/**
 * Saving and publishing in a private project, with saves private and not: a
 * member who cannot open it gets nothing but 404, and an external person
 * publishes where they were added. Through the v1 routes and the Publisher's
 * own, against real tables.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at; see
 * `asset-reference-counting.integration.spec.ts`.
 */

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { eq, inArray } from 'drizzle-orm'
import { RouterContextProvider } from 'react-router'
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import { agentActorContext } from '../../app/lib/domain/agent/agent-actor-context'
import {
	createSaveAccessWorld,
	type SaveAccessWorld
} from './scene-save-access-world'

import type { AgentActor } from '../../app/lib/domain/agent/agent-actor.server'

// The gate is held to every route by tests/agent-api-routes.spec.ts; a
// handler here runs on the actor the gate would have put in context.
vi.mock('../../app/lib/domain/agent/agent-request.server', () => ({
	agentGate: vi.fn()
}))

const BOX = readFileSync(
	join(
		import.meta.dirname,
		'../../../..',
		'packages/viewer-e2e/src/consumer-template/public/box.glb'
	)
)
/** In the organization, but not in the project; and only in the project. */
const PEOPLE = { outsider: 'member', external: 'external' } as const
type Person = keyof typeof PEOPLE

describe.each([
	['on', 'true'],
	['off', '']
])('in a private project, with private saves %s', (_, setting) => {
	let world: SaveAccessWorld
	let settingsRoute: typeof import('../../app/routes/api/v1/scenes.$sceneId.settings')
	let publicationRoute: typeof import('../../app/routes/api/v1/scenes.$sceneId.publication')
	let liveSettings: (sceneId: string) => Promise<unknown>
	const ids = { outsider: randomUUID(), external: randomUUID() }
	const grants = { outsider: randomUUID(), external: randomUUID() }

	const send = async (
		person: Person,
		route: 'settings' | 'publication',
		sceneId: string,
		method: 'GET' | 'PATCH' | 'POST',
		json?: unknown
	) => {
		const body = new FormData()
		body.set('file', new Blob([BOX]))
		const args = {
			request: new Request(
				`https://vectreal.com/api/v1/scenes/${sceneId}/${route}`,
				method === 'GET'
					? {}
					: {
							method,
							headers: {
								'Idempotency-Key': `"${randomUUID()}"`,
								...(json ? { 'Content-Type': 'application/json' } : {})
							},
							body: json ? JSON.stringify(json) : body
						}
			),
			params: { sceneId },
			context: new RouterContextProvider(
				new Map([
					[
						agentActorContext,
						{
							userId: ids[person],
							email: null,
							clientId: 'client-1',
							grantId: grants[person],
							organizationId: world.full.organizationId,
							organizationName: 'Full',
							role: PEOPLE[person],
							scopes: ['projects:read', 'scenes:write', 'scenes:publish']
						} satisfies AgentActor
					]
				]) as never
			)
		} as never
		const answer =
			route === 'publication'
				? publicationRoute.action(args)
				: method === 'GET'
					? settingsRoute.loader(args)
					: settingsRoute.action(args)
		const response = (await answer.catch((error: unknown) => {
			if (error instanceof Response) return error
			throw error
		})) as Response
		return { status: response.status, body: await response.json() }
	}
	const infoButton = (showInfoPopover: boolean) => ({
		presentation: { showInfoPopover }
	})
	const visitorsSee = async (sceneId: string) =>
		(await liveSettings(sceneId)) as {
			settings: { presentation?: { showInfoPopover?: boolean } }
		}

	beforeAll(async () => {
		world = await createSaveAccessWorld()
		settingsRoute =
			await import('../../app/routes/api/v1/scenes.$sceneId.settings')
		publicationRoute =
			await import('../../app/routes/api/v1/scenes.$sceneId.publication')
		const { sceneSettingsService } =
			await import('../../app/lib/domain/scene/server/scene-settings-service.server')
		liveSettings = (sceneId) =>
			sceneSettingsService.getLiveSceneSettings(sceneId)

		const { db, schema, full } = world
		const people = Object.keys(PEOPLE) as Person[]
		await db.insert(schema.users).values(
			people.map((name) => ({
				id: ids[name],
				name,
				email: `${name}-${ids[name]}@private.test`
			}))
		)
		await db.insert(schema.organizationMemberships).values(
			people.map((name) => ({
				organizationId: full.organizationId,
				userId: ids[name],
				role: PEOPLE[name]
			}))
		)
		await db.insert(schema.agentGrants).values(
			people.map((name) => ({
				id: grants[name],
				userId: ids[name],
				organizationId: full.organizationId,
				oauthClientId: 'client-1',
				scopes: [
					'projects:read' as const,
					'scenes:write' as const,
					'scenes:publish' as const
				]
			}))
		)
		await db
			.update(schema.projects)
			.set({ access: 'private' })
			.where(eq(schema.projects.id, full.id))
		await db.insert(schema.projectMembers).values({
			projectId: full.id,
			organizationId: full.organizationId,
			userId: ids.external
		})
	})
	afterEach(async () => {
		vi.unstubAllEnvs()
		await world.db
			.delete(world.schema.scenes)
			.where(eq(world.schema.scenes.projectId, world.full.id))
	})
	afterAll(async () => {
		const { db, schema } = world
		const all = Object.values(ids)
		await db
			.delete(schema.agentAuditEvents)
			.where(inArray(schema.agentAuditEvents.userId, all))
		await world.dispose()
		await db.delete(schema.users).where(inArray(schema.users.id, all))
	})

	it('tells a member who was not added nothing, and changes nothing for them', async () => {
		vi.stubEnv('PRIVATE_SAVES_ENABLED', setting)
		const scene = await world.scene(world.full, { published: true })
		await send('external', 'settings', scene.id, 'PATCH', infoButton(false))
		const before = await world.stored(scene.id)
		const missing = await send('outsider', 'settings', randomUUID(), 'GET')
		expect(missing.status).toBe(404)

		for (const answer of [
			await send('outsider', 'settings', scene.id, 'GET'),
			await send('outsider', 'settings', scene.id, 'PATCH', infoButton(true)),
			await send('outsider', 'publication', scene.id, 'POST', {
				model: 'live'
			}),
			await send('outsider', 'publication', scene.id, 'POST')
		]) {
			// Word for word what a scene that does not exist answers.
			expect(answer).toEqual(missing)
		}

		world.signInAs(ids.outsider, 'outsider')
		const requests = (sceneId: string) => [
			{ action: 'commit-scene-publish', sceneId, model: 'live' },
			{
				action: 'commit-scene-publish',
				sceneId,
				publishedAssetId: scene.publishedAssetId
			},
			{
				action: 'commit-scene-save',
				sceneId,
				sceneAssetIds: scene.files.sceneAssetIds,
				meta: { name: 'Theirs', description: '', thumbnailUrl: '' },
				settings: infoButton(true)
			}
		]
		const elsewhere = requests(randomUUID())
		for (const [index, request] of requests(scene.id).entries()) {
			const inPublisher = async (body: Record<string, unknown>) => {
				const response = await world.post({ requestId: randomUUID(), ...body })
				return { status: response.status, body: await response.json() }
			}
			const answer = await inPublisher(request)
			expect(answer.status).toBe(404)
			expect(answer).toEqual(await inPublisher(elsewhere[index]))
		}

		expect(await world.stored(scene.id)).toEqual(before)
	})

	it('does not tell an external person that a payment is due', async () => {
		vi.stubEnv('PRIVATE_SAVES_ENABLED', setting)
		const { db, schema, full } = world
		const scene = await world.scene(full, { published: true })
		await db.insert(schema.orgSubscriptions).values({
			organizationId: full.organizationId,
			plan: 'pro',
			billingState: 'unpaid'
		})

		const asAgent = await send('external', 'publication', scene.id, 'POST', {
			model: 'live'
		})
		world.signInAs(ids.external, 'external')
		const inPublisher = await world.post({
			action: 'commit-scene-publish',
			requestId: randomUUID(),
			sceneId: scene.id,
			model: 'live'
		})
		await db
			.delete(schema.orgSubscriptions)
			.where(eq(schema.orgSubscriptions.organizationId, full.organizationId))

		expect(asAgent.status).toBe(403)
		expect(asAgent.body.code).toBe('insufficient_plan')
		expect(inPublisher.status).toBe(403)
		for (const body of [asAgent.body, await inPublisher.json()]) {
			expect(JSON.stringify(body)).not.toMatch(
				/payment|unpaid|billing|upgradeUrl|quota|"pro"/i
			)
		}
	})

	it('lets an external person publish where they were added, as an agent', async () => {
		vi.stubEnv('PRIVATE_SAVES_ENABLED', setting)
		const scene = await world.scene(world.full)
		expect(
			(await send('external', 'publication', scene.id, 'POST')).status
		).toBe(200)

		const changed = await send(
			'external',
			'settings',
			scene.id,
			'PATCH',
			infoButton(false)
		)
		expect(changed.status).toBe(200)
		expect(changed.body.data.publication).toMatchObject({
			status: 'published',
			modelFileRequired: false,
			unpublishedChanges: setting ? ['Publish settings'] : []
		})
		const published = await send('external', 'publication', scene.id, 'POST', {
			model: 'live'
		})

		expect(published.status).toBe(200)
		expect(
			(await visitorsSee(scene.id)).settings.presentation?.showInfoPopover
		).toBe(false)
	})

	it('lets an external person publish where they were added, in the Publisher', async () => {
		vi.stubEnv('PRIVATE_SAVES_ENABLED', setting)
		world.signInAs(ids.external, 'external')
		const scene = await world.scene(world.full)
		const publish = (body: Record<string, unknown>) =>
			world.post({
				action: 'commit-scene-publish',
				requestId: randomUUID(),
				sceneId: scene.id,
				...body
			})
		const first = await publish({
			publishedAssetId: await world.asset(world.full, 'published.glb')
		})
		expect(first.status).toBe(200)

		const saved = await world.save({
			sceneId: scene.id,
			sceneAssetIds: scene.files.sceneAssetIds
		})
		expect((await saved.json()).data.stats.savesArePrivate).toBe(!!setting)
		expect((await publish({ model: 'live' })).status).toBe(200)

		expect(
			(await visitorsSee(scene.id)).settings.presentation?.showInfoPopover
		).toBe(false)
	})
})
