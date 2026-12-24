import { useEffect, useState } from 'react'

import type { ScenePublishStateResponse } from '../../types/api'

/**
 * A scene's publication as last answered: what a publish or unpublish just
 * said, until the page has loaded the scene's state again.
 */
export function useShownPublishState(loaded: ScenePublishStateResponse) {
	const [answered, setAnswered] = useState<ScenePublishStateResponse | null>(
		null
	)
	useEffect(() => {
		setAnswered(null)
	}, [
		loaded.sceneId,
		loaded.status,
		loaded.publishedAt,
		loaded.publishedAssetId,
		loaded.publishedAssetSizeBytes
	])
	// An answer for a scene that is no longer the one open says nothing here.
	const shown = answered?.sceneId === loaded.sceneId ? answered : loaded
	return [shown, setAnswered] as const
}
