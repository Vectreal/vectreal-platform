import { useEffect, type RefObject } from 'react'

import { paintEdgeFill, planEdgeFill } from '../components/thumbnail-edge-bands'

/**
 * Past this ratio a blurred fill gains nothing, and a large viewer on a dense
 * display would otherwise ask for a canvas past the browser's area limit.
 */
const MAX_PIXEL_RATIO = 2

/**
 * Keeps `canvas` filled with the bands a contained `image` leaves, repainted
 * when the image loads and whenever the canvas changes size. Until the image
 * has loaded they are painted from its `placeholder`, so they are there as
 * soon as its blur is.
 *
 * The canvas is sized from its layout box, which a CSS transform does not
 * change, so it can carry the image's own scale and blur and stay aligned.
 * `src` only re-runs the fill, so a new thumbnail never shows the old one's
 * bands while it loads.
 *
 * Painted from a copy of the file the image picked, never from the image:
 * picked from a `srcset`, its natural size is the file's divided by the
 * density it was picked at, while `drawImage` reads the file's own pixels, so
 * the edge row planned from it would be a row partway down the file. The copy
 * has no `srcset`, so its natural size is its pixel size, and it comes from
 * the cache the image just filled.
 */
export function useThumbnailEdgeBands(
	canvasRef: RefObject<HTMLCanvasElement | null>,
	imageRef: RefObject<HTMLImageElement | null>,
	enabled: boolean,
	src: string,
	placeholder?: string
): void {
	useEffect(() => {
		const canvas = canvasRef.current
		const image = imageRef.current
		if (!enabled || !canvas || !image) return
		const context = canvas.getContext('2d')
		if (!context) return

		const blur = placeholder
			? Object.assign(new Image(), { src: placeholder })
			: null
		// `next` is a copy still loading; `file` keeps painting until it has.
		let file: HTMLImageElement | null = null
		let next: HTMLImageElement | null = null

		const paint = () => {
			const source = [file, blur].find(
				(candidate) => candidate?.complete && candidate.naturalWidth > 0
			)
			const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
			const width = Math.round(canvas.clientWidth * ratio)
			const height = Math.round(canvas.clientHeight * ratio)
			if (canvas.width !== width) canvas.width = width
			if (canvas.height !== height) canvas.height = height
			paintEdgeFill(
				context,
				source ?? image,
				source
					? planEdgeFill(
							{ width, height },
							{ width: source.naturalWidth, height: source.naturalHeight }
						)
					: []
			)
		}

		const adopt = () => {
			file = next
			next = null
			paint()
		}

		// Again on every load: the image picks another file when its frame
		// grows past the one it has.
		const followImage = () => {
			if (!image.currentSrc || (next ?? file)?.src === image.currentSrc) return
			next?.removeEventListener('load', adopt)
			next = Object.assign(new Image(), { src: image.currentSrc })
			// From the memory cache it can be decoded already: painted now, so
			// the bands never trail the image by a task.
			if (next.complete && next.naturalWidth > 0) adopt()
			else next.addEventListener('load', adopt)
		}

		// A cached image can be complete before this effect runs, so its `load`
		// has already fired.
		if (image.complete) followImage()
		paint()
		image.addEventListener('load', followImage)
		blur?.addEventListener('load', paint)
		const observer =
			typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(paint)
		observer?.observe(canvas)

		return () => {
			image.removeEventListener('load', followImage)
			next?.removeEventListener('load', adopt)
			blur?.removeEventListener('load', paint)
			observer?.disconnect()
		}
	}, [canvasRef, imageRef, enabled, src, placeholder])
}
