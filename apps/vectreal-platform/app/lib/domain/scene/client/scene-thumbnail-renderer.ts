import {
	THUMBNAIL_PLACEHOLDER_MAX_LENGTH,
	THUMBNAIL_PLACEHOLDER_WIDTH,
	THUMBNAIL_SIZE_MAX_BYTES,
	THUMBNAIL_SIZE_WIDTHS,
	thumbnailSizeFileName,
	type ThumbnailSizeWidth
} from '../scene-thumbnail-sizes'

/** The capture's own WebP quality (`OPENING_VIEW_CAPTURE_OPTIONS`). */
const SIZE_QUALITY = 0.86
/** Blurred on screen, so its detail never shows. */
const PLACEHOLDER_QUALITY = 0.5

export interface RenderedThumbnailSizes {
	sizes: { width: ThumbnailSizeWidth; file: File }[]
	placeholder?: string
}

/**
 * The widths a capture is drawn through on its way down, ending at each
 * target: halving while the next half still covers the target, so no single
 * draw shrinks by more than 2x. One draw from 2560 to 32 samples a handful of
 * the source's pixels per output pixel and shimmers; halving averages them.
 *
 * Targets as wide as the source or wider are left out: a size that is not
 * smaller saves nothing.
 */
export function planDownscale(
	sourceWidth: number,
	targets: readonly number[]
): { width: number; target: boolean }[] {
	const steps: { width: number; target: boolean }[] = []
	let current = sourceWidth
	for (const target of [...targets].sort((a, b) => b - a)) {
		if (target >= current) continue
		while (current / 2 > target) {
			current = Math.round(current / 2)
			steps.push({ width: current, target: false })
		}
		current = target
		steps.push({ width: target, target: true })
	}
	return steps
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
	new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, 'image/webp', quality)
	)

const toDataUrl = (blob: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result))
		reader.onerror = () => reject(reader.error)
		reader.readAsDataURL(blob)
	})

/**
 * The prepared sizes and the placeholder of a captured thumbnail, drawn from
 * the capture itself so every size shows exactly the same frame.
 *
 * WebP where the browser encodes it; Safari encodes PNG instead, as it does
 * for the capture. A PNG of a detailed frame can pass what the upload accepts
 * (`readThumbnailUploadExtras`), and one refused extra refuses the whole
 * thumbnail, so anything over is left out here instead. Null when the browser
 * cannot draw it at all, and the save then stores the full image alone, as it
 * did before sizes existed.
 */
export async function renderThumbnailSizes(
	capture: Blob
): Promise<null | RenderedThumbnailSizes> {
	try {
		const bitmap = await createImageBitmap(capture)
		const aspect = bitmap.height / bitmap.width
		let source: CanvasImageSource = bitmap

		const sizes: RenderedThumbnailSizes['sizes'] = []
		let placeholder: string | undefined

		for (const step of planDownscale(bitmap.width, [
			...THUMBNAIL_SIZE_WIDTHS,
			THUMBNAIL_PLACEHOLDER_WIDTH
		])) {
			const canvas = document.createElement('canvas')
			canvas.width = step.width
			canvas.height = Math.max(1, Math.round(step.width * aspect))
			const context = canvas.getContext('2d')
			if (!context) return null
			context.imageSmoothingEnabled = true
			context.imageSmoothingQuality = 'high'
			context.drawImage(source, 0, 0, canvas.width, canvas.height)
			source = canvas

			if (!step.target) continue
			if (step.width === THUMBNAIL_PLACEHOLDER_WIDTH) {
				const blob = await toBlob(canvas, PLACEHOLDER_QUALITY)
				const dataUrl = blob ? await toDataUrl(blob) : ''
				if (dataUrl.length <= THUMBNAIL_PLACEHOLDER_MAX_LENGTH) {
					placeholder = dataUrl || undefined
				}
				continue
			}
			const blob = await toBlob(canvas, SIZE_QUALITY)
			if (!blob) return null
			if (blob.size > THUMBNAIL_SIZE_MAX_BYTES) continue
			const width = step.width as ThumbnailSizeWidth
			sizes.push({
				width,
				file: new File([blob], thumbnailSizeFileName(width), {
					type: blob.type
				})
			})
		}
		bitmap.close()

		return { sizes: sizes.reverse(), placeholder }
	} catch {
		return null
	}
}
