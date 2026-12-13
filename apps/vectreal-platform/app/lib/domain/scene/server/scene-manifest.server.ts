import { toLegacyLighting } from '@vctrl/core'

import {
	buildEmbedAssetRefs,
	buildPublishedModelRef,
	selectEmbedServableAssets,
	type PublishedModelRow
} from '../embed-asset-policy'
import { redactSettingsForEmbed } from '../embed-settings-policy'
import { isUrlServedSceneAsset } from '../scene-asset-roles'
import { THUMBNAIL_PLACEHOLDER_FIELD } from '../scene-thumbnail-sizes'
import { sceneSettingsService } from './scene-settings-service.server'

import type {
	SceneAssetRecord,
	SceneAssetRefMap,
	SceneEmbedManifestResponse,
	SceneManifestResponse,
	SceneSourceRef
} from '../../../../types/api'

const GLTF_JSON_MIME_TYPE = 'model/gltf+json'

/**
 * Maps asset rows to fetchable refs. The thumbnail, marker artwork and glTF
 * JSON are excluded: the loader treats every ref as part of the model.
 */
export function toAssetRefs(
	assets: SceneAssetRecord[],
	buildAssetUrl: (assetId: string) => string
): SceneAssetRefMap {
	const refs: SceneAssetRefMap = {}

	for (const asset of assets) {
		if (isUrlServedSceneAsset(asset)) continue
		if (asset.mimeType === GLTF_JSON_MIME_TYPE) continue

		refs[asset.id] = {
			url: buildAssetUrl(asset.id),
			fileName: asset.name,
			mimeType: asset.mimeType ?? 'application/octet-stream',
			byteSize: asset.fileSize ?? null
		}
	}

	return refs
}

/** The kept original as a fetchable ref, kept out of the model's refs. */
function toSourceRef(
	asset: SceneAssetRecord | null,
	buildAssetUrl: (assetId: string) => string
): SceneSourceRef | null {
	if (!asset) return null
	return {
		assetId: asset.id,
		url: buildAssetUrl(asset.id),
		fileName: asset.name,
		mimeType: asset.mimeType ?? 'application/octet-stream',
		byteSize: asset.fileSize ?? null
	}
}

export async function buildSceneManifest(
	sceneId: string,
	buildAssetUrl: (assetId: string) => string
): Promise<SceneManifestResponse> {
	const [sceneMetaResult, settingsResult, statsResult] =
		await Promise.allSettled([
			sceneSettingsService.getSceneMetadata(sceneId),
			sceneSettingsService.getSceneSettingsWithAssetRefs(sceneId, {
				readErrors: 'throw'
			}),
			sceneSettingsService.getSceneStats(sceneId)
		])

	// The settings carry the model, so a failed read fails the manifest. A body
	// built without them reads as a scene with nothing to load, under the same
	// ETag a good body gets, which a revalidating browser would then keep.
	// Meta and stats only decorate it, so they still degrade to null.
	if (settingsResult.status === 'rejected') {
		throw settingsResult.reason
	}

	const sceneMeta =
		sceneMetaResult.status === 'fulfilled' ? sceneMetaResult.value : null
	const settingsData = settingsResult.value
	const stats = statsResult.status === 'fulfilled' ? statsResult.value : null

	if (!settingsData) {
		return {
			sceneId,
			meta: sceneMeta,
			stats,
			settings: null,
			gltfJson: null,
			assetRefs: null,
			assets: null,
			settingsUpdatedAt: null,
			source: null
		}
	}

	return {
		sceneId,
		meta: settingsData.meta ?? sceneMeta,
		stats,
		settings: settingsData.settings,
		gltfJson: settingsData.gltfJson ?? null,
		assetRefs: toAssetRefs(settingsData.assets ?? [], buildAssetUrl),
		assets: settingsData.assets ?? null,
		settingsUpdatedAt: settingsData.settingsUpdatedAt
			? settingsData.settingsUpdatedAt.toISOString()
			: null,
		source: toSourceRef(settingsData.sourceAsset, buildAssetUrl)
	}
}

