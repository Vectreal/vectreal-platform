import { UUID_REGEX } from '../../../../constants/utility-constants'
import { readThumbnailPlaceholders } from '../../asset/asset-storage.server'
import { thumbnailAssetIdFromUrl } from '../scene-thumbnail-url'

/**
 * Scene rows with the blurred placeholder their thumbnail was saved with, so
 * a list paints it in the first frame instead of an empty well. One read by
 * asset id for the whole list; null where the scene has no thumbnail or it
 * was saved before placeholders existed.
 */
export async function withThumbnailPlaceholders<
	T extends { thumbnailUrl: null | string; projectId: string }
>(
	rows: readonly T[]
): Promise<(T & { thumbnailPlaceholder: null | string })[]> {
	const assetIdOf = (row: T) => {
		const assetId = thumbnailAssetIdFromUrl(row.thumbnailUrl)
		return assetId && UUID_REGEX.test(assetId) ? assetId : null
	}
	const placeholders = await readThumbnailPlaceholders([
		...new Set(rows.map(assetIdOf).filter((id): id is string => id !== null))
	])

	return rows.map((row) => {
		const assetId = assetIdOf(row)
		const stored = assetId ? placeholders.get(assetId) : undefined
		return {
			...row,
			// Only an image stored in the scene's own project, as the thumbnail
			// route serves only that one.
			thumbnailPlaceholder:
				stored && stored.projectId === row.projectId ? stored.placeholder : null
		}
	})
}
