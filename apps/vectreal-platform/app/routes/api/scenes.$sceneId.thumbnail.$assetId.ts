import { LoaderFunctionArgs } from 'react-router'

import { UUID_REGEX } from '../../constants/utility-constants'
import {
	downloadAsset,
	findSceneThumbnailAsset,
	findSceneThumbnailSizeAssetId
} from '../../lib/domain/asset/asset-storage.server'
import { canPerformDashboardOperation } from '../../lib/domain/dashboard/dashboard-operations'
import { resolveSceneMembership } from '../../lib/domain/dashboard/dashboard-permissions.server'
import {
	THUMBNAIL_SIZE_PARAM,
	thumbnailSizeFileName,
	thumbnailSizeWidthFromParam
} from '../../lib/domain/scene/scene-thumbnail-sizes'
import { buildSceneThumbnailUrl } from '../../lib/domain/scene/scene-thumbnail-url'
import { assetResponse } from '../../lib/http/asset-response.server'
import { getAuthUser } from '../../lib/http/auth.server'
import { reportServerError } from '../../lib/observability/report-server-error.server'

export async function loader({ request, params }: LoaderFunctionArgs) {
	const auth = await getAuthUser(request)
	if (auth instanceof Response) {
		return auth
	}

	const sceneId = params.sceneId?.trim()
	const assetId = params.assetId?.trim()

	if (!sceneId || !assetId) {
		return new Response('Missing scene or asset ID', { status: 400 })
	}

	/*
	  Authorization gate first, as on the assets route: a non-member gets the
	  same 404 whether or not the thumbnail exists, so the route is no
	  existence oracle. A malformed id names no scene and would fail the uuid
	  cast in Postgres, so it gets that 404 too rather than a 500.

	  Not filtered by `assets.ownerId`: a scene you are entitled to open must
	  show its thumbnail whichever colleague uploaded it.
	*/
	const membership =
		UUID_REGEX.test(sceneId) &&
		(await resolveSceneMembership(sceneId, auth.user.id))
	if (!membership || !canPerformDashboardOperation('scene:read', membership)) {
		return new Response('Thumbnail not found', { status: 404 })
	}

	// The thumbnail is whatever `scenes.thumbnail_url` names, never the asset
	// row's `metadata.sceneId`: content-hash de-duplication shares one row
	// between scenes, and that field names only the first.
	const thumbnail = await findSceneThumbnailAsset(sceneId, assetId)
	if (!thumbnail) {
		return new Response('Thumbnail not found', { status: 404 })
	}

	/*
	  A prepared size, when the URL asks for one and the scene stored it. The
	  thumbnail above is authorized; its sizes are found through the same
	  scene's links, so this reaches nothing the full image does not. A scene
	  without one is sent to the full image, so the browser caches that once
	  rather than under every size's URL.
	*/
	const width = thumbnailSizeWidthFromParam(
		new URL(request.url).searchParams.get(THUMBNAIL_SIZE_PARAM)
	)
	const sizeAssetId = width
		? await findSceneThumbnailSizeAssetId(
				sceneId,
				assetId,
				thumbnailSizeFileName(width)
			)
		: undefined
	if (width && !sizeAssetId) {
		return new Response(null, {
			status: 302,
			headers: {
				Location: buildSceneThumbnailUrl(sceneId, assetId),
				'Cache-Control': 'private, max-age=300'
			}
		})
	}

	try {
		const assetData = await downloadAsset(sizeAssetId ?? assetId)
		return assetResponse(assetData.data, assetData.mimeType, {
			'Last-Modified': thumbnail.updatedAt.toUTCString()
		})
	} catch (error) {
		reportServerError(error, {
			request,
			properties: { sceneId, assetId, userId: auth.user.id }
		})
		return new Response('Failed to load thumbnail', { status: 500 })
	}
}
