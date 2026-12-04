import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { Skeleton } from '@shared/components/ui/skeleton'
import { cn, formatFileSize } from '@shared/utils'
import { motion } from 'framer-motion'
import { useAtomValue } from 'jotai/react'
import { ArrowUpRight, Image as ImageIcon } from 'lucide-react'

import {
	DELIVERY_REFERENCE_LABEL,
	estimateDeliveryTime
} from '../../../lib/domain/scene/scene-delivery-estimate'
import { duration } from '../../../lib/motion/motion-tokens'
import { sceneMetaAtom } from '../../../lib/stores/publisher-config-store'
import {
	leftOutSuffix,
	usePublishedFileState,
	type SizePartLeftOut
} from '../optimization/use-publish-size-projection'
import { useSidebarMorphTransition } from '../sidebars/dynamic-sidebar'

import type { FC, ReactNode } from 'react'

/*
  One 8px step for the card's padding and every gap inside it, and inner
  corners at the card's radius (`rounded-xl`, which `shell-panel`
  sets) less that padding, so the thumbnail and both triggers sit concentric
  with the card.
*/
const INNER_RADIUS = 'rounded-[calc(var(--radius-xl)-0.5rem)]'

/**
 * The two pieces that travel as the card grows into the publish panel: the
 * thumbnail to the panel's top, the Publish trigger into its footer.
 */
export const PUBLISH_MORPH_IDS = {
	thumbnail: 'publish-thumbnail',
	footer: 'publish-footer'
} as const

/** One of the card's two doors: what it opens, and the scene's state there. */
const CardTrigger = ({
	title,
	status,
	onClick,
	disabled,
	layoutId,
	isMorphReturn = false
}: {
	title: string
	status: ReactNode
	onClick: () => void
	disabled: boolean
	/** The box it grows from into the publish panel's footer. */
	layoutId?: string
	/** Where focus returns as the panel closes back into the card. */
	isMorphReturn?: boolean
}) => {
	const transition = useSidebarMorphTransition()
	return (
		<motion.button
			layoutId={layoutId}
			transition={transition}
			data-morph-return={isMorphReturn || undefined}
			type="button"
			onClick={onClick}
			disabled={disabled}
			className={cn(
				'shell-focus ds-field-interactive flex w-full items-center gap-2 px-3 py-2 text-left',
				INNER_RADIUS
			)}
		>
			<span className="min-w-0 flex-1">
				<span className="block text-sm font-medium">{title}</span>
				{status}
			</span>
			<ArrowUpRight
				aria-hidden
				className="text-muted-foreground size-3.5 shrink-0"
			/>
		</motion.button>
	)
}

/**
 * The scene's thumbnail. The card's, and the publish panel's top once the
 * card grows into it: one `layoutId`, so the picture travels between them.
 */
export const SceneThumbnail = ({
	layoutId,
	className
}: {
	layoutId?: string
	className?: string
}) => {
	const { thumbnailUrl } = useAtomValue(sceneMetaAtom)
	const transition = useSidebarMorphTransition()
	return (
		<motion.div
			layoutId={layoutId}
			transition={transition}
			className={cn(
				'bg-shell-surface-soft relative aspect-video w-full shrink-0 overflow-hidden',
				INNER_RADIUS,
				className
			)}
		>
			<ProgressiveImage
				src={thumbnailUrl}
				alt=""
				loading="lazy"
				className="h-full w-full"
				fallback={
					<div className="text-muted-foreground/40 flex h-full w-full items-center justify-center">
						<ImageIcon className="h-6 w-6" />
					</div>
				}
			/>
		</motion.div>
	)
}

interface PublishCardProps {
	/** What publishing now would ship, or the live file while it is current. */
	sceneBytes?: null | number
	/**
	 * The live scene's download size while the next publish would ship
	 * something else, or might; it leads, and `sceneBytes` follows as the next
	 * publish.
	 */
	liveBytes?: null | number
	isSceneSizeLoading?: boolean
	/**
	 * What the size leaves out, which only publishing or a bake measures, so
	 * no honest load time can be read from it.
	 */
	sizeLeavesOut?: readonly SizePartLeftOut[]
	/** Transient loader/optimizer status; replaces the metric line while set. */
	statusText?: null | string
	isPublished: boolean
	onOpenPublishPanel: () => void
	onOpenOptimization: () => void
	disabled: boolean
}

/**
 * The thumbnail at the top of the open publish panel, where the card's own
 * travels to. On a short stage it keeps the card's width, so the panel's body
 * still has room to scroll and its footer stays in view.
 */
