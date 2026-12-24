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
	liveAssets,
	modelAssets,
	servedIds,
	source,
	finish,
	compressesGeometryOnPublish
}: {
	published: StoredFile | null
	/** The files linked by what visitors get: a live copy's, or the saved scene's. */
	liveAssets: readonly StoredFile[]
	/** The files the saved scene links. */
	modelAssets: readonly StoredFile[]
	servedIds: ReadonlySet<string>
	source: StoredFile | null
	finish: StoredFile | null
	/** Whether publishing compresses geometry, so a draft buffer gets the note. */
	compressesGeometryOnPublish: boolean
}): { groups: SceneFileGroup[]; storedBytes: number; foldedLiveBytes: number } {
	const liveSizes = thumbnailSizes(liveAssets)
	const draftSizes = thumbnailSizes(modelAssets)
	const listed = new Set([...liveSizes, ...draftSizes].map(({ id }) => id))

	const take = (files: readonly (StoredFile | null)[]) =>
		files.filter((file): file is StoredFile => {
			if (!file || listed.has(file.id)) return false
			listed.add(file.id)
			return true
		})

	const live = published
		? take([
				published,
				...liveAssets.filter((asset) => servedIds.has(asset.id))
			])
		: []
	const draft = take(modelAssets).map((asset): SceneAssetSummary =>
		compressesGeometryOnPublish && isBuffer(asset)
			? { ...summarizeFile(asset, draftSizes), note: UNCOMPRESSED_BUFFER_NOTE }
			: summarizeFile(asset, draftSizes)
	)

	const groups: SceneFileGroup[] = [
		{
			key: 'live' as const,
			files: live.map((file) => summarizeFile(file, liveSizes))
		},
		{ key: 'draft' as const, files: draft },
		{
			key: 'original' as const,
			files: take([source]).map((file) => summarizeFile(file))
		},
		{
			key: 'finish' as const,
			files: take([finish]).map((file) => summarizeFile(file))
		}
	]
		.filter((group) => group.files.length > 0)
		.map((group) => ({ ...group, bytes: sumBytes(group.files) }))

	return {
		groups,
		storedBytes: groups.reduce((total, group) => total + group.bytes, 0),
		foldedLiveBytes: live.some(isThumbnail) ? sumBytes(liveSizes) : 0
	}
}

const isThumbnail = (file: StoredFile) => file.name === SCENE_THUMBNAIL_FILENAME

/** The prepared sizes linked beside a thumbnail; none without it. */
const thumbnailSizes = (files: readonly StoredFile[]) =>
	files.some(isThumbnail)
		? files.filter(({ name }) => isThumbnailSizeFileName(name))
		: []

/** A file's row; the thumbnail's counts the prepared sizes beside it. */
function summarizeFile(
	file: StoredFile,
	sizes: readonly StoredFile[] = []
): SceneAssetSummary {
	const { id, name, type, fileSize, mimeType } = file
	return isThumbnail(file) && sizes.length > 0
		? {
				id,
				name,
				type,
				fileSize: (fileSize ?? 0) + sumBytes(sizes),
				mimeType,
				note: THUMBNAIL_SIZES_NOTE
			}
		: { id, name, type, fileSize, mimeType }
}

function isBuffer(file: StoredFile): boolean {
	return (
		file.mimeType === 'application/octet-stream' || file.name.endsWith('.bin')
	)
}

function sumBytes(files: readonly { fileSize: number | null }[]): number {
	return files.reduce((total, file) => total + (file.fileSize ?? 0), 0)
}

/**
 * The scene page's files, from what its loader read: the publication, the
 * settings and files visitors get (settings null when that read failed) and
 * the files the saved scene links. Returns the groups, what they store, and the bytes Live
 * serves beside the GLB, which the page adds to its download size, so the
 * publishing card and the Live group are one figure from one read.
 */
export function buildSceneFiles({
	sceneId,
	published,
	settings,
	liveAssets,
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
	liveAssets: readonly StoredFile[]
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
						sceneAssets: liveAssets,
						bakedShadowAssetId: settings.shadows?.baked?.assetId,
						presentation: settings.presentation,
						hotspots: settings.hotspots
					})
				)
			: new Set<string>()
	const { groups, storedBytes, foldedLiveBytes } = groupSceneFiles({
		published,
		liveAssets,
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
