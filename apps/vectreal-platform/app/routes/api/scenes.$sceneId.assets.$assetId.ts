import { LoaderFunctionArgs } from 'react-router'

import { UUID_REGEX } from '../../constants/utility-constants'
import { downloadAsset } from '../../lib/domain/asset/asset-storage.server'
import { authorizeEmbedAccess } from '../../lib/domain/auth/preview-api-key-auth.server'
import { canPerformDashboardOperation } from '../../lib/domain/dashboard/dashboard-operations'
import { resolveSceneMembership } from '../../lib/domain/dashboard/dashboard-permissions.server'
import { hasPreviewTokenCredential } from '../../lib/domain/embed/embed-access-policy'
import {
	serveFromPublishedRow,
	servePublishedEmbedAsset,
	serveSignedAsset
} from '../../lib/domain/embed/embed-asset-serving.server'
import { getPublishedScenePreview } from '../../lib/domain/scene/server/scene-preview-repository.server'
import { isAssetLinkedToScene } from '../../lib/domain/scene/server/scene-settings-repository.server'
import { assetResponse } from '../../lib/http/asset-response.server'
import { getAuthUser } from '../../lib/http/auth.server'
import { noStoreHeaders } from '../../lib/http/response-headers.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'

export async function loader({ request, params }: LoaderFunctionArgs) {
	const sceneId = params.sceneId?.trim()
	const assetId = params.assetId?.trim()

	if (!sceneId || !assetId) {
		return new Response('Missing scene or asset ID', {
			status: 400,
			headers: noStoreHeaders()
		})
	}

	// Both reach uuid columns below (the asset id in the session branch's link
	// check), and Postgres rejects a malformed one rather than matching
	// nothing. It names no asset, so it gets the same 404 an unknown id gets.
	if (!UUID_REGEX.test(sceneId) || !UUID_REGEX.test(assetId)) {
		return new Response('Asset not found', {
			status: 404,
			headers: noStoreHeaders()
		})
	}

	const url = new URL(request.url)

	if (url.searchParams.has('sig')) {
		return serveSignedAsset(request, { sceneId, assetId }, url)
	}

	const isPreviewRequest = url.searchParams.get('preview') === '1'

	/*
	  A preview request is a published scene's asset, fetched by an embed: with
	  a key, held to that key; without one, open to anyone a published scene is
	  open to. A signed-in member still gets the session branch below, which
	  also serves the draft's assets to the editor. A plain request is session
	  only.
	*/
	if (isPreviewRequest && hasPreviewTokenCredential(request)) {
		return servePreviewAsset(request, url, { sceneId, assetId })
	}

	// Session branch: a member, or a keyless preview request falling through.
	const auth = await getAuthUser(request)
	const resolved =
		auth instanceof Response
			? null
			: await resolveSceneMembership(sceneId, auth.user.id)
	const membership =
		resolved && canPerformDashboardOperation('scene:read', resolved)
			? resolved
			: null

	if (isPreviewRequest && !membership) {
		return servePreviewAsset(request, url, { sceneId, assetId })
	}

	if (auth instanceof Response) {
		return auth
	}

	/*
	  Authorization gate first: a non-member gets the same 404 whether or not
	  the asset exists, so the route is no existence oracle.
	*/
	if (!membership) {
		return new Response('Asset not found', {
			status: 404,
			headers: noStoreHeaders()
		})
	}

	/*
	  A member may fetch every asset the scene links, plus the published GLB:
	  `/preview` and the dashboard load a published scene from the same
	  manifest an embed gets. Never narrowed to the embed's servable set, which
	  would refuse the draft's buffers to the editor.

	  Linked is checked through `scene_assets`, not a single-owner field on the
	  asset: assets are de-duplicated per project by content hash, so one row
	  can belong to several scenes.
	*/
	const [previewScene, isLinked] = await Promise.all([
		getPublishedScenePreview(membership.projectId, sceneId),
		isAssetLinkedToScene(assetId, sceneId)
	])

	const publishedModel = serveFromPublishedRow(
		request,
		{ sceneId, assetId },
		previewScene
	)
	if (publishedModel) return publishedModel

	if (!isLinked) {
		return new Response('Asset not found', {
			status: 404,
			headers: noStoreHeaders()
		})
	}

	try {
		const assetData = await downloadAsset(assetId)
		return assetResponse(assetData.data, assetData.mimeType)
	} catch (error) {
		reportServerError(error, {
			request,
			properties: { sceneId, assetId, userId: auth.user.id }
		})
		return new Response('Failed to load asset', {
			status: 500,
			headers: noStoreHeaders()
		})
	}
}

/**
 * A published scene's asset for an embed, keyed or keyless. Refusals keep the
 * one body: a domain refusal answers 403 and a busy limiter 429, but nothing
 * tells an unknown scene from an unpublished one.
 */
async function servePreviewAsset(
	request: Request,
	url: URL,
	target: { sceneId: string; assetId: string }
) {
	const projectId = url.searchParams.get('projectId')?.trim()
	if (!projectId) {
		return new Response('Project ID is required', {
			status: 400,
			headers: noStoreHeaders()
		})
	}

	const validation = await authorizeEmbedAccess({
		request,
		projectId,
		sceneId: target.sceneId
	})

	if (!validation.ok) {
		const status =
			validation.error === 'rate_limited'
				? 429
				: validation.error === 'domain_not_allowed'
					? 403
					: 404
		return new Response('Asset not found', {
			status,
			headers: noStoreHeaders()
		})
	}

	const previewScene = await getPublishedScenePreview(
		validation.projectId,
		target.sceneId
	)
	if (!previewScene) {
		return new Response('Asset not found', {
			status: 404,
			headers: noStoreHeaders()
		})
	}

	return servePublishedEmbedAsset(request, target, previewScene)
}
