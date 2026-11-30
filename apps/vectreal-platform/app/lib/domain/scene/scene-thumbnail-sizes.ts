/**
 * The smaller sizes and blurred placeholder a scene thumbnail is saved with.
 *
 * The publisher makes them from the same capture as the full image and sends
 * them in the full image's upload. The server stores each size as an asset of
 * its own, and the save links them beside the full image, so they are kept,
 * collected and reused exactly as every other scene asset is, and found again
 * by that link and their name. The placeholder is a few hundred bytes and
 * lives inline on the full image's row (`metadata.thumbnailPlaceholder`).
 *
 * Client and server both read this module: the field names are the contract
 * between the save and the upload action.
 */

/**
 * Width of the full image the publisher captures, at 16:9. A device that
 * cannot render that captures 1920 px instead, which only makes a browser
 * picking by this width take the full image a little early.
 */
export const THUMBNAIL_CAPTURE_WIDTH = 2560

/** Widths of the prepared sizes, smallest first. Heights keep the capture's aspect. */
export const THUMBNAIL_SIZE_WIDTHS = [640, 1280] as const

export type ThumbnailSizeWidth = (typeof THUMBNAIL_SIZE_WIDTHS)[number]

/** The query parameter that asks the thumbnail route for a size. */
export const THUMBNAIL_SIZE_PARAM = 'w'

/** The size a thumbnail URL's query asks for, or null for the full image. */
export function thumbnailSizeWidthFromParam(
	value: null | string
): null | ThumbnailSizeWidth {
	return THUMBNAIL_SIZE_WIDTHS.find((width) => String(width) === value) ?? null
}

/**
 * A stored thumbnail's prepared sizes as image versions, smallest first. A
 * scene whose sizes were not stored answers each with its full image.
 */
export function thumbnailSizeVersions(
	thumbnailUrl: string
): { src: string; width: ThumbnailSizeWidth }[] {
	return THUMBNAIL_SIZE_WIDTHS.map((width) => ({
		src: `${thumbnailUrl}?${THUMBNAIL_SIZE_PARAM}=${width}`,
		width
	}))
}

/** Width of the placeholder, a few hundred bytes drawn blurred while the image loads. */
export const THUMBNAIL_PLACEHOLDER_WIDTH = 32

/** The asset name a size is stored under. */
export const thumbnailSizeFileName = (width: ThumbnailSizeWidth) =>
	`scene-thumbnail-${width}.webp`

/** Every name a size is stored under. */
export const THUMBNAIL_SIZE_FILE_NAMES = THUMBNAIL_SIZE_WIDTHS.map(
	thumbnailSizeFileName
)

/** Whether a scene asset is one of the thumbnail's prepared sizes. */
export const isThumbnailSizeFileName = (name: string) =>
	THUMBNAIL_SIZE_FILE_NAMES.includes(name)

/** The upload form field that carries a size. */
export const thumbnailSizeField = (width: ThumbnailSizeWidth) =>
	`thumbnailSize${width}`

/** The upload form field that carries the placeholder, as a data URL. */
export const THUMBNAIL_PLACEHOLDER_FIELD = 'thumbnailPlaceholder'

/**
 * The longest placeholder accepted. It lives inline in a row read with the
 * thumbnail, so it stays tiny: a 32px WebP is about 300 bytes as a data URL,
 * a PNG (Safari cannot encode WebP) about four times that.
 */
export const THUMBNAIL_PLACEHOLDER_MAX_LENGTH = 4096

/** The largest size file accepted; a 1280px capture is a few tens of KB. */
export const THUMBNAIL_SIZE_MAX_BYTES = 2_000_000

const PLACEHOLDER_PATTERN =
	/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/

const SIZE_MIME_TYPES = new Set(['image/webp', 'image/png'])

export interface ThumbnailUploadExtras {
	sizes: { width: ThumbnailSizeWidth; file: File }[]
	placeholder?: string
}

/**
 * The sizes and placeholder sent with a thumbnail upload, or an error message
 * when one of them is not what the publisher makes. Absent fields are fine:
 * a save from before sizes existed, or one whose browser could not make them.
 */
export function readThumbnailUploadExtras(
	request: Record<string, unknown>
): ThumbnailUploadExtras | { error: string } {
	const sizes: ThumbnailUploadExtras['sizes'] = []
	for (const width of THUMBNAIL_SIZE_WIDTHS) {
		const value = request[thumbnailSizeField(width)]
		if (value === undefined) continue
		if (
			!(value instanceof File) ||
			!SIZE_MIME_TYPES.has(value.type) ||
			value.size === 0 ||
			value.size > THUMBNAIL_SIZE_MAX_BYTES
		) {
			return { error: `${thumbnailSizeField(width)} is not a thumbnail image` }
		}
		sizes.push({ width, file: value })
	}

	const placeholder = request[THUMBNAIL_PLACEHOLDER_FIELD]
	if (placeholder === undefined) return { sizes }
	if (
		typeof placeholder !== 'string' ||
		placeholder.length > THUMBNAIL_PLACEHOLDER_MAX_LENGTH ||
		!PLACEHOLDER_PATTERN.test(placeholder)
	) {
		return {
			error: `${THUMBNAIL_PLACEHOLDER_FIELD} is not a thumbnail placeholder`
		}
	}
	return { sizes, placeholder }
}