/**
 * The manifest of a published scene: what an embed receives, and what
 * `/preview` and the dashboard show of it.
 *
 * Deliberately a different function rather than a flag on
 * {@link buildSceneManifest}: a draft's preview and the publisher keep the
 * editor manifest untouched by construction, and the two shapes cannot drift
 * into each other by someone reading the flag the wrong way round.
 *
 * What an embed does NOT get, and why:
 * - `gltfJson` - the editor scene graph: node hierarchy, material graph, every
 *   internal name, and URIs of assets this caller may not fetch. Once
 *   `publishedModel` exists the embed has no use for it.
 * - `assets` - the raw row array leaks every editor filename and asset id.
 * - `stats` - nothing on the embed surface reads it.
 * - anything `redactSettingsForEmbed` strips: `internalOnly` hotspots, the
 *   hotspot cameras that would resurrect them, interactions targeting those
 *   cameras, and an unauthorized `shadows.baked` pointer. `SceneSettings`
 *   documents internal hotspots as excluded from the published runtime payload;
 *   `getSceneSettings` honors that behind a `forPublicView` flag no caller has
 *   ever passed, and this path never filtered at all, so they have been
 *   shipping to embeds.
 */
export async function buildEmbedSceneManifest(
	sceneId: string,
	published: PublishedModelRow,
	buildAssetUrl: (assetId: string) => string
): Promise<SceneEmbedManifestResponse> {
	return composeEmbedSceneManifest(
		sceneId,
		published,
		await readEmbedSceneSettings(sceneId),
		buildAssetUrl
	)
}

/**
 * The settings half of an embed manifest, which depends on nothing but the
 * scene id. Split out so the `/embed` document can read it alongside the
 * publication instead of after it.
 *
 * A failed read throws rather than reading as "no settings": a manifest built
 * from that would render the published model with default lighting and no
 * shadow, where a failure lets the caller fall back or report it.
 */
export function readEmbedSceneSettings(sceneId: string) {
	return sceneSettingsService.getSceneSettingsWithAssetRefs(sceneId, {
		includeGltfJson: false,
		readErrors: 'throw'
	})
}

export type EmbedSceneSettings = Awaited<
	ReturnType<typeof readEmbedSceneSettings>
>

/**
 * The placeholder recorded on the served thumbnail's row, which the upload
 * checked was a small image data URL (`readThumbnailUploadExtras`).
 */
function thumbnailPlaceholderField(thumbnail: SceneAssetRecord | undefined): {
	thumbnailPlaceholder?: string
} {
	const placeholder = (thumbnail?.metadata as Record<string, unknown> | null)?.[
		THUMBNAIL_PLACEHOLDER_FIELD
	]
	return typeof placeholder === 'string'
		? { thumbnailPlaceholder: placeholder }
		: {}
}

/**
 * Assembles an embed manifest from settings already read. Whatever the caller
 * read them for, only the published scene's own are ever passed here.
 */
export async function composeEmbedSceneManifest(
	sceneId: string,
	published: PublishedModelRow,
	settingsData: EmbedSceneSettings,
	buildAssetUrl: (assetId: string) => string
): Promise<SceneEmbedManifestResponse> {
	const publishedModel = buildPublishedModelRef(published, buildAssetUrl)

	if (!settingsData) {
		return {
			sceneId,
			meta: await sceneSettingsService.getSceneMetadata(sceneId),
			publishedModel,
			settings: null,
			assetRefs: {},
			settingsUpdatedAt: null
		}
	}

	// Viewers released before `lighting` read only the legacy keys.
	const settings =
		settingsData.settings && toLegacyLighting(settingsData.settings)
	const servable = selectEmbedServableAssets({
		sceneId,
		publishedAssetId: published.assetId,
		sceneAssets: settingsData.assets ?? [],
		bakedShadowAssetId: settings?.shadows?.baked?.assetId,
		presentation: settings?.presentation,
		hotspots: settings?.hotspots
	})

	return {
		sceneId,
		meta: settingsData.meta,
		publishedModel,
		settings: settings
			? redactSettingsForEmbed(settings, {
					bakeAssetId: servable.bakeAssetId,
					hotspotArtwork: {
						servableAssetIds: servable.hotspotArtworkAssetIds,
						buildAssetUrl
					}
				})
			: null,
		assetRefs: buildEmbedAssetRefs(
			servable,
			settingsData.assets ?? [],
			buildAssetUrl
		),
		...thumbnailPlaceholderField(
			settingsData.assets?.find(
				(asset) => asset.id === servable.thumbnailAssetId
			)
		),
		settingsUpdatedAt: settingsData.settingsUpdatedAt
			? settingsData.settingsUpdatedAt.toISOString()
			: null
	}
}
