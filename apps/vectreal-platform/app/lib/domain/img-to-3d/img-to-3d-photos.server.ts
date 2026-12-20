import { all as readHeicImages } from 'heic-decode'
import sharp from 'sharp'

/** How many photos one object is made from: front, side and back. */
export const GENERATION_PHOTO_COUNT = 3

/** The most one photo may weigh before it is decoded. */
export const GENERATION_MAX_PHOTO_BYTES = 15_000_000

/** Why a set of photos was refused, and which photo when it is one of them. */
export interface PhotoRefusal {
	photos: 'photosCount' | 'photoSize' | 'photoType'
	photoIndex?: number
}

export interface GenerationPhoto {
	bytes: Buffer
	extension: 'jpg' | 'png' | 'webp'
	contentType: 'image/jpeg' | 'image/png' | 'image/webp'
}

const OUTPUT_BY_FORMAT = {
	jpeg: { extension: 'jpg', contentType: 'image/jpeg' },
	png: { extension: 'png', contentType: 'image/png' },
	webp: { extension: 'webp', contentType: 'image/webp' }
} as const

/**
 * Turns photos of one object into the files the image-to-3D runtime takes.
 * Fewer than `GENERATION_PHOTO_COUNT` is the caller's call; this only refuses
 * more.
 *
 * The format is read from the bytes, never from the name or the browser's
 * type, so a renamed file is refused for what it is. Every photo is
 * re-encoded: that applies the camera's orientation and drops all metadata,
 * GPS position included, which nobody asked us to keep. HEIC becomes JPEG,
 * because sharp's prebuilt libvips has no HEVC decoder and the image-to-3D
 * runtime takes only JPEG, PNG and WebP. PNG and WebP keep their format so a
 * cut-out product keeps its transparency.
 */
export async function prepareGenerationPhotos(
	files: File[]
): Promise<
	{ ok: true; photos: GenerationPhoto[] } | { ok: false; refusal: PhotoRefusal }
> {
	if (files.length > GENERATION_PHOTO_COUNT) {
		return { ok: false, refusal: { photos: 'photosCount' } }
	}

	const photos: GenerationPhoto[] = []
	for (const [index, file] of files.entries()) {
		const photoIndex = index + 1
		if (file.size > GENERATION_MAX_PHOTO_BYTES) {
			return { ok: false, refusal: { photos: 'photoSize', photoIndex } }
		}

		const photo = await encodePhoto(Buffer.from(await file.arrayBuffer()))
		if (!photo) {
			return { ok: false, refusal: { photos: 'photoType', photoIndex } }
		}
		photos.push(photo)
	}

	return { ok: true, photos }
}

/**
 * The most pixels a photo may declare: 50 megapixels, just above a 48 MP
 * phone camera. Checked before decoding, because the HEIC decoder allocates
 * width x height x 4 bytes up front and has no limit of its own. A photo that
 * declares no size is refused too: nothing would bound what decoding it costs.
 */
const MAX_PHOTO_PIXELS = 50_000_000

export function exceedsPhotoPixelLimit(width: number, height: number): boolean {
	return !(width > 0 && height > 0) || width * height > MAX_PHOTO_PIXELS
}

/**
 * Decodes the first image of a HEIC file into JPEG.
 *
 * The pixel limit is checked again on the size libheif itself reports, which
 * is the size it allocates. sharp read the size from its own parse of the
 * header, and two parsers can disagree about one crafted file.
 */
async function heicToJpeg(input: Buffer): Promise<Buffer | null> {
	const images = await readHeicImages({ buffer: input })
	try {
		const [first] = images
		if (exceedsPhotoPixelLimit(first.width, first.height)) return null
		const decoded = await first.decode()
		const pixels = decoded.data
		// A view on the decoder's pixels, not a second copy of them.
		const view = Buffer.from(
			pixels.buffer,
			pixels.byteOffset,
			pixels.byteLength
		)
		return await sharp(view, {
			raw: { width: decoded.width, height: decoded.height, channels: 4 }
		})
			.jpeg({ quality: 92 })
			.toBuffer()
	} finally {
		images.dispose()
	}
}

async function encodePhoto(input: Buffer): Promise<GenerationPhoto | null> {
	let format: string | undefined
	let width = 0
	let height = 0
	try {
		;({ format, width = 0, height = 0 } = await sharp(input).metadata())
	} catch {
		return null
	}
	if (exceedsPhotoPixelLimit(width, height)) return null

	try {
		if (format === 'heif') {
			const bytes = await heicToJpeg(input)
			return bytes ? { bytes, ...OUTPUT_BY_FORMAT.jpeg } : null
		}

		const image = sharp(input).rotate()
		if (format === 'jpeg') {
			return {
				bytes: await image.jpeg({ quality: 92 }).toBuffer(),
				...OUTPUT_BY_FORMAT.jpeg
			}
		}
		if (format === 'webp') {
			return {
				bytes: await image.webp({ quality: 92 }).toBuffer(),
				...OUTPUT_BY_FORMAT.webp
			}
		}
		if (format === 'png') {
			// No quality option: on PNG it switches sharp to a 256-colour palette.
			return { bytes: await image.png().toBuffer(), ...OUTPUT_BY_FORMAT.png }
		}
	} catch {
		// Recognized by its header and still undecodable: a broken file.
		return null
	}

	return null
}
