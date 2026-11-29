import {
	DRACO_DECODER_PATH,
	KTX2_TRANSCODER_PATH,
	resolveEnvironmentFiles,
	SCENE_THUMBNAIL_FILENAME
} from '@vctrl/core'

import { isThumbnailSizeFileName } from '../scene/scene-thumbnail-sizes'
import { embedThumbnail, embedWaitsForVisitor } from './embed-poster'

import type { SceneEmbedManifestResponse } from '../../../types/api'

export interface EmbedPreload {
	href: string
	as: 'fetch' | 'image'
	fetchPriority: 'high' | 'low' | 'auto'
	/**
	 * The CORS mode of the request the preload stands in for: `anonymous` for
	 * the loaders' fetches and texture images, none for a plain `<img>`.
	 */
	crossOrigin: 'anonymous' | null
	/**
	 * For an image drawn from a `srcset`: the same candidates and `sizes`, so
	 * the browser preloads the one the image will pick rather than `href`.
	 */
	imageSrcSet?: string
	imageSizes?: string
}

export interface EmbedResourceHints {
	/** Third-party origins to open a connection to before anything asks. */
	preconnect: string[]
	preload: EmbedPreload[]
}

/**
 * The thumbnail, the first thing an embed paints, drawn by an `<img>` without
 * CORS. Drawn from its sizes when it has them, so the preload names the same
 * candidates and `sizes` (`ViewerImageSizes`) and the browser fetches the one
 * the image will pick.
 */
function thumbnailPreload(
	manifest: SceneEmbedManifestResponse
): EmbedPreload[] {
	const thumbnail = embedThumbnail(
		manifest.assetRefs,
		manifest.thumbnailPlaceholder
	)
	if (!thumbnail) return []
	return [
		{
			href: thumbnail.src,
			as: 'image',
			fetchPriority: 'high',
			crossOrigin: null,
			...(thumbnail.versions.length > 0
				? {
						imageSrcSet: [
							...thumbnail.versions,
							{ src: thumbnail.src, width: thumbnail.width }
						]
							.map((version) => `${version.src} ${version.width}w`)
							.join(', '),
						imageSizes: '100vw'
					}
				: {})
		}
	]
}

/**
 * What an embed's document should start downloading before any script runs.
 *
 * Without these the browser learns of the model only once the page has
 * hydrated and the loader asks for it, and of the environment map and the
 * Draco decoder or KTX2 transcoder only after that. Each href is exactly what the client will
 * request, built by the same function, because a preload is reused only by a
 * request for the same URL and is otherwise a second download.
 */
export function resolveEmbedResourceHints(
	manifest: SceneEmbedManifestResponse
): EmbedResourceHints {
	/*
	  A scene that loads on click shows its poster until then: the thumbnail
	  is the only thing it paints, and the model, map and decoders may never
	  be asked for.
	*/
	if (embedWaitsForVisitor(manifest)) {
		return { preconnect: [], preload: thumbnailPreload(manifest) }
	}

	const preload: EmbedPreload[] = [
		{
			href: manifest.publishedModel.url,
			as: 'fetch',
			fetchPriority: 'high',
			crossOrigin: 'anonymous'
		}
	]

	const environment = resolveEnvironmentFiles(
		manifest.settings?.environment ?? {}
	)
	const environmentFiles = Array.isArray(environment)
		? environment
		: [environment]
	for (const href of environmentFiles) {
		preload.push({
			href,
			as: 'fetch',
			fetchPriority: 'auto',
			crossOrigin: 'anonymous'
		})
	}

	// Only for a model known to need them. A preload nothing uses costs the
	// download and a console warning, and an older GLB that says nothing
	// either way has its decoder warmed by the loader instead.
	const decoderFiles = [
		...(manifest.publishedModel.usesDraco === true
			? ['draco_wasm_wrapper.js', 'draco_decoder.wasm'].map(
					(file) => `${DRACO_DECODER_PATH}${file}`
				)
			: []),
		...(manifest.publishedModel.usesKtx2 === true
			? ['basis_transcoder.js', 'basis_transcoder.wasm'].map(
					(file) => `${KTX2_TRANSCODER_PATH}${file}`
				)
			: [])
	]
	for (const href of decoderFiles) {
		preload.push({
			href,
			as: 'fetch',
			fetchPriority: 'auto',
			crossOrigin: 'anonymous'
		})
	}

	for (const ref of Object.values(manifest.assetRefs)) {
		if (
			ref.fileName === SCENE_THUMBNAIL_FILENAME ||
			isThumbnailSizeFileName(ref.fileName)
		) {
			continue
		}
		// The bake: a texture three loads in CORS mode once the scene renders.
		preload.push({
			href: ref.url,
			as: 'image',
			fetchPriority: 'low',
			crossOrigin: 'anonymous'
		})
	}
	preload.push(...thumbnailPreload(manifest))

	const preconnect = [
		...new Set(
			environmentFiles
				.filter((href) => /^https?:\/\//.test(href))
				.map((href) => new URL(href).origin)
		)
	]

	return { preconnect, preload }
}
