import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type ReactNode
} from 'react'

/** One prepared size of an image, `width` in pixels. */
export interface ImageVersion {
	src: string
	width: number
}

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
	/** The full image loaded, with the element that shows it. */
	onLoad?: (image: HTMLImageElement) => void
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

/** `--duration-base` and `--ease-out`: an inline style cannot read a CSS rule. */
const FADE_MS = 250
const FADE = `opacity ${FADE_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`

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

const subscribeReducedMotion = (onChange: () => void) => {
	const query = reducedMotionQuery()
	query?.addEventListener('change', onChange)
	return () => query?.removeEventListener('change', onChange)
}

const prefersReducedMotion = () => reducedMotionQuery()?.matches ?? false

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
 * A layer is transparent until it has loaded, so Safari never draws alt text
 * or a broken-image icon for one still on its way. That also means an image
 * rendered on the server shows once the page has hydrated, not from the HTML;
 * its placeholder, drawn from the start, shows from the HTML.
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

	const candidates = [
		...(versions ?? []),
		...(src && width ? [{ src, width }] : [])
	]
	const srcSet =
		src && versions?.length
			? candidates
					.map((version) => `${version.src} ${version.width}w`)
					.join(', ')
			: undefined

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

	const settle = (key: string, next: LayerStatus, image: HTMLImageElement) => {
		// Once per element settling, which the load event and the check for an
		// image complete before hydration can both report.
		if (key === full?.key && statuses[key] !== next) {
			if (next === 'loaded') onLoad?.(image)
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
	useEffect(() => {
		const { full, shown, reducedMotion } = latest.current
		if (!full || fullStatus !== 'loaded' || shown?.key === full.key) return
		setOutgoing(shown)
		setShown(full)
		// Not cleared with the effect: a source changing again mid-fade must
		// still let this one go.
		setTimeout(
			() => setOutgoing((current) => (current === shown ? null : current)),
			reducedMotion ? 0 : FADE_MS
		)
	}, [full?.key, fullStatus])

	/*
	  A layer is drawn once it has loaded. The placeholder is drawn from the
	  start, so an image rendered on the server shows its blur from the HTML:
	  a data URL has nothing to wait for and, with no alt text, nothing to draw
	  in its place.
	*/
	const drawable = (layer: Layer) =>
		layer.role === 'placeholder'
			? status(layer) !== 'failed'
			: status(layer) === 'loaded'

	// Bottom to top. Each is drawn once loaded and until something above it is.
	const stack: { layer: Layer; visible: boolean }[] = []
	if (previous) {
		// Until the new image shows, or turns out to have nothing to show.
		stack.push({
			layer: previous,
			visible: !fullLoaded && !previewLoaded && !failed
		})
	}
	if (blurred) {
		stack.push({ layer: blurred, visible: !fullLoaded && !previewLoaded })
	}
	if (preview) {
		stack.push({ layer: preview, visible: previewLoaded && !fullLoaded })
	}
	if (full) {
		stack.push({ layer: full, visible: fullLoaded })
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
			{stack.map(({ layer, visible }) => (
				<ImageLayer
					// Keyed by source, so the image that was the full one stays
					// the same element, already painted, as the previous one.
					key={layer.key}
					layer={layer}
					visible={visible && drawable(layer)}
					broken={status(layer) === 'failed'}
					loading={layer.role === 'placeholder' ? undefined : loading}
					fetchPriority={layer.role === 'full' ? fetchPriority : undefined}
					width={layer.role === 'full' ? width : undefined}
					height={layer.role === 'full' ? height : undefined}
					fit={fit}
					reducedMotion={reducedMotion}
					onSettle={(next, image) => settle(layer.key, next, image)}
					onForget={() => forget(layer.key)}
				/>
			))}
		</div>
	)
}

interface ImageLayerProps {
	layer: Layer
	visible: boolean
	/** Failed to load: left in place, but not announced. */
	broken: boolean
	loading?: 'eager' | 'lazy'
	fetchPriority?: 'auto' | 'high' | 'low'
	width?: number
	height?: number
	fit: 'contain' | 'cover'
	reducedMotion: boolean
	onSettle: (status: LayerStatus, image: HTMLImageElement) => void
	onForget: () => void
}

function ImageLayer({
	layer,
	visible,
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
	  An image can settle before React attaches its listeners: a cached one,
	  or a server-rendered one that loaded or failed before hydration. A
	  complete image with no width either failed or is an SVG with no size of
	  its own, so `decode()`, which rejects only for the broken one, decides.
	  Once per element: a layer is keyed by its source.
	*/
	useLayoutEffect(() => {
		const image = imageRef.current
		if (!image?.complete) return
		if (image.naturalWidth > 0) {
			settle.current('loaded', image)
			return
		}
		if (typeof image.decode !== 'function') {
			settle.current('failed', image)
			return
		}
		let active = true
		image.decode().then(
			() => active && settle.current('loaded', image),
			() => active && settle.current('failed', image)
		)
		return () => {
			active = false
		}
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
			onLoad={(event) => settle.current('loaded', event.currentTarget)}
			onError={(event) => settle.current('failed', event.currentTarget)}
			style={{
				...LAYER,
				objectFit: fit,
				...(layer.role === 'placeholder'
					? // Blurred past its pixels, and scaled so the blur's soft edge
						// stays outside the box.
						{ filter: 'blur(16px)', transform: 'scale(1.1)' }
					: {}),
				opacity: visible ? 1 : 0,
				transition: reducedMotion
					? 'none'
					: visible
						? FADE
						: `opacity 0s linear ${FADE_MS}ms`
			}}
		/>
	)
}