export const PublishPanelThumbnail = () => (
	<div className="shrink-0 px-4 pt-4">
		<SceneThumbnail
			layoutId={PUBLISH_MORPH_IDS.thumbnail}
			className="mx-auto [@media(max-height:47.5rem)]:w-56"
		/>
	</div>
)

/**
 * The publisher's outbound affordance, at the foot of the canvas stage's
 * bottom-right column, under the save progress.
 *
 * Two triggers on one card, grouped because they are two halves of shipping:
 * **Publish** opens the publish panel and says what state the scene is in,
 * **Optimize** opens the optimization drawer and says what the scene costs a
 * viewer to load. They used to be one card-sized overlay button with a second
 * button nested on top of it and a status badge over the thumbnail, so the
 * card's target and its parts were hard to tell apart; now each is a button of
 * its own and the thumbnail is just the picture.
 *
 * The card's box is the publish panel's (`DynamicSidebar`'s `morph`), which
 * grows into the panel; these are its contents while it is a card.
 */
export const PublishCard: FC<PublishCardProps> = ({
	sceneBytes,
	liveBytes = null,
	isSceneSizeLoading = false,
	sizeLeavesOut = [],
	statusText = null,
	isPublished,
	onOpenPublishPanel,
	onOpenOptimization,
	disabled
}) => {
	const publishedFile = usePublishedFileState()
	const morphTransition = useSidebarMorphTransition()

	// The live file leads while there is one that differs: visitors get it
	// until the next publish, and it is measured, so its load time is exact.
	const headlineBytes = liveBytes ?? sceneBytes
	const nextPublishBytes = liveBytes === null ? null : sceneBytes
	const estimate = estimateDeliveryTime(headlineBytes)
	const headlineLeavesOut = liveBytes === null && sizeLeavesOut.length > 0
	// Only a change the server or this tab can name is called one; a publish
	// it cannot match stays "Published".
	const statusLabel = isPublished
		? publishedFile === 'changed'
			? 'Unpublished changes'
			: 'Published'
		: 'Draft'

	return (
		<>
			<SceneThumbnail layoutId={PUBLISH_MORPH_IDS.thumbnail} />

			<CardTrigger
				title="Publish"
				layoutId={PUBLISH_MORPH_IDS.footer}
				isMorphReturn
				onClick={onOpenPublishPanel}
				disabled={disabled}
				status={
					<span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
						{isPublished && publishedFile !== 'changed' && (
							<span
								aria-hidden
								className="bg-foreground size-1.5 shrink-0 rounded-full"
							/>
						)}
						{statusLabel}
					</span>
				}
			/>

			{/*
			  Fades in once the box is a card again: it has nowhere to travel from
			  in the panel. `layout` keeps it from stretching with the box.
			*/}
			<motion.div
				layout
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={{
					duration: duration.base,
					delay: duration.base,
					layout: morphTransition
				}}
			>
				<CardTrigger
					title="Optimize"
					onClick={onOpenOptimization}
					disabled={disabled}
					status={
						statusText ? (
							<span className="text-muted-foreground block truncate text-[11px]">
								{statusText}
							</span>
						) : isSceneSizeLoading && liveBytes === null ? (
							<Skeleton className="mt-1 h-3 w-28 rounded-sm" />
						) : estimate && typeof headlineBytes === 'number' ? (
							<>
								<span className="text-muted-foreground flex items-center gap-1.5 text-[11px] tabular-nums">
									{estimate.isSlow && (
										<span
											className="size-1.5 shrink-0 rounded-full bg-amber-500"
											aria-hidden
										/>
									)}
									<span className="truncate">
										{headlineLeavesOut ? (
											<>
												{formatFileSize(headlineBytes)}
												{leftOutSuffix(sizeLeavesOut)}
											</>
										) : (
											<>
												{formatFileSize(headlineBytes)} · {estimate.label} on{' '}
												{DELIVERY_REFERENCE_LABEL}
											</>
										)}
									</span>
									{estimate.isSlow && (
										<span className="sr-only">, slow to load</span>
									)}
								</span>
								{liveBytes !== null &&
									(isSceneSizeLoading ? (
										<Skeleton className="mt-1 h-3 w-24 rounded-sm" />
									) : typeof nextPublishBytes === 'number' ? (
										<span className="text-muted-foreground block truncate text-[11px] tabular-nums">
											Next publish: {formatFileSize(nextPublishBytes)}
											{leftOutSuffix(sizeLeavesOut)}
										</span>
									) : null)}
							</>
						) : (
							<span className="text-muted-foreground block text-[11px]">
								Size not measured yet
							</span>
						)
					}
				/>
			</motion.div>
		</>
	)
}
