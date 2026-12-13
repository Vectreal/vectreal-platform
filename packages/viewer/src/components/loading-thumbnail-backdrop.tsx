import {
	imageSrcSet,
	placeholderBackground,
	useSettledImage
} from '@shared/components/ui/image-loading'
import { useEffect, useRef, useState } from 'react'

import { useThumbnailEdgeBands } from '../hooks/use-thumbnail-edge-bands'
import { cn, withHostClasses } from './class-names'
import { useViewerMessages } from './viewer-messages'

import type { ViewerLoadingThumbnail } from '../types/viewer-types'

interface LoadingThumbnailBackdropProps {
	thumbnail: ViewerLoadingThumbnail
	isLoaded: boolean
}

/**
 * `true` keeps the default blur, `false` drops it, a string replaces it. Kept
 * separate so the two falsy-ish cases stay distinguishable.
 */
const resolveBlurClass = (blur: ViewerLoadingThumbnail['blur']) => {
	if (blur === false) return null
	if (typeof blur === 'string') return blur
	return 'vv:blur-sm'
}

const LoadingThumbnailBackdrop = ({
	thumbnail,
	isLoaded
}: LoadingThumbnailBackdropProps) => {
	const messages = useViewerMessages()
	const [isEntered, setIsEntered] = useState(false)
	const bandsRef = useRef<HTMLCanvasElement>(null)
	const imageRef = useRef<HTMLImageElement>(null)
	const isContained = thumbnail.objectFit === 'contain'
	// The fill mirrors how the viewer lays the image out. A host's `className`
	// can restyle the image in ways the fill cannot follow (its box, transform,
	// filter or position), so a styled image keeps plain contain.
	const fillsBands = isContained && !thumbnail.className
	useThumbnailEdgeBands(
		bandsRef,
		imageRef,
		fillsBands,
		thumbnail.src,
		thumbnail.placeholder
	)

	const { status, onLoad, onError } = useSettledImage(imageRef, thumbnail.src)

	useEffect(() => {
		const frameId = requestAnimationFrame(() => {
			setIsEntered(true)
		})

		return () => {
			cancelAnimationFrame(frameId)
		}
	}, [])

	// The bands carry the image's own blur and scale, so they stay continuous
	// with its edges through the entry transition.
	const motionClassName = cn(
		'vv:transition-transform vv:duration-700 vv:ease-out',
		resolveBlurClass(thumbnail.blur),
		isLoaded ? 'vv:scale-100' : isEntered ? 'vv:scale-105' : 'vv:scale-110'
	)
	const imageClassName = withHostClasses(
		cn(
			// Positioned, so it paints above the canvas that sits behind it.
			'vv:relative vv:h-full vv:w-full',
			isContained ? 'vv:object-contain' : 'vv:object-cover',
			motionClassName
		),
		thumbnail.className
	)

	/*
	  A compositing layer of its own (`will-change`), so the blurred layers are
	  never repainted for what changes above them, the loader's words or a
	  host's own loader. iOS Safari showed a hard-edged box behind the loader
	  in which the image was blurred from that box's pixels alone, which is
	  what re-running the blur on a repainted rect would draw. Desktop
	  WebKit does not show it, so the mechanism is inferred, not observed.
	*/
	return (
		<div
			className={cn(
				'vv:absolute vv:inset-0 vv:overflow-hidden vv:transition-opacity vv:duration-700 vv:ease-out vv:will-change-[opacity]',
				isLoaded
					? 'vv:opacity-0'
					: isEntered
						? 'vv:opacity-100'
						: 'vv:opacity-0'
			)}
		>
			{/*
			  Contained, the image leaves bands on any viewport that is not its
			  own aspect, and the scene's stage only paints once its settings
			  load. Its edges stretched across them fill the bands from the first
			  frame (`thumbnail-edge-bands.ts`).
			*/}
			{fillsBands && (
				<canvas
					ref={bandsRef}
					aria-hidden
					className={cn(
						'vv:absolute vv:inset-0 vv:h-full vv:w-full',
						motionClassName
					)}
				/>
			)}
			{thumbnail.placeholder && (
				<div
					aria-hidden
					className={cn('vv:absolute vv:inset-0', motionClassName)}
					style={{
						...placeholderBackground(
							thumbnail.placeholder,
							isContained ? 'contain' : 'cover',
							status === 'loaded'
						),
						// The entry zoom's, so it stays under the image.
						transform: undefined
					}}
				/>
			)}
			{status !== 'failed' && (
				<img
					ref={imageRef}
					src={thumbnail.src}
					srcSet={imageSrcSet(
						thumbnail.src,
						thumbnail.versions,
						thumbnail.width
					)}
					// The viewer fills its frame, which an embed's viewport is.
					sizes="100vw"
					alt={thumbnail.alt || messages.loadingThumbnailAlt}
					// Hidden until it has loaded: Safari draws the alt text of an
					// image still on its way. A class, not a style, so the host's
					// classes still style the image as they always have.
					className={cn(imageClassName, status === 'loading' && 'vv:invisible')}
					onLoad={onLoad}
					onError={onError}
				/>
			)}
			{thumbnail.scrim !== false && (
				<>
					<div className="vv:bg-background/35 vv:absolute vv:inset-0" />
					<div className="vv:from-background/60 vv:via-background/15 vv:absolute vv:inset-0 vv:bg-gradient-to-b vv:to-transparent" />
				</>
			)}
		</div>
	)
}

export default LoadingThumbnailBackdrop
