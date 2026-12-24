import { ApiResponse } from '@shared/utils'
import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'

import { UUID_REGEX } from '../../constants/utility-constants'
import {
	SceneAccess,
	type SceneSaveAccess
} from '../../lib/domain/access/resource-access.server'
import { SceneChangedError } from '../../lib/domain/access/scene-lock.server'
import { authorizePreviewRequest } from '../../lib/domain/auth/preview-request-auth.server'
import { billingRefusalResponse } from '../../lib/domain/billing/billing-refusal-response'
import { resolveRefusalUpgrade } from '../../lib/domain/billing/upgrade-action.server'
import {
	canPerformDashboardOperation,
	DashboardPermissionError,
	type DashboardOperation
} from '../../lib/domain/dashboard/dashboard-operations'
import { resolveSceneMembership } from '../../lib/domain/dashboard/dashboard-permissions.server'
import { createEmbedAssetUrls } from '../../lib/domain/embed/embed-asset-signature.server'
import { buildPreviewAssetUrl } from '../../lib/domain/scene/client/preview-scene-endpoint'
import { readThumbnailUploadExtras } from '../../lib/domain/scene/scene-thumbnail-sizes'
import {
	getScene,
	updateSceneMetadata
} from '../../lib/domain/scene/server/scene-folder-repository.server'
import {
	buildSceneManifestEtag,
	type ManifestPublication
} from '../../lib/domain/scene/server/scene-manifest-etag'
import { chooseSceneManifestKind } from '../../lib/domain/scene/server/scene-manifest-kind'
import {
	buildEmbedSceneManifest,
	buildSceneManifest
} from '../../lib/domain/scene/server/scene-manifest.server'
import { resolveSaveAccess } from '../../lib/domain/scene/server/scene-operation-context.server'
import {
	getPublishedScenePreview,
	toPublishedModelRow
} from '../../lib/domain/scene/server/scene-preview-repository.server'
import * as scenePublishOps from '../../lib/domain/scene/server/scene-publish.operations.server'
import {
	getSceneSettingsRequestKey,
	runGuardedSceneMutation,
	runWithSceneSettingsCoalescing,
	runWithSceneWriteLock
} from '../../lib/domain/scene/server/scene-request-guards.server'
import { updateScenePresentation } from '../../lib/domain/scene/server/scene-settings-repository.server'
import * as sceneSettingsOps from '../../lib/domain/scene/server/scene-settings.operations.server'
import { SceneSettingsParser } from '../../lib/domain/scene/server/scene-settings.parser.server'
import * as sceneUploadOps from '../../lib/domain/scene/server/scene-upload.operations.server'
import { getAuthUser } from '../../lib/http/auth.server'
import {
	ensureSameOriginMutation,
	ensureValidCsrfToken
} from '../../lib/http/csrf.server'
import { ensurePost, parseActionRequest } from '../../lib/http/requests.server'
import {
	manifestResponse,
	withNoStore
} from '../../lib/http/response-headers.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'

import type { SceneSettingsAction, SceneSettingsRequest } from '../../types/api'

/**
 * Whether the route names a scene id no row could have.
 *
 * `:sceneId` reaches uuid columns on every path below, and Postgres rejects a
 * malformed one outright instead of matching nothing, which surfaced as a 500.
 * It names no scene, so it gets the same 404 an unknown id gets. Absent is
 * not malformed: a first save posts to `/api/scenes` with no id at all.
 */
function isMalformedSceneId(sceneId: string | undefined): boolean {
	return Boolean(sceneId) && !UUID_REGEX.test(sceneId as string)
}

