import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'

import { resolveInteractionStart } from '../scene/scene-presentation'

import type { SceneEmbedManifestResponse } from '../../../types/api'

/**
 * Whether a scene page shows the scene's poster and loads nothing until a
 * visitor clicks: the scene is set to load on click (`interactionStart:
 * 'tap'`). The document's resource hints and the page read this one answer,
 * so a page that waits never preloads what it is not going to load.
 *
 * Without a manifest in the document the page cannot know, and loads at
 * once, as every scene did before the setting existed.
 */
export function embedWaitsForVisitor(
	manifest: Pick<SceneEmbedManifestResponse, 'settings'> | null | undefined
): boolean {
	return resolveInteractionStart(manifest?.settings?.presentation) === 'tap'
}

/** The scene's stored thumbnail among its asset refs, which is its poster. */
export function embedThumbnailUrl(
	assetRefs: SceneEmbedManifestResponse['assetRefs'] | null | undefined
): string | undefined {
	return Object.values(assetRefs ?? {}).find(
		(ref) => ref.fileName === SCENE_THUMBNAIL_FILENAME
	)?.url
}
