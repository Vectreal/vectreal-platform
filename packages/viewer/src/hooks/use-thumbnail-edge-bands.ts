import { useEffect, type RefObject } from 'react'

import { paintEdgeFill, planEdgeFill } from '../components/thumbnail-edge-bands'

/**
 * Past this ratio a blurred fill gains nothing, and a large viewer on a dense
 * display would otherwise ask for a canvas past the browser's area limit.
 */
const MAX_PIXEL_RATIO = 2

/**
 * Keeps `canvas` filled with the bands a contained image leaves, repainted
 * whenever the canvas changes size.
 *
 * Painted from `image`, the loaded image on screen, or until there is one
 * from `placeholder`, so the bands are there as soon as the blur is. Without
 * either the canvas is cleared, so a new thumbnail never shows another one's
 * bands.
 *
 * The canvas is sized from its layout box, which a CSS transform does not
 * change, so it can carry the image's own scale and blur and stay aligned.
 */
export function useThumbnailEdgeBands(
	canvasRef: RefObject<HTMLCanvasElement | null>,
	enabled: boolean,
	image: HTMLImageElement | null,
	placeholder: string | undefined
): void {
	useEffect(() => {
		const canvas = canvasRef.current
		if (!enabled || !canvas) return
		const context = canvas.getContext('2d')
		if (!context) return

		const source =
			image ??
			(placeholder ? Object.assign(new Image(), { src: placeholder }) : null)

		const paint = () => {
			const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
			const width = Math.round(canvas.clientWidth * ratio)
			const height = Math.round(canvas.clientHeight * ratio)
			if (canvas.width !== width) canvas.width = width
			if (canvas.height !== height) canvas.height = height
			if (!source?.complete || source.naturalWidth === 0) {
				context.clearRect(0, 0, width, height)
				return
			}
			paintEdgeFill(
				context,
				source,
				planEdgeFill(
					{ width, height },
					{ width: source.naturalWidth, height: source.naturalHeight }
				)
			)
		}

		// A data URL decodes after this effect runs; the image on screen has
		// already loaded.
		paint()
		source?.addEventListener('load', paint)
		const observer =
			typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(paint)
		observer?.observe(canvas)

		return () => {
			source?.removeEventListener('load', paint)
			observer?.disconnect()
		}
	}, [canvasRef, enabled, image, placeholder])
}