export async function loader({ request, params }: LoaderFunctionArgs) {
	const url = new URL(request.url)
	const isPreviewRequest = url.searchParams.get('preview') === '1'
	const previewProjectId = url.searchParams.get('projectId')?.trim() || null

	if (isMalformedSceneId(params.sceneId?.trim())) {
		return withNoStore(ApiResponse.notFound('Scene not found'))
	}

	if (isPreviewRequest) {
		const sceneId = params.sceneId?.trim()
		if (!sceneId) {
			return withNoStore(ApiResponse.badRequest('Scene ID is required'))
		}

		if (!previewProjectId) {
			return withNoStore(ApiResponse.badRequest('Project ID is required'))
		}

		const authContext = await authorizePreviewRequest(
			request,
			previewProjectId,
			sceneId
		)
		if (authContext instanceof Response) {
			return authContext
		}

		if (authContext.mode === 'session') {
			const membership = await resolveSceneMembership(
				sceneId,
				authContext.userId
			)
			if (
				!membership ||
				membership.projectId !== previewProjectId ||
				!canPerformDashboardOperation('scene:read', membership)
			) {
				return withNoStore(ApiResponse.notFound('Scene not found'))
			}
		}

		const previewScene = await getPublishedScenePreview(
			previewProjectId,
			sceneId
		)
		const manifestKind = chooseSceneManifestKind({
			hasPublication: previewScene !== null,
			caller: authContext.mode
		})
		if (manifestKind === 'not-found') {
			return withNoStore(ApiResponse.notFound('Scene not found'))
		}

		const publishedModelRow =
			manifestKind === 'embed' && previewScene
				? toPublishedModelRow(previewScene)
				: null
		/*
		  Signed only for the published set: the working manifest describes the
		  draft, whose assets must not become publicly cacheable URLs. A member
		  gets no token in theirs - unsigned, they authenticate by cookie.
		*/
		const embedAssetUrls = publishedModelRow
			? createEmbedAssetUrls({
					sceneId,
					projectId: previewProjectId,
					token:
						authContext.mode === 'apiKey'
							? url.searchParams.get('token')?.trim() || null
							: null
				})
			: null
		const buildAssetUrl =
			embedAssetUrls?.buildAssetUrl ??
			((assetId: string) =>
				buildPreviewAssetUrl({ sceneId, projectId: previewProjectId, assetId }))
		const publication: ManifestPublication | null =
			previewScene && embedAssetUrls
				? {
						assetId: previewScene.publishedAssetId,
						publishedAt: previewScene.publishedAt,
						assetUrlsVersion: embedAssetUrls.version,
						caller: authContext.mode
					}
				: null

		try {
			const manifest = publishedModelRow
				? await buildEmbedSceneManifest(
						sceneId,
						publishedModelRow,
						buildAssetUrl
					)
				: await buildSceneManifest(sceneId, buildAssetUrl)
			const etag = buildSceneManifestEtag(
				sceneId,
				manifest.settingsUpdatedAt,
				publication
			)

			return manifestResponse(request, manifest, etag)
		} catch (error) {
			reportServerError(error, {
				request,
				properties: { sceneId, projectId: previewProjectId }
			})
			return withNoStore(ApiResponse.serverError('Failed to load scene'))
		}
	}

	const authResult = await getAuthUser(request)
	if (authResult instanceof Response) {
		return authResult
	}

	const sceneId = params.sceneId?.trim()
	if (!sceneId) {
		return ApiResponse.error('Scene ID is required', 400)
	}

	const scene = await getScene(sceneId, authResult.user.id)
	if (!scene) {
		return ApiResponse.notFound(`Scene not found with ID: ${sceneId}`)
	}

	try {
		const manifest = await buildSceneManifest(
			sceneId,
			(assetId) => `/api/scenes/${sceneId}/assets/${assetId}`
		)
		const etag = buildSceneManifestEtag(sceneId, manifest.settingsUpdatedAt)

		return manifestResponse(request, manifest, etag)
	} catch (error) {
		reportServerError(error, {
			request,
			properties: { sceneId, userId: authResult.user.id }
		})
		// Reported above with its detail. The message is not echoed: a failed
		// read throws here, and a driver error's message carries its SQL.
		return ApiResponse.error('Failed to load scene', 500)
	}
}

