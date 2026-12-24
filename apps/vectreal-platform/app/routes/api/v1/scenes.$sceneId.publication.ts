/**
 * POST   /api/v1/scenes/:sceneId/publication  publishes the scene with the GLB
 *                                             sent as multipart `file`, or,
 *                                             with the JSON body
 *                                             `{"model": "live"}`, with the one
 *                                             that is live already.
 * DELETE /api/v1/scenes/:sceneId/publication  takes it offline.
 *
 * Both need `scenes:publish` and an `Idempotency-Key`, and answer 200
 * `{ publication: { sceneId, status, publishedAt } }`.
 *
 * The GLB is what visitors load, stored as sent: the client compresses it
 * first, as the publisher's export does. It is written before the
 * transaction and taken back if the publish does not commit; the files a
 * publish replaces or an unpublish takes offline are collected only after the
 * commit. The saved settings go live with it.
 *
 * `{"model": "live"}` has to be said: an upload that lost its file stays a
 * 400, never a publish of the settings alone. It answers 409
 * `model_file_required` when the live GLB no longer fits the saved scene.
 */

import { ApiResponse } from '@shared/utils'
import { publishLiveModelSchema } from '@vctrl/sdk'

import { lockScene } from '../../../lib/domain/access/scene-lock.server'
import { agentActorFrom } from '../../../lib/domain/agent/agent-actor-context'
import {
	agentApiError,
	agentBillingRefusal
} from '../../../lib/domain/agent/agent-api-response'
import { recordAgentAudit } from '../../../lib/domain/agent/agent-audit.server'
import { readAgentGlbUpload } from '../../../lib/domain/agent/agent-glb-upload.server'
import { withIdempotency } from '../../../lib/domain/agent/agent-idempotency.server'
import { AGENT_OPERATION_SCOPES } from '../../../lib/domain/agent/agent-operation-scopes'
import { agentGate } from '../../../lib/domain/agent/agent-request.server'
import {
	changingScene,
	resolveAgentScene
} from '../../../lib/domain/agent/agent-resource.server'
import { reclaimUploadBatch } from '../../../lib/domain/asset/asset-reclaim.server'
import { resolveRefusalUpgrade } from '../../../lib/domain/billing/upgrade-action.server'
import {
	assertPublishLimits,
	requirePublishEntitlement
} from '../../../lib/domain/scene/server/scene-publish.operations.server'
import {
	ModelFileRequiredError,
	sceneSettingsService
} from '../../../lib/domain/scene/server/scene-settings-service.server'
import { storePublishedGlb } from '../../../lib/domain/scene/server/scene-upload.operations.server'

import type { SceneAccess } from '../../../lib/domain/access/resource-access.server'
import type { AgentActor } from '../../../lib/domain/agent/agent-actor.server'
import type { Route } from './+types/scenes.$sceneId.publication'
import type { ScenePublication } from '@vctrl/sdk'

export const middleware = [
	agentGate({
		POST: AGENT_OPERATION_SCOPES['scene:publish'],
		DELETE: AGENT_OPERATION_SCOPES['scene:unpublish']
	})
]

export async function action({ request, params, context }: Route.ActionArgs) {
	const actor = agentActorFrom(context)

	// The gate answers any other method.
	return request.method === 'POST'
		? changingScene(async () =>
				publish(
					request,
					actor,
					await resolveAgentScene(params.sceneId, actor, 'scene:publish')
				)
			)
		: changingScene(async () =>
				unpublish(
					request,
					actor,
					await resolveAgentScene(params.sceneId, actor, 'scene:unpublish')
				)
			)
}

