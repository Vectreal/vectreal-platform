/**
 * GET   /api/v1/scenes/:sceneId/settings  every settings section, defaults
 *                                         filled in. Needs `projects:read`.
 * PATCH /api/v1/scenes/:sceneId/settings  replaces the sections the JSON body
 *                                         names (lighting, environment,
 *                                         controls, bounds, shadows,
 *                                         presentation, camera, hotspots); the
 *                                         others stay as stored. Needs
 *                                         `scenes:write` and an
 *                                         `Idempotency-Key`.
 *
 * Both answer 200 `{ settings, publication }`, PATCH with the settings as
 * stored. `publication.unpublishedChanges` names what visitors of a live scene
 * do not see yet.
 *
 * A PATCH is a save like the publisher's: the merged document goes through
 * the same parser, and live embeds show it at once, or once the scene is
 * published while its saves are private (`keepLiveVersion`). It never touches the
 * scene's model, files, name, thumbnail or shadow bake. It
 * takes the scene's write lock, so a publisher save running at the same
 * moment makes it answer 409 `scene_busy` rather than interleave.
 */

import { ApiResponse } from '@shared/utils'
import { normalizeCameraSettings } from '@vctrl/core'
import { updateSceneSettingsInputSchema } from '@vctrl/sdk'

import { withSceneSettingsDefaults } from '../../../constants/viewer-defaults'
import { getDbClient } from '../../../db/client'
import { lockScene } from '../../../lib/domain/access/scene-lock.server'
import { agentActorFrom } from '../../../lib/domain/agent/agent-actor-context'
import { agentApiError } from '../../../lib/domain/agent/agent-api-response'
import { recordAgentAudit } from '../../../lib/domain/agent/agent-audit.server'
import { withIdempotency } from '../../../lib/domain/agent/agent-idempotency.server'
import { AGENT_OPERATION_SCOPES } from '../../../lib/domain/agent/agent-operation-scopes'
import { agentGate } from '../../../lib/domain/agent/agent-request.server'
import {
	changingScene,
	resolveAgentScene
} from '../../../lib/domain/agent/agent-resource.server'
import { applySceneSettingsPatch } from '../../../lib/domain/scene/scene-settings-patch'
import { runWithSceneWriteLock } from '../../../lib/domain/scene/server/scene-request-guards.server'
import { checkHotspotArtwork } from '../../../lib/domain/scene/server/scene-settings-hotspots.parser.server'
import { parseSettingsData } from '../../../lib/domain/scene/server/scene-settings-payload.parser.server'
import {
	SceneSaveRefusedError,
	sceneSettingsService
} from '../../../lib/domain/scene/server/scene-settings-service.server'

import type { Route } from './+types/scenes.$sceneId.settings'
import type { SceneSettings } from '@vctrl/core'
import type { SceneSettingsDocument } from '@vctrl/sdk'

export const middleware = [
	agentGate({
		GET: AGENT_OPERATION_SCOPES['scene:read'],
		PATCH: AGENT_OPERATION_SCOPES['scene:update']
	})
]

export async function loader({ params, context }: Route.LoaderArgs) {
	const actor = agentActorFrom(context)
	const scene = await resolveAgentScene(params.sceneId, actor, 'scene:read')

	// One moment, so the changes named are the ones in the settings.
	return getDbClient().transaction(
		async (tx) => {
			const stored = await sceneSettingsService.readSceneSettingsWithin(
				tx,
				scene
			)
			if (!stored) throw agentApiError(404, 'not_found', 'No such scene.')

			return settingsResponse(
				stored.settings,
				await sceneSettingsService.describePublicationWithin(tx, scene)
			)
		},
		{ isolationLevel: 'repeatable read', accessMode: 'read only' }
	)
}