export async function action({ request, params }: ActionFunctionArgs) {
	const methodCheck = ensurePost(request)
	if (methodCheck) return methodCheck

	const csrfCheck = ensureSameOriginMutation(request)
	if (csrfCheck) {
		return csrfCheck
	}

	const url = new URL(request.url)
	const isPreviewRequest = url.searchParams.get('preview') === '1'
	const previewProjectId = url.searchParams.get('projectId')?.trim() || null

	const routeSceneId = params.sceneId?.trim()
	if (isMalformedSceneId(routeSceneId)) {
		return withNoStore(ApiResponse.notFound('Scene not found'))
	}

	const actionRequest = await parseActionRequest(request)
	const rawAction = actionRequest.action
	const action = typeof rawAction === 'string' ? rawAction.trim() : ''

	if (!action) {
		return ApiResponse.badRequest('Action is required')
	}

	if (isPreviewRequest) {
		if (action !== 'get-scene-settings') {
			return withNoStore(ApiResponse.forbidden('Forbidden'))
		}

		if (!routeSceneId) {
			return withNoStore(ApiResponse.badRequest('Scene ID is required'))
		}

		if (!previewProjectId) {
			return withNoStore(ApiResponse.badRequest('Project ID is required'))
		}

		const authContext = await authorizePreviewRequest(
			request,
			previewProjectId,
			routeSceneId,
			{ keyless: false }
		)
		if (authContext instanceof Response) {
			return authContext
		}

		/*
		  Token callers get the GET manifest and nothing else, and keyless
		  callers are refused above without a lookup.

		  `getSceneSettings` returns every editor asset base64-inlined plus the
		  full glTF document, which is exactly what the embed manifest is built
		  to withhold. The client's `fetchManifestPayload` falls back to this
		  POST whenever a manifest fails its shape check, so leaving it open to
		  an API key would let the embed quietly re-acquire the editor payload
		  the moment the manifest stopped carrying it.
		*/
		if (authContext.mode !== 'session') {
			return withNoStore(ApiResponse.forbidden('Forbidden'))
		}

		const scene = await SceneAccess.resolve(routeSceneId, {
			userId: authContext.userId,
			operation: 'scene:read'
		})
		if (!scene || scene.projectId !== previewProjectId) {
			return withNoStore(ApiResponse.notFound('Scene not found'))
		}

		/*
		  The same rule as the GET: a published scene is shown as published, and
		  this POST only ever returns the working scene. It is the client's
		  fallback when a manifest fails its shape check, so answering it here
		  would quietly put the draft of a published scene on /preview or the
		  dashboard. The GET manifest is a published scene's only form.
		*/
		const previewScene = await getPublishedScenePreview(
			previewProjectId,
			routeSceneId
		)
		const manifestKind = chooseSceneManifestKind({
			hasPublication: previewScene !== null,
			caller: authContext.mode
		})
		if (manifestKind !== 'working') {
			return withNoStore(ApiResponse.notFound('Scene not found'))
		}

		const parsedRequest =
			SceneSettingsParser.parseSceneSettingsRequestData(actionRequest)
		if (parsedRequest instanceof Response) {
			return withNoStore(parsedRequest)
		}

		/*
		  Every check above is keyed on the route's scene, so the read is too. A
		  body naming another scene is refused rather than ignored: the caller
		  would otherwise be shown a scene it did not ask for.
		*/
		const bodySceneId = parsedRequest.sceneId?.trim()
		if (bodySceneId && bodySceneId !== routeSceneId) {
			return withNoStore(ApiResponse.notFound('Scene not found'))
		}

		const requestKey = getSceneSettingsRequestKey(
			`preview-session-${authContext.userId}`,
			routeSceneId
		)

		const response = await runWithSceneSettingsCoalescing(requestKey, () =>
			sceneSettingsOps.getSceneSettings(scene)
		)

		return withNoStore(response)
	}

	const authResult = await getAuthUser(request)
	if (authResult instanceof Response) {
		return authResult
	}

	if (!isSceneAction(action)) {
		// The parser names what replaced an action that was retired.
		const retired =
			SceneSettingsParser.parseSceneSettingsRequestData(actionRequest)
		if (retired instanceof Response) return retired
		return ApiResponse.badRequest(`Unknown action: ${action}`)
	}
	const sceneAction = SCENE_ACTIONS[action]

	if (sceneAction.csrf === 'token') {
		const tokenCheck = await ensureValidCsrfToken(request, actionRequest.csrf)
		if (tokenCheck) return tokenCheck
	}

	const requestData = sceneAction.parse(actionRequest, action, routeSceneId)
	if (requestData instanceof Response) {
		return requestData
	}

	try {
		return await sceneAction.run({
			request,
			userId: authResult.user.id,
			fields: actionRequest,
			body: requestData
		})
	} catch (error) {
		if (error instanceof DashboardPermissionError) {
			return ApiResponse.forbidden(error.message)
		}
		if (error instanceof SceneChangedError) {
			return ApiResponse.error(error.message, 409)
		}

		const refusal = billingRefusalResponse(
			error,
			await resolveRefusalUpgrade(error, authResult.user.id)
		)
		if (refusal) return refusal

		reportServerError(error, {
			request,
			properties: {
				action,
				requestId: requestData.requestId,
				userId: authResult.user.id,
				sceneId: requestData.sceneId || null
			}
		})
		return ApiResponse.serverError(
			error instanceof Error ? error.message : 'Operation failed'
		)
	}
}

