import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'

import { resolveInteractionStart } from '../scene/scene-presentation'
import {
	THUMBNAIL_CAPTURE_WIDTH,
	THUMBNAIL_SIZE_WIDTHS,
	thumbnailSizeFileName
} from '../scene/scene-thumbnail-sizes'

import type { SceneEmbedManifestResponse } from '../../../types/api'
import type { ViewerImageSizes } from '@vctrl/viewer'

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

/** A scene's thumbnail as the viewer draws it: the full image, its sizes and placeholder. */
export interface EmbedThumbnail extends ViewerImageSizes {
	src: string
	versions: { src: string; width: number }[]
	width: number
}

/**
 * The scene's stored thumbnail among its asset refs, which is its poster,
 * with the sizes linked beside it (found by name, as the thumbnail is) and
 * the manifest's placeholder.
 */
export function embedThumbnail(
	assetRefs: SceneEmbedManifestResponse['assetRefs'] | null | undefined,
	placeholder: string | undefined
): EmbedThumbnail | undefined {
	const refs = Object.values(assetRefs ?? {})
	const urlOf = (fileName: string) =>
		refs.find((ref) => ref.fileName === fileName)?.url
	const src = urlOf(SCENE_THUMBNAIL_FILENAME)
	if (!src) return undefined
	return {
		src,
		versions: THUMBNAIL_SIZE_WIDTHS.flatMap((width) => {
			const url = urlOf(thumbnailSizeFileName(width))
			return url ? [{ src: url, width }] : []
		}),
		width: THUMBNAIL_CAPTURE_WIDTH,
		placeholder
	}
}

/**
 * The picture the scene page shows for a scene: the saved thumbnail, unless
 * its live copy holds another. The thumbnail route serves only the saved one,
 * so the live one is read from the manifest, where it is when visitors see it.
 */
export function scenePagePoster(
	manifest: Pick<SceneEmbedManifestResponse, 'meta' | 'assetRefs'> | null,
	savedThumbnailUrl: string | null | undefined
): string | null {
	const saved = savedThumbnailUrl || null
	if (!manifest?.meta || (manifest.meta.thumbnailUrl || null) === saved) {
		return saved
	}
	return embedThumbnail(manifest.assetRefs, undefined)?.src ?? null
}