async function publish(
	request: Request,
	actor: AgentActor,
	scene: SceneAccess<'scene:publish'>
): Promise<Response> {
	const { sceneId, projectId } = scene
	const upload = isJson(request)
		? await readKeepsLiveModel(request)
		: await readAgentGlbUpload(request)
	// Set only by a run that committed, never by a replay.
	let releasedAssetIds: string[] = []

	const response = await withIdempotency(
		{
			grantId: actor.grantId,
			request,
			payload: upload
				? { sceneId, fileSha256: upload.fileSha256 }
				: { sceneId, model: 'live' }
		},
		{
			// Before anything is uploaded, so a plan that cannot publish stores
			// nothing. Storage cannot join the transaction, so the GLB goes next,
			// as one batch named by this attempt's claim.
			prepare: async ({ claimId }) => {
				try {
					const { effectivePlan } = await requirePublishEntitlement(
						actor.organizationId
					)
					const stored =
						upload &&
						(await storePublishedGlb({
							scene,
							bytes: upload.glb,
							requestId: claimId
						}))
					return { assetId: stored?.assetId, effectivePlan }
				} catch (error) {
					const refusal = agentBillingRefusal(
						error,
						request,
						await resolveRefusalUpgrade(error, actor.userId)
					)
					if (!refusal) throw error
					return refusal
				}
			},
			run: async (tx, { assetId, effectivePlan }) => {
				// Before the limits: a refusal is kept under the key, so it has to be
				// about the project the scene is in.
				await lockScene(tx, scene)
				try {
					// A GLB that stays is live already, at its size.
					if (assetId) {
						await assertPublishLimits(tx, {
							sceneId,
							projectId,
							organizationId: actor.organizationId,
							effectivePlan,
							publishedAssetId: assetId
						})
					}
				} catch (error) {
					const refusal = agentBillingRefusal(
						error,
						request,
						await resolveRefusalUpgrade(error, actor.userId)
					)
					if (!refusal) throw error
					return refusal
				}

				// Refused before its first write, so the refusal can be kept.
				const published = await sceneSettingsService
					.publishSceneWithin(tx, { scene, publishedAssetId: assetId })
					.catch((error: unknown) => {
						if (!(error instanceof ModelFileRequiredError)) throw error
						return null
					})
				if (!published) {
					return agentApiError(
						409,
						'model_file_required',
						'The model visitors load does not fit the saved scene, or the scene was never published. Send its GLB as multipart `file` with a new Idempotency-Key, or publish it in the Publisher.'
					)
				}
				await recordAgentAudit(tx, actor, 'scene:publish', sceneId)
				releasedAssetIds = published.releasedAssetIds

				return publicationResponse({
					sceneId,
					status: 'published',
					publishedAt: published.record.publishedAt.toISOString()
				})
			},
			undo: async ({ claimId }) => {
				await reclaimUploadBatch({ requestId: claimId, projectId })
			}
		}
	)

	await collectAfterCommit(response, releasedAssetIds)
	return response
}

const isJson = (request: Request) =>
	request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() ===
	'application/json'

/** Checks a JSON body says `{"model": "live"}`. Null: there is no upload. */
async function readKeepsLiveModel(request: Request): Promise<null> {
	const body: unknown = await request.json().catch(() => undefined)
	if (!publishLiveModelSchema.safeParse(body).success) {
		throw agentApiError(
			400,
			'invalid_request',
			'Send {"model": "live"} to publish the saved settings with the model that is live, or multipart/form-data with `file`, one GLB.'
		)
	}
	return null
}

async function unpublish(
	request: Request,
	actor: AgentActor,
	scene: SceneAccess<'scene:unpublish'>
): Promise<Response> {
	const { sceneId } = scene
	let releasedAssetIds: string[] = []

	const response = await withIdempotency(
		{ grantId: actor.grantId, request, payload: { sceneId } },
		async (tx) => {
			releasedAssetIds =
				await sceneSettingsService.revokeScenePublicationWithin(tx, scene)
			await recordAgentAudit(tx, actor, 'scene:unpublish', sceneId)
			// A scene that was never published ends where this one does.
			return publicationResponse({
				sceneId,
				status: 'draft',
				publishedAt: null
			})
		}
	)

	await collectAfterCommit(response, releasedAssetIds)
	return response
}

/**
 * Deletes the files a committed change unlinked, unless something else uses
 * them.
 * After the commit, so a rollback never leaves a publication pointing at a
 * deleted file; and never for a replay, whose change committed long ago.
 */
async function collectAfterCommit(
	response: Response,
	releasedAssetIds: string[]
): Promise<void> {
	if (!response.ok || releasedAssetIds.length === 0) return
	await sceneSettingsService.collectUnreferencedAssets(releasedAssetIds)
}

function publicationResponse(
	publication: ScenePublication['publication']
): Response {
	return ApiResponse.success({ publication } satisfies ScenePublication, 200, {
		headers: { 'Cache-Control': 'no-store' }
	})
}