interface SceneActionContext {
	request: Request
	userId: string
	/** The body as sent: the file, and the fields one action alone reads. */
	fields: Record<string, unknown>
	body: SceneSettingsRequest
}

interface SceneAction {
	/** `token` for the dashboard's forms, which send one. */
	csrf: 'token' | 'origin'
	parse: (
		fields: Record<string, unknown>,
		action: string,
		routeSceneId: string | undefined
	) => SceneSettingsRequest | Response
	run: (context: SceneActionContext) => Promise<Response>
}

/** Resolves the scene for `operation` first: a stranger gets a 404. */
function onScene<Op extends DashboardOperation>(
	operation: Op,
	run: (
		scene: SceneAccess<Op>,
		context: SceneActionContext
	) => Promise<Response>
): SceneAction['run'] {
	return async (context) => {
		const scene = await SceneAccess.resolve(context.body.sceneId ?? '', {
			userId: context.userId,
			operation
		})
		return scene ? run(scene, context) : ApiResponse.notFound('Scene not found')
	}
}

/** The same for a save, whose scene may be new or on its way elsewhere. */
function onSave(
	run: (
		scene: SceneSaveAccess,
		context: SceneActionContext
	) => Promise<Response>
): SceneAction['run'] {
	return async (context) => {
		const scene = await resolveSaveAccess(context.body, context.userId)
		return scene
			? run(scene, context)
			: ApiResponse.notFound('Scene or target project not found')
	}
}

/** The scene in the URL, for an action that takes no other. */
const parseRouteScene: SceneAction['parse'] = (_, action, sceneId) =>
	sceneId ? { action, sceneId } : ApiResponse.badRequest('Scene ID is required')

const parseSettings: SceneAction['parse'] = (fields, _, routeSceneId) => {
	const parsed = SceneSettingsParser.parseSceneSettingsRequestData(fields)
	return parsed instanceof Response
		? parsed
		: { ...parsed, sceneId: parsed.sceneId?.trim() || routeSceneId }
}

/** `prepare-scene-upload` mints the id a new scene is committed with. */
const parseCommit: SceneAction['parse'] = (fields, action, routeSceneId) => {
	const parsed = parseSettings(fields, action, routeSceneId)
	return parsed instanceof Response || parsed.sceneId
		? parsed
		: ApiResponse.badRequest('Scene ID is required')
}

const parseUpload: SceneAction['parse'] = (fields, action, routeSceneId) => {
	const parsed = SceneSettingsParser.parseSceneUploadRequest(
		fields,
		action,
		routeSceneId
	)
	return { ...parsed, sceneId: parsed.sceneId || routeSceneId }
}

function isSceneAction(action: string): action is SceneSettingsAction {
	return Object.hasOwn(SCENE_ACTIONS, action)
}

/**
 * Every action, with the access it needs. A total record, so an action added
 * to `SceneSettingsAction` without an entry does not compile.
 */
