interface BuildPreviewSceneEndpointParams {
	sceneId: string
	projectId: string
	token?: string
	/** The saved scene of a live one, which only a member is given. */
	savedVersion?: boolean
}

/**
 * The endpoint a preview surface loads a scene from.
 *
 * Preview reads are scoped by project and, for share links, by token, so the
 * scene id alone does not identify the request.
 */
export function buildPreviewSceneEndpoint({
	sceneId,
	projectId,
	token,
	savedVersion
}: BuildPreviewSceneEndpointParams): string {
	const endpointParams = new URLSearchParams({
		projectId,
		preview: '1'
	})

	if (token) {
		endpointParams.set('token', token)
	}

	if (savedVersion) {
		endpointParams.set('version', 'saved')
	}

	return `/api/scenes/${sceneId}?${endpointParams.toString()}`
}

/** Whether a preview request asks for the saved scene of a live one. */
export const asksForSavedVersion = (url: URL): boolean =>
	url.searchParams.get('version') === 'saved'

/**
 * A scene asset as a signed-in preview surface fetches it: scoped by project
 * like the manifest, and authenticated by the session cookie.
 */
export function buildPreviewAssetUrl({
	sceneId,
	projectId,
	assetId
}: {
	sceneId: string
	projectId: string
	assetId: string
}): string {
	const query = new URLSearchParams({ preview: '1', projectId })
	return `/api/scenes/${sceneId}/assets/${assetId}?${query}`
}
