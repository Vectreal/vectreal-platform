import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type ReactNode
} from 'react'

import {
	IMAGE_FADE as FADE,
	IMAGE_FADE_MS as FADE_MS,
	imageSrcSet,
	PLACEHOLDER_BLUR,
	prefersReducedMotion,
	settleCompleteImage,
	subscribeReducedMotion,
	type ImageVersion
} from './image-loading'

export type { ImageVersion }

export interface ProgressiveImageProps {
	/** The full image. Empty or missing shows `fallback`. */
	src?: null | string
	alt: string
	/**
	 * Prepared smaller sizes of `src`, smallest first. The browser picks the one
	 * `sizes` needs at the device's pixel density, so a small surface never
	 * downloads the full image; the smallest paints first when it is not that
	 * one.
	 */
	versions?: readonly ImageVersion[]
	/**
	 * Whether the smallest version paints first when the browser picks a larger
	 * one. On by default; a small surface with a `placeholder` turns it off,
	 * since the placeholder already covers the wait and the smallest version
	 * would be a second download thrown away.
	 */
	smallestFirst?: boolean
	/** A tiny image (a data URL of a few hundred bytes), drawn blurred until a real one has loaded. */
	placeholder?: null | string
	/** As on `<img>`: how wide the image is drawn, so the browser can pick a version. */
	sizes?: string
	/**
	 * The intrinsic size of `src`. Lets the full image compete with `versions`
	 * for the size `sizes` asks for, and sizes the box to its aspect ratio.
	 */
	width?: number
	height?: number
	loading?: 'eager' | 'lazy'
	fetchPriority?: 'auto' | 'high' | 'low'
	/** How the image fills the box. Defaults to `cover`. */
	fit?: 'contain' | 'cover'
	/**
	 * The box. Give it a size, here or through `width` and `height`. It is
	 * always a positioned box that clips its layers.
	 */
	className?: string
	style?: CSSProperties
	/** Shown when there is no image or every one of them failed to load. */
	fallback?: ReactNode
	onLoad?: () => void
	onError?: () => void
}

type LayerStatus = 'failed' | 'loaded'

interface Layer {
	/** What the layer loads, so a layer's status never outlives its source. */
	key: string
	src: string
	srcSet?: string
	sizes?: string
	alt: string
	role: 'full' | 'placeholder' | 'previous' | 'preview'
}

const LAYER: CSSProperties = {
	position: 'absolute',
	inset: 0,
	width: '100%',
	height: '100%',
	display: 'block'
}

/**
 * An image that loads in steps: a blurred placeholder, then each larger
 * prepared size, each cross-fading over the last as it arrives.
 *
 * Without `placeholder` or `versions` it is a plain image that fades in once
 * loaded and shows `fallback` when it has none or every source fails. When
 * `src` changes, the image that was showing stays until the new one has
 * loaded, rather than the box going empty in between.
 *
 * An image rendered on the server paints from the HTML as it arrives. Once
 * the page has taken over, a layer that has drawn nothing yet stays
 * transparent until it has loaded, so Safari never draws its alt text, and
 * a failed one is never drawn.
 *
 * A covered layer fades out only after the one above it has finished fading
 * in, so an opaque image never dips to the background on the way. Styled
 * inline rather than with utility classes, because `@vctrl/viewer` is to
 * bundle it and its classes carry their own prefix.
 */
