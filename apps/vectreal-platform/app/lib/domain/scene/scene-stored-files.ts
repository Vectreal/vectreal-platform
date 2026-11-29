import type {
	SceneAssetSummary,
	SceneFileGroup
} from '../../../types/dashboard'

/** The note on a draft buffer: it is stored as edited, not as it ships. */
export const UNCOMPRESSED_BUFFER_NOTE = 'uncompressed, compressed on publish'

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
 * sum to `storedBytes` exactly.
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
}): { groups: SceneFileGroup[]; storedBytes: number } {
	const listed = new Set<string>()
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
		storedBytes: groups.reduce((total, group) => total + group.bytes, 0)
	}
}

function summarize(file: StoredFile): SceneAssetSummary {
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
