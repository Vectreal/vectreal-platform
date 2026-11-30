import {
	useLayoutEffect,
	useState,
	type CSSProperties,
	type RefObject
} from 'react'

/**
 * What every image that loads in steps shares: its srcset, its fade, its
 * blurred placeholder, and how to tell an image has loaded. `ProgressiveImage`
 * stacks layers on these; `@vctrl/viewer` draws its poster and loading
 * thumbnail with them and bundles only this module, so each embed downloads
 * just what one image needs.
 *
 * React only, no classes: the viewer's classes carry their own prefix.
 */

/** One prepared size of an image, `width` in pixels. */
export interface ImageVersion {
	src: string
	width: number
}

/** `--duration-base` and `--ease-out`: an inline style cannot read a CSS rule. */
export const IMAGE_FADE_MS = 250
export const IMAGE_FADE = `opacity ${IMAGE_FADE_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`

/**
 * A placeholder blurred past its pixels, and scaled so the blur's soft edge
 * stays outside the box.
 */
export const PLACEHOLDER_BLUR: CSSProperties = {
	filter: 'blur(16px)',
	transform: 'scale(1.1)'
}

/**
 * A box's style that draws `placeholder` blurred as its background, laid out
 * as the image over it is. Once the image has `loaded` it goes, after the
 * image's fade, so it never shows through an image with transparent parts.
 * Quotes, backslashes and line breaks are escaped, so no placeholder can end
 * the URL.
 */
export const placeholderBackground = (
	placeholder: string,
	fit: 'contain' | 'cover',
	loaded: boolean
): CSSProperties => ({
	...PLACEHOLDER_BLUR,
	background: `center / ${fit} no-repeat url("${placeholder.replace(/["\\\n]/g, encodeURIComponent)}")`,
	opacity: loaded ? 0 : 1,
	transition: `opacity 0s linear ${loaded ? IMAGE_FADE_MS : 0}ms`
})

/**
 * The `srcset` of `src` and its prepared smaller `versions`, or nothing when
 * it has none. `src` competes for the size `sizes` asks for only when its
 * `width` is known.
 */
export function imageSrcSet(
	src: string,
	versions: readonly ImageVersion[] | undefined,
	width: number | undefined
): string | undefined {
	if (!versions?.length) return undefined
	return [...versions, ...(width ? [{ src, width }] : [])]
		.map((version) => `${version.src} ${version.width}w`)
		.join(', ')
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/*
  Read only where the environment has `matchMedia`: every browser does, but
  jsdom does not, and every component test that renders an image would have
  to stub it.
*/
const reducedMotionQuery = () =>
	typeof window.matchMedia === 'function'
		? window.matchMedia(REDUCED_MOTION)
		: null

export const subscribeReducedMotion = (onChange: () => void) => {
	const query = reducedMotionQuery()
	query?.addEventListener('change', onChange)
	return () => query?.removeEventListener('change', onChange)
}

export const prefersReducedMotion = () => reducedMotionQuery()?.matches ?? false

/**
 * Reports an image that settled before React attached its listeners: a
 * cached one, or a server-rendered one that loaded or failed before
 * hydration. A complete image with no width either failed or is an SVG with
 * no size of its own, so `decode()`, which rejects only for the broken one,
 * decides. Returns what cancels a pending `decode()`.
 */
export function settleCompleteImage(
	image: HTMLImageElement,
	settle: (loaded: boolean) => void
): (() => void) | undefined {
	if (!image.complete) return undefined
	if (image.naturalWidth > 0) {
		settle(true)
		return undefined
	}
	if (typeof image.decode !== 'function') {
		settle(false)
		return undefined
	}
	let active = true
	image.decode().then(
		() => active && settle(true),
		() => active && settle(false)
	)
	return () => {
		active = false
	}
}

export type SettledImageStatus = 'loading' | 'loaded' | 'failed'

/**
 * Whether the image `src` names has loaded, failed or is still on its way,
 * with the handlers that tell it so, and the style that fades it in.
 *
 * The image is drawn from the start, so one rendered on the server paints
 * from the HTML as it arrives. Only an image that has drawn nothing yet when
 * the page takes over is hidden, and fades in once it has loaded; one that
 * is partly drawn is left as it is. A caller leaves a failed one out, so
 * what is behind it shows instead of a broken image.
 */
export function useSettledImage(
	imageRef: RefObject<HTMLImageElement | null>,
	src: string | undefined
) {
	const [settled, setSettled] = useState<null | {
		src: string
		loaded: boolean
	}>(null)
	// The source the image fades in for, set when it had drawn nothing yet.
	const [fadesIn, setFadesIn] = useState<null | {
		src: string
		instant: boolean
	}>(null)
	const status: SettledImageStatus =
		!src || settled?.src !== src
			? 'loading'
			: settled.loaded
				? 'loaded'
				: 'failed'

	// Before the browser paints, so a hidden image never shows first.
	useLayoutEffect(() => {
		const image = imageRef.current
		if (!src || !image) return undefined
		if (!image.complete && image.naturalWidth === 0) {
			setFadesIn({ src, instant: prefersReducedMotion() })
		}
		return settleCompleteImage(image, (loaded) => setSettled({ src, loaded }))
	}, [imageRef, src])

	const fade =
		src && fadesIn?.src === src
			? {
					opacity: status === 'loaded' ? 1 : 0,
					transition: fadesIn.instant ? 'none' : IMAGE_FADE
				}
			: undefined

	return {
		status,
		/** For the image's `style`: hidden until loaded when it had drawn nothing yet. */
		fade,
		onLoad: () => src && setSettled({ src, loaded: true }),
		onError: () => src && setSettled({ src, loaded: false })
	}
}