export function ProgressiveImage({
	src,
	alt,
	versions,
	smallestFirst = true,
	placeholder,
	sizes,
	width,
	height,
	loading,
	fetchPriority,
	fit = 'cover',
	className,
	style,
	fallback,
	onLoad,
	onError
}: ProgressiveImageProps) {
	const reducedMotion = useSyncExternalStore(
		subscribeReducedMotion,
		prefersReducedMotion,
		() => false
	)
	// Each mounted layer's status, dropped when its element goes: a status
	// describes one `<img>`, not a URL, so a source shown again loads again.
	const [statuses, setStatuses] = useState<Record<string, LayerStatus>>({})
	// The last full image that loaded, kept under a new `src` until it loads,
	// and the one before it while the new one fades in over it.
	const [shown, setShown] = useState<Layer | null>(null)
	const [outgoing, setOutgoing] = useState<Layer | null>(null)

	const srcSet = src ? imageSrcSet(src, versions, width) : undefined

	const full: Layer | null = src
		? {
				key: `image:${src}|${srcSet ?? ''}|${srcSet ? (sizes ?? '') : ''}`,
				src,
				srcSet,
				sizes: srcSet ? sizes : undefined,
				alt,
				role: 'full'
			}
		: null
	const preview: Layer | null =
		srcSet && smallestFirst && versions?.[0]
			? {
					key: `preview:${versions[0].src}`,
					src: versions[0].src,
					alt: '',
					role: 'preview'
				}
			: null
	const behind = [shown, outgoing].find(
		(candidate) => candidate && full && candidate.key !== full.key
	)
	const previous: Layer | null = behind
		? { ...behind, alt: '', role: 'previous' }
		: null
	const blurred: Layer | null =
		placeholder && !previous
			? {
					key: `placeholder:${placeholder}`,
					src: placeholder,
					alt: '',
					role: 'placeholder'
				}
			: null

	const status = (layer: Layer | null) =>
		layer ? statuses[layer.key] : undefined
	const fullLoaded = status(full) === 'loaded'
	const previewLoaded = status(preview) === 'loaded'

	const failed =
		!full ||
		(status(full) === 'failed' && (!preview || status(preview) === 'failed'))

	const settle = (key: string, next: LayerStatus) => {
		// Once per element settling, which the load event and the check for an
		// image complete before hydration can both report.
		if (key === full?.key && statuses[key] !== next) {
			if (next === 'loaded') onLoad?.()
			else onError?.()
		}
		setStatuses((current) =>
			current[key] === next ? current : { ...current, [key]: next }
		)
	}
	// An element that goes takes its status with it, and is no longer an
	// image to keep under the next one.
	const forget = (key: string) => {
		setStatuses((current) => {
			if (!(key in current)) return current
			const rest = { ...current }
			delete rest[key]
			return rest
		})
		const without = (layer: Layer | null) => (layer?.key === key ? null : layer)
		setShown(without)
		setOutgoing(without)
	}

	/*
	  A full image that has loaded becomes the one kept under the next `src`.
	  The one it covers stays mounted until the fade over it has finished.
	*/
	const fullStatus = status(full)
	const latest = useRef({ full, shown, reducedMotion })
	latest.current = { full, shown, reducedMotion }
	// Fades still running, cleared whenever the image's effects are torn
	// down: on unmount, and when hidden, where its layers forget it anyway.
	const fades = useRef(new Set<ReturnType<typeof setTimeout>>())
	useEffect(() => {
		const pending = fades.current
		return () => {
			pending.forEach(clearTimeout)
			pending.clear()
		}
	}, [])
	useEffect(() => {
		const { full, shown, reducedMotion } = latest.current
		if (!full || fullStatus !== 'loaded' || shown?.key === full.key) return
		setOutgoing(shown)
		setShown(full)
		// Not cleared with the effect: a source changing again mid-fade must
		// still let this one go.
		const fade = setTimeout(
			() => {
				fades.current.delete(fade)
				setOutgoing((current) => (current === shown ? null : current))
			},
			reducedMotion ? 0 : FADE_MS
		)
		fades.current.add(fade)
	}, [full?.key, fullStatus])

	// Bottom to top. Each is drawn until a layer above it has loaded.
	const stack: { layer: Layer; covered: boolean }[] = []
	if (previous) {
		// Until the new image shows, or turns out to have nothing to show.
		stack.push({
			layer: previous,
			covered: fullLoaded || previewLoaded || failed
		})
	}
	if (blurred) {
		stack.push({ layer: blurred, covered: fullLoaded || previewLoaded })
	}
	if (preview) {
		stack.push({ layer: preview, covered: fullLoaded })
	}
	if (full) {
		stack.push({ layer: full, covered: false })
	}

	return (
		<div
			className={className}
			style={{
				...(width && height ? { aspectRatio: `${width} / ${height}` } : {}),
				...style,
				position: 'relative',
				overflow: 'hidden'
			}}
		>
			{/*
			  Failed layers stay mounted beside the fallback, so a source that
			  failed is not tried again until it is replaced.
			*/}
			{failed && fallback}
			{stack.map(({ layer, covered }) => (
				<ImageLayer
					// Keyed by source, so the image that was the full one stays
					// the same element, already painted, as the previous one.
					key={layer.key}
					layer={layer}
					covered={covered}
					loaded={status(layer) === 'loaded'}
					broken={status(layer) === 'failed'}
					loading={layer.role === 'placeholder' ? undefined : loading}
					fetchPriority={layer.role === 'full' ? fetchPriority : undefined}
					width={layer.role === 'full' ? width : undefined}
					height={layer.role === 'full' ? height : undefined}
					fit={fit}
					reducedMotion={reducedMotion}
					onSettle={(next) => settle(layer.key, next)}
					onForget={() => forget(layer.key)}
				/>
			))}
		</div>
	)
}

