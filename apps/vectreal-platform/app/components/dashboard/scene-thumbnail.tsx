import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { cn } from '@shared/utils'
import { Box } from 'lucide-react'

import { thumbnailSizeVersions } from '../../lib/domain/scene/scene-thumbnail-sizes'
import { thumbnailAssetIdFromUrl } from '../../lib/domain/scene/scene-thumbnail-url'

interface SceneThumbnailProps {
	/** `scenes.thumbnailUrl` - an internal API path, and often null. */
	src?: null | string
	/** The blurred placeholder the thumbnail was saved with, when known. */
	placeholder?: null | string
	className?: string
}

/**
 * How wide a thumbnail is drawn: a card is never wider than about 420px, and
 * a column of them fills a phone. The browser picks the 640 or 1280 size from
 * this, never the full 2560 poster.
 */
const THUMBNAIL_SIZES = '(max-width: 640px) 100vw, 420px'

/**
 * A scene's thumbnail, or a stand-in for it.
 *
 * A missing thumbnail is the normal case, not the exception: `thumbnailUrl` is
 * only written when a scene has been saved through the publisher after a
 * viewport capture, so every scene predating that has none. A load failure is
 * treated identically - by the time the image 404s the reason no longer matters
 * to the person looking at it.
 */
export function SceneThumbnail({
	src,
	placeholder,
	className
}: SceneThumbnailProps) {
	/*
	  A neutral well, not a per-scene colour.

	  This first cycled six hues keyed off the scene name. That colour
	  encoded nothing - the name sits right next to it - so it was decoration
	  in six directions, and it put magenta and green into a product whose
	  palette is one accent over neutrals. The surface ladder already says
	  "nothing here yet"; it does not need help.
	*/
	return (
		<ProgressiveImage
			src={src}
			// A stored thumbnail's sizes; a capture still in memory has none. A
			// scene saved without them answers each with its full image, once.
			versions={
				src && thumbnailAssetIdFromUrl(src)
					? thumbnailSizeVersions(src)
					: undefined
			}
			sizes={THUMBNAIL_SIZES}
			// The placeholder covers the wait; without it, a card of a scene
			// saved before placeholders shows its 640 size first.
			smallestFirst={!placeholder}
			placeholder={placeholder}
			alt=""
			loading="lazy"
			className={cn(
				'ds-tint-sunken aspect-video w-full shrink-0 rounded-xl',
				className
			)}
			fallback={
				<div
					className="flex h-full w-full items-center justify-center"
					aria-hidden="true"
				>
					<Box className="text-muted-foreground/50 size-7" />
				</div>
			}
		/>
	)
}
