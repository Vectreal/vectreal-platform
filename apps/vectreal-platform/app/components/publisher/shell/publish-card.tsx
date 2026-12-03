import { ProgressiveImage } from '@shared/components/ui/progressive-image'
import { Skeleton } from '@shared/components/ui/skeleton'
import { cn, formatFileSize } from '@shared/utils'
import { motion, useReducedMotion, type Transition } from 'framer-motion'
import { useAtomValue } from 'jotai/react'
import { ArrowUpRight, Image as ImageIcon } from 'lucide-react'

import {
	DELIVERY_REFERENCE_LABEL,
	estimateDeliveryTime
} from '../../../lib/domain/scene/scene-delivery-estimate'
import {
	sceneMetaAtom,
	showsVisitorChromeAtom
} from '../../../lib/stores/publisher-config-store'
import { lookThroughAtom } from '../../../lib/stores/scene-settings-store'
import { useOptimizationSummary } from '../optimization/use-optimization-summary'
import {
	leftOutSuffix,
	usePublishedFileState,
	type SizePartLeftOut
} from '../optimization/use-publish-size-projection'

import type { FC, ReactNode } from 'react'

/** Where the card sits: on the stage, or as the publish panel's header. */
export type PublishCardPlacement = 'stage' | 'sidebar'

/*
  One id per part, shared by both placements, so opening the panel moves the
  card into its header and closing it moves the card back, rather than one
  copy fading out while another fades in.
*/
const LAYOUT_ID = {
	card: 'publish-card',
	thumbnail: 'publish-card-thumbnail',
	publish: 'publish-card-publish',
	optimize: 'publish-card-optimize'
} as const

/*
  One 8px step for the card's padding and every gap inside it, and inner
  corners at the card's radius (`rounded-xl`, which `shell-panel`
  sets) less that padding, so the thumbnail and both triggers sit concentric
  with the card.
*/
const INNER_RADIUS = 'rounded-[calc(var(--radius-xl)-0.5rem)]'

/** One of the card's two doors: what it opens, and the scene's state there. */
const CardTrigger = ({
	title,
	status,
	onClick,
	disabled,
	layoutId,
	transition
}: {
	title: string
	status: ReactNode
	onClick: () => void
	disabled: boolean
	layoutId?: string
	transition: Transition
}) => (
	<motion.button
		layoutId={layoutId}
		transition={transition}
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

export interface PublishCardProps {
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
	/**
	 * On the stage it is the way into the panel. As the panel's header it is
	 * the same card with the panel already open, so Publish there is only the
	 * scene's state: the footer's Publish settings is the one way on.
	 */
	placement?: PublishCardPlacement
	/**
	 * Off on the phone, where the panel is a sheet over the stage: the card
	 * stays under the sheet, and there is nothing for it to move into.
	 */
	morphs?: boolean
}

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
 * Opening the panel moves the card into the panel's header, so the scene
 * shows one thumbnail and one Optimize trigger wherever the author is.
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
	disabled,
	placement = 'stage',
	morphs = true
}) => {
	const isHeader = placement === 'sidebar'
	const layoutId = (part: keyof typeof LAYOUT_ID) =>
		morphs ? LAYOUT_ID[part] : undefined
	// The panel's own slide, so the card arrives as the panel does.
	const transition: Transition = useReducedMotion()
		? { duration: 0 }
		: { duration: 0.3, ease: [0.4, 0, 0.2, 1] }
	const { thumbnailUrl } = useAtomValue(sceneMetaAtom)
	const publishedFile = usePublishedFileState()
	// Preview, the Publish view and looking through a camera are about seeing
	// the shot: in the Publish view the card would sit on the visitor controls.
	const showsVisitorChrome = useAtomValue(showsVisitorChromeAtom)
	const isLookingThrough = useAtomValue(lookThroughAtom) !== null
	const isAside = !isHeader && (showsVisitorChrome || isLookingThrough)
	const optimizationSummary = useOptimizationSummary()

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

	const publishStatus = (
		<>
			{isPublished && publishedFile !== 'changed' && (
				<span
					aria-hidden
					className="bg-foreground size-1.5 shrink-0 rounded-full"
				/>
			)}
			{statusLabel}
		</>
	)

	return (
		<motion.div
			layoutId={layoutId('card')}
			initial={isHeader ? false : { opacity: 0, y: 12 }}
			// Preview mode is about seeing the scene, so the card leaves rather than
			// dimming, and stays mounted for the way back.
			animate={isAside ? { opacity: 0, y: 12 } : { opacity: 1, y: 0 }}
			// Leaving for the panel's header: it fades as the header fades in.
			exit={{ opacity: 0 }}
			transition={transition}
			aria-hidden={isAside}
			className={cn(
				'pointer-events-auto flex w-full shrink-0 flex-col gap-2 overflow-hidden p-2',
				isHeader ? 'shell-nested rounded-xl' : 'shell-panel',
				isAside && 'pointer-events-none',
				disabled && 'pointer-events-none opacity-45 saturate-50'
			)}
		>
			<motion.div
				layoutId={layoutId('thumbnail')}
				transition={transition}
				className={cn(
					'bg-shell-surface-soft relative aspect-video w-full overflow-hidden',
					INNER_RADIUS
				)}
			>
				<ProgressiveImage
					src={thumbnailUrl}
					// The header's is the frame the scene opens on, which the button
					// below it sets.
					alt={isHeader ? 'Scene opening view' : ''}
					loading="lazy"
					className="h-full w-full"
					fallback={
						<div className="text-muted-foreground/40 flex h-full w-full items-center justify-center">
							<ImageIcon className="h-6 w-6" />
						</div>
					}
				/>
			</motion.div>

			{isHeader ? (
				<motion.p
					layoutId={layoutId('publish')}
					transition={transition}
					className="flex items-center gap-2 px-3 py-2 text-sm"
				>
					{publishStatus}
				</motion.p>
			) : (
				<CardTrigger
					title="Publish"
					onClick={onOpenPublishPanel}
					disabled={disabled}
					layoutId={layoutId('publish')}
					transition={transition}
					status={
						<span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
							{publishStatus}
						</span>
					}
				/>
			)}

			<CardTrigger
				title="Optimize"
				onClick={onOpenOptimization}
				disabled={disabled}
				layoutId={layoutId('optimize')}
				transition={transition}
				status={
					statusText ? (
						<span className="text-muted-foreground block truncate text-[11px]">
							{statusText}
						</span>
					) : isHeader ? (
						// In the panel the size and load time lead the section below,
						// so the trigger names what the scene is optimized with, and
						// still says when the scene is slow: the panel's one prompt to
						// optimize is this trigger.
						<span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
							{estimate?.isSlow && (
								<span
									className="size-1.5 shrink-0 rounded-full bg-amber-500"
									aria-hidden
								/>
							)}
							<span className="truncate">{optimizationSummary}</span>
							{estimate?.isSlow && (
								<span className="sr-only">, slow to load</span>
							)}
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
	)
}