interface ImageLayerProps {
	layer: Layer
	/** A layer above it has loaded: it goes once that one has faded in. */
	covered: boolean
	loaded: boolean
	/** Failed to load: left in place, but neither drawn nor announced. */
	broken: boolean
	loading?: 'eager' | 'lazy'
	fetchPriority?: 'auto' | 'high' | 'low'
	width?: number
	height?: number
	fit: 'contain' | 'cover'
	reducedMotion: boolean
	onSettle: (status: LayerStatus) => void
	onForget: () => void
}

function ImageLayer({
	layer,
	covered,
	loaded,
	broken,
	loading,
	fetchPriority,
	width,
	height,
	fit,
	reducedMotion,
	onSettle,
	onForget
}: ImageLayerProps) {
	const imageRef = useRef<HTMLImageElement>(null)
	const settle = useRef(onSettle)
	settle.current = onSettle
	const forget = useRef(onForget)
	forget.current = onForget
	useEffect(() => () => forget.current(), [])

	/*
	  Drawn from the start, so an image rendered on the server paints from the
	  HTML as it arrives. One that has drawn nothing yet when the page takes
	  over is hidden until it has loaded, then fades in; Safari would draw its
	  alt text meanwhile. One partly drawn is left as it is. Before the browser
	  paints, so a hidden layer never shows first.
	*/
	const [fadesIn, setFadesIn] = useState(false)
	const visible = !broken && !covered && (loaded || !fadesIn)

	// Once per element: a layer is keyed by its source.
	useLayoutEffect(() => {
		const image = imageRef.current
		if (!image) return undefined
		if (!image.complete && image.naturalWidth === 0) setFadesIn(true)
		return settleCompleteImage(image, (loaded) =>
			settle.current(loaded ? 'loaded' : 'failed')
		)
	}, [])

	return (
		<img
			ref={imageRef}
			src={layer.src}
			srcSet={layer.srcSet}
			sizes={layer.sizes}
			alt={layer.alt}
			aria-hidden={layer.alt && !broken ? undefined : true}
			width={width}
			height={height}
			loading={loading}
			decoding="async"
			fetchPriority={fetchPriority}
			onLoad={() => settle.current('loaded')}
			onError={() => settle.current('failed')}
			style={{
				...LAYER,
				objectFit: fit,
				...(layer.role === 'placeholder' ? PLACEHOLDER_BLUR : {}),
				opacity: visible ? 1 : 0,
				// A covered layer waits for the one above to finish fading in.
				transition: reducedMotion
					? 'none'
					: visible
						? FADE
						: covered
							? `opacity 0s linear ${FADE_MS}ms`
							: 'none'
			}}
		/>
	)
}
