import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { cn } from '@shared/utils'
import { Box } from 'lucide-react'

interface SceneThumbnailProps {
	/** `scenes.thumbnailUrl` - an internal API path, and often null. */
	src?: null | string
	className?: string
}

/**
 * A scene's thumbnail, or a stand-in for it.
 *
 * A missing thumbnail is the normal case, not the exception: `thumbnailUrl` is
 * only written when a scene has been saved through the publisher after a
 * viewport capture, so every scene predating that has none. A load failure is
 * treated identically - by the time the image 404s the reason no longer matters
 * to the person looking at it.
 */
export function SceneThumbnail({ src, className }: SceneThumbnailProps) {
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
