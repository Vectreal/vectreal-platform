import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'

import { selectEmbedServableAssets, sideAssetIds } from './embed-asset-policy'
import { isThumbnailSizeFileName } from './scene-thumbnail-sizes'

import type {
	SceneAssetSummary,
	SceneFileGroup
} from '../../../types/dashboard'
import type { HotspotDefinition, ScenePresentationSettings } from '@vctrl/core'

/** The note on a draft buffer: it is stored as edited, not as it ships. */
export const UNCOMPRESSED_BUFFER_NOTE = 'uncompressed, compressed on publish'

/** The note on a thumbnail whose prepared sizes its row counts. */
export const THUMBNAIL_SIZES_NOTE = 'with its 640 and 1280 px sizes'

interface StoredFile {
	id: string
	name: string
	type: string
	fileSize: number | null
	mimeType: string | null
}

/**
 * Every file a scene stores, in the groups the scene page lists them under,
 * with each group's bytes and the total.
 *
 * - **Live**: what a visitor loads: the published GLB and the files an embed
 *   fetches beside it (`servedIds`, from `selectEmbedServableAssets`).
 * - **Draft working copy**: the rest of what the editor saves: document,
 *   buffers, textures, a thumbnail nobody is shown.
 * - **Original**: the kept upload the model is re-derived from.
 * - **Studio finish**: the baked model the editor shows, never served.
 *
 * A file is listed once, under the first group that claims it, so the groups
 * sum to `storedBytes` exactly. The thumbnail's prepared sizes are not files
 * anyone looks for: they are counted in the thumbnail's row, not listed.
 * `foldedLiveBytes` is what that adds to Live, which a visitor never loads
 * on top of the image they are shown.
 */
export function groupSceneFiles({
	published,
	modelAssets,
	servedIds,
	source,
	finish,
	compressesGeometryOnPublish
}: {
	published: StoredFile | null
	modelAssets: readonly StoredFile[]
	servedIds: ReadonlySet<string>
	source: StoredFile | null
	finish: StoredFile | null
	/** Whether publishing compresses geometry, so a draft buffer gets the note. */
	compressesGeometryOnPublish: boolean
}): { groups: SceneFileGroup[]; storedBytes: number; foldedLiveBytes: number } {
	const thumbnail = modelAssets.find(
		(asset) => asset.name === SCENE_THUMBNAIL_FILENAME
	)
	const sizes = thumbnail
		? modelAssets.filter((asset) => isThumbnailSizeFileName(asset.name))
		: []
	const sizeBytes = sizes.reduce(
		(total, size) => total + (size.fileSize ?? 0),
		0
	)
	const listed = new Set<string>(sizes.map((size) => size.id))
	const summarize = (file: StoredFile): SceneAssetSummary =>
		file === thumbnail && sizes.length > 0
			? {
					...summarizeFile(file),
					fileSize: (file.fileSize ?? 0) + sizeBytes,
					note: THUMBNAIL_SIZES_NOTE
				}
			: summarizeFile(file)

	const take = (files: readonly (StoredFile | null)[]) =>
		files.filter((file): file is StoredFile => {
			if (!file || listed.has(file.id)) return false
			listed.add(file.id)
			return true
		})

	const live = published
		? take([
				published,
				...modelAssets.filter((asset) => servedIds.has(asset.id))
			])
		: []
	const draft = take(modelAssets).map((asset): SceneAssetSummary =>
		compressesGeometryOnPublish && isBuffer(asset)
			? { ...summarize(asset), note: UNCOMPRESSED_BUFFER_NOTE }
			: summarize(asset)
	)

	const groups: SceneFileGroup[] = [
		{ key: 'live' as const, files: live.map(summarize) },
		{ key: 'draft' as const, files: draft },
		{ key: 'original' as const, files: take([source]).map(summarize) },
		{ key: 'finish' as const, files: take([finish]).map(summarize) }
	]
		.filter((group) => group.files.length > 0)
		.map((group) => ({ ...group, bytes: sumBytes(group.files) }))

	return {
		groups,
		storedBytes: groups.reduce((total, group) => total + group.bytes, 0),
		foldedLiveBytes: thumbnail && live.includes(thumbnail) ? sizeBytes : 0
	}
}

function summarizeFile(file: StoredFile): SceneAssetSummary {
	return {
		id: file.id,
		name: file.name,
		type: file.type,
		fileSize: file.fileSize,
		mimeType: file.mimeType
	}
}

function isBuffer(file: StoredFile): boolean {
	return (
		file.mimeType === 'application/octet-stream' || file.name.endsWith('.bin')
	)
}

function sumBytes(files: readonly SceneAssetSummary[]): number {
	return files.reduce((total, file) => total + (file.fileSize ?? 0), 0)
}

/**
 * The scene page's files, from what its loader read: the publication, the
 * saved settings an embed reads live (null when that read failed) and the
 * linked assets. Returns the groups, what they store, and the bytes Live
 * serves beside the GLB, which the page adds to its download size, so the
 * publishing card and the Live group are one figure from one read.
 */
export function buildSceneFiles({
	sceneId,
	published,
	settings,
	modelAssets,
	source,
	finish,
	compressesGeometryOnPublish
}: {
	sceneId: string
	published: StoredFile | null
	settings: {
		shadows?: { baked?: { assetId?: null | string } | null } | null
		presentation?: null | ScenePresentationSettings
		hotspots?: null | readonly HotspotDefinition[]
	} | null
	modelAssets: readonly StoredFile[]
	source: StoredFile | null
	finish: StoredFile | null
	compressesGeometryOnPublish: boolean
}): { groups: SceneFileGroup[]; storedBytes: number; sideAssetBytes: number } {
	const servedIds =
		published && settings
			? sideAssetIds(
					selectEmbedServableAssets({
						sceneId,
						publishedAssetId: published.id,
						sceneAssets: modelAssets,
						bakedShadowAssetId: settings.shadows?.baked?.assetId,
						presentation: settings.presentation,
						hotspots: settings.hotspots
					})
				)
			: new Set<string>()
	const { groups, storedBytes, foldedLiveBytes } = groupSceneFiles({
		published,
		modelAssets,
		servedIds,
		source,
		finish,
		compressesGeometryOnPublish
	})
	const live = groups.find((group) => group.key === 'live')
	return {
		groups,
		storedBytes,
		sideAssetBytes: live
			? live.bytes - (published?.fileSize ?? 0) - foldedLiveBytes
			: 0
	}
}