export async function action({ request, params, context }: Route.ActionArgs) {
	const actor = agentActorFrom(context)
	const scene = await resolveAgentScene(params.sceneId, actor, 'scene:update')
	const { sceneId } = scene

	const body: unknown = await request.json().catch(() => undefined)
	const input = updateSceneSettingsInputSchema.safeParse(body)
	if (!input.success) {
		throw agentApiError(
			400,
			'invalid_request',
			'Send a JSON object of settings sections, such as {"environment": {"preset": "studio-soft"}}. Each section sent replaces the stored one.',
			{ extra: { issues: input.error.issues } }
		)
	}
	const patch = input.data

	return runWithSceneWriteLock(
		sceneId,
		`agent:${actor.grantId}:${crypto.randomUUID()}`,
		() =>
			changingScene(() =>
				withIdempotency(
					{ grantId: actor.grantId, request, payload: { sceneId, patch } },
					async (tx) => {
						// Before the read: the patch is merged over what is read here.
						await lockScene(tx, scene)
						const stored = await sceneSettingsService.readSceneSettingsWithin(
							tx,
							scene
						)
						if (!stored)
							return agentApiError(404, 'not_found', 'No such scene.')

						// Patched over the scene as served, the document the publisher
						// loads and saves back, so a PATCH stores what a publisher save of
						// the same scene would: a legacy shadow row is normalized the way
						// every read shows it, not re-saved raw.
						const settings = parseSettingsData({
							settings: applySceneSettingsPatch(
								asServed(stored.settings),
								patch
							)
						})
						if (settings instanceof Response) return asAgentRefusal(settings)
						// The publisher's save runs this too: hotspot artwork may only
						// name an asset this scene links.
						const artworkRefusal = checkHotspotArtwork(
							settings.hotspots,
							sceneId,
							stored.sceneAssetIds
						)
						if (artworkRefusal) return asAgentRefusal(artworkRefusal)

						try {
							// Every link as it is, so nothing is unlinked and nothing needs
							// collecting after the commit.
							await sceneSettingsService.saveSceneSettingsWithin(tx, {
								scene,
								// A blank name leaves the scene's name alone.
								meta: { name: '', description: '', thumbnailUrl: '' },
								settings,
								sceneAssetIds: stored.sceneAssetIds,
								sourceAssetId: stored.sourceAssetId
							})
						} catch (error) {
							if (!(error instanceof SceneSaveRefusedError)) throw error
							return agentApiError(400, 'invalid_request', error.message)
						}
						await recordAgentAudit(tx, actor, 'scene:update', sceneId)

						const saved = await sceneSettingsService.readSceneSettingsWithin(
							tx,
							scene
						)
						return settingsResponse(
							saved?.settings ?? settings,
							await sceneSettingsService.describePublicationWithin(tx, scene)
						)
					}
				)
			),
		() =>
			agentApiError(
				409,
				'scene_busy',
				'The scene is being saved right now. Retry with the same Idempotency-Key in a moment.',
				{ headers: { 'Retry-After': '1' } }
			)
	)
}

/** A save parser's 400 in the v1 shape, so an agent can branch on its code. */
async function asAgentRefusal(refusal: Response): Promise<Response> {
	const { error } = (await refusal.json()) as { error: string }
	return agentApiError(400, 'invalid_request', error)
}

/**
 * A scene's settings as the publisher and every viewer read them: defaults
 * filled, and the camera repaired as the publisher's hydration repairs it, so
 * a value an older save stored and the camera schema now refuses neither
 * blocks a PATCH of another section nor comes back from GET.
 */
function asServed(settings: SceneSettings): SceneSettings {
	const served = withSceneSettingsDefaults(settings)
	return {
		...served,
		camera: normalizeCameraSettings(served.camera),
		hotspots: settings.hotspots
	}
}

function settingsResponse(
	settings: SceneSettings,
	publication: SceneSettingsDocument['publication']
): Response {
	const served = asServed(settings)
	// Core's section types are what the contract carries as JSON objects; the
	// SDK spec parses this exact shape.
	const document = {
		settings: { ...served, hotspots: served.hotspots ?? [] },
		publication
	} as unknown as SceneSettingsDocument
	return ApiResponse.success(document, 200, {
		headers: { 'Cache-Control': 'no-store' }
	})
}