const SCENE_ACTIONS: Record<SceneSettingsAction, SceneAction> = {
	'prepare-scene-upload': {
		csrf: 'origin',
		parse: parseUpload,
		run: onSave(async (scene) =>
			ApiResponse.success(await sceneUploadOps.prepareSceneUpload(scene))
		)
	},

	'upload-scene-asset': {
		csrf: 'origin',
		parse: parseUpload,
		run: onSave(async (scene, { fields, body }) => {
			const { file } = fields
			if (!(file instanceof File)) {
				return ApiResponse.badRequest('file is required for upload-scene-asset')
			}

			const thumbnailExtras =
				file.name === SCENE_THUMBNAIL_FILENAME
					? readThumbnailUploadExtras(fields)
					: undefined
			if (thumbnailExtras && 'error' in thumbnailExtras) {
				return ApiResponse.badRequest(thumbnailExtras.error)
			}

			return sceneUploadOps.uploadSceneAsset(
				scene,
				body,
				file,
				fields.kind === 'image' ? 'image' : 'buffer',
				thumbnailExtras
			)
		})
	},

	'upload-scene-gltf': {
		csrf: 'origin',
		parse: parseUpload,
		run: onSave(async (scene, { fields: { file }, body }) =>
			file instanceof File
				? sceneUploadOps.uploadSceneGltf(scene, body, file)
				: ApiResponse.badRequest('file is required for upload-scene-gltf')
		)
	},

	'upload-published-glb': {
		csrf: 'origin',
		parse: parseUpload,
		run: onSave(async (scene, { fields: { file }, body }) =>
			file instanceof File
				? sceneUploadOps.uploadPublishedGlb(scene, body, file)
				: ApiResponse.badRequest('file is required for upload-published-glb')
		)
	},

	'commit-scene-save': {
		csrf: 'origin',
		parse: parseCommit,
		run: onSave((scene, { userId, body }) => {
			console.info('[scenes] save request received', {
				requestId: body.requestId,
				userId,
				sceneId: scene.sceneId
			})
			return runGuardedSceneMutation({
				requestId: body.requestId,
				userId,
				action: body.action,
				sceneId: scene.sceneId,
				operation: () => sceneSettingsOps.saveSceneSettings(scene, body)
			})
		})
	},

	'get-scene-settings': {
		csrf: 'origin',
		parse: parseSettings,
		run: onScene('scene:read', (scene, { userId }) =>
			runWithSceneSettingsCoalescing(
				getSceneSettingsRequestKey(userId, scene.sceneId),
				() => sceneSettingsOps.getSceneSettings(scene)
			)
		)
	},

	'commit-scene-publish': {
		csrf: 'origin',
		parse: parseSettings,
		run: onScene('scene:publish', (scene, { userId, body }) =>
			runGuardedSceneMutation({
				requestId: body.requestId,
				userId,
				action: body.action,
				sceneId: scene.sceneId,
				operation: () => scenePublishOps.publishScene(scene, body)
			})
		)
	},

	'revoke-scene-publish': {
		csrf: 'origin',
		parse: parseSettings,
		run: onScene('scene:unpublish', (scene, { userId, body }) =>
			runGuardedSceneMutation({
				requestId: body.requestId,
				userId,
				action: body.action,
				sceneId: scene.sceneId,
				operation: () => scenePublishOps.revokeScenePublish(scene)
			})
		)
	},

	'update-scene-metadata': {
		csrf: 'token',
		parse: parseRouteScene,
		run: onScene('scene:update', async (scene, { fields, body }) => {
			const metadata = SceneSettingsParser.parseSceneMetadataUpdate(fields)
			if (metadata instanceof Response) return metadata

			return ApiResponse.success({
				success: true,
				action: body.action,
				scene: await updateSceneMetadata(scene, metadata)
			})
		})
	},

	/*
	  A single field written in place, so the dashboard can change how a
	  published scene presents itself without a full publisher save. Not a
	  `/api/dashboard/mutations` verb: that contract owns the scene's place
	  in the tree - create, rename, move, delete - and this is a scene
	  setting, which lives here beside the save that writes the rest.

	  Last write wins against a publisher tab holding older settings: its
	  next full save writes the whole presentation back.
	*/
	'update-scene-presentation': {
		csrf: 'token',
		parse: parseRouteScene,
		run: onScene(
			'scene:update',
			async (scene, { request, userId, fields, body }) => {
				const presentation =
					SceneSettingsParser.parseScenePresentationUpdate(fields)
				if (presentation instanceof Response) return presentation

				try {
					return await runWithSceneWriteLock(
						scene.sceneId,
						`${userId}:${body.action}`,
						async () => {
							const updated = await updateScenePresentation(scene, presentation)
							return updated
								? ApiResponse.success({ presentation: updated })
								: ApiResponse.notFound('Scene not found')
						}
					)
				} catch (error) {
					if (error instanceof SceneChangedError) throw error
					reportServerError(error, {
						request,
						properties: { action: body.action, sceneId: scene.sceneId }
					})
					return ApiResponse.serverError('Failed to update presentation')
				}
			}
		)
	}
}
