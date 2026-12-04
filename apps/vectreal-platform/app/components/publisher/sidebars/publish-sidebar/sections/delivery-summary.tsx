import { formatFileSize } from '@shared/utils'
import { ArrowUpRight, Sparkles } from 'lucide-react'

import {
	DELIVERY_ESTIMATE_EXPLANATION,
	DELIVERY_REFERENCE_LABEL,
	estimateDeliveryTime
} from '../../../../../lib/domain/scene/scene-delivery-estimate'
import {
	NO_DOWNLOAD_EXTRAS,
	sceneDownloadBytes,
	type DownloadExtras
} from '../../../../../lib/domain/scene/scene-environment-bytes'
import { InfoTooltip } from '../../../../info-tooltip'
import { useOptimizationSummary } from '../../../optimization/use-optimization-summary'
import {
	leftOutExplanation,
	leftOutSuffix,
	type SizePartLeftOut
} from '../../../optimization/use-publish-size-projection'
import { PanelRowButton } from '../../panel-row-button'

import type { FC } from 'react'

interface DeliverySummaryProps {
	/** The published model, or what publishing would ship. */
	modelBytes?: null | number
	/** What a visitor downloads besides the model. */
	downloadExtras?: DownloadExtras
	/**
	 * The live scene's download size while the next publish would ship
	 * something else, or might. It leads, and the model's figure follows as
	 * the next publish.
	 */
	liveBytes?: null | number
	sizeReductionPercent: null | number
	/** The original upload, which the model is compared against once optimized. */
	originalBytes?: null | number
	/** What the size leaves out, which only publishing or a bake measures. */
	sizeLeavesOut?: readonly SizePartLeftOut[]
	onOpenOptimization: () => void
}

/**
 * What the scene costs a viewer: the download size and its load time, and
 * the way to reduce it. Optimize is a row of this group rather than a card of
 * its own, since what it changes is the size above it; it is the panel's one
 * way into the optimization drawer, and the stage card's Optimize steps aside
 * while the panel is open.
 */
export const DeliverySummary: FC<DeliverySummaryProps> = ({
	modelBytes,
	downloadExtras = NO_DOWNLOAD_EXTRAS,
	liveBytes = null,
	sizeReductionPercent,
	originalBytes = null,
	sizeLeavesOut = [],
	onOpenOptimization
}) => {
	const optimizationSummary = useOptimizationSummary()
	const nextBytes = sceneDownloadBytes(modelBytes, downloadExtras)
	// The live file leads while there is one that differs: visitors get it
	// until the next publish, and it is measured, so its load time is exact.
	const sceneBytes = liveBytes ?? nextBytes
	const headlineLeavesOut = liveBytes === null && sizeLeavesOut.length > 0
	const environmentBytes = downloadExtras.environmentBytes
	const estimate = estimateDeliveryTime(sceneBytes)
	const hasOptimized = sizeReductionPercent !== null
	const includesMap =
		environmentBytes === null
			? ''
			: ` Includes the ${formatFileSize(environmentBytes)} environment map.`

	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between gap-2">
				<p className="text-muted-foreground text-eyebrow">Download size</p>
				{headlineLeavesOut ? (
					<span className="text-muted-foreground text-label-xs flex items-center gap-1">
						{leftOutSuffix(sizeLeavesOut).trim()}
						<InfoTooltip
							content={leftOutExplanation(sizeLeavesOut) + includesMap}
						/>
					</span>
				) : estimate ? (
					<span className="text-muted-foreground text-label-xs flex items-center gap-1">
						{estimate.label} on {DELIVERY_REFERENCE_LABEL}
						<InfoTooltip
							content={`${DELIVERY_ESTIMATE_EXPLANATION}.${includesMap}`}
						/>
					</span>
				) : null}
			</div>

			{/*
			  The saving reads as a continuation of the size rather than a badge
			  beside it, so the eye lands on what the scene weighs first and picks
			  up how far it came second.
			*/}
			<p className="flex items-baseline gap-1.5">
				<span className="text-2xl font-medium tracking-tight tabular-nums">
					{typeof sceneBytes === 'number' ? formatFileSize(sceneBytes) : '-'}
				</span>
				{hasOptimized && typeof originalBytes === 'number' ? (
					<span className="text-muted-foreground text-xs tabular-nums">
						/ from {formatFileSize(originalBytes)} original
					</span>
				) : null}
			</p>

			{liveBytes !== null && typeof nextBytes === 'number' ? (
				<p className="text-muted-foreground text-xs tabular-nums">
					Next publish: {formatFileSize(nextBytes)}
					{leftOutSuffix(sizeLeavesOut)}
				</p>
			) : null}

			<PanelRowButton
				onClick={onOpenOptimization}
				icon={<Sparkles aria-hidden />}
				label="Optimize"
				summary={
					<span className="flex items-center gap-1.5">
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
				}
				trailingIcon={<ArrowUpRight aria-hidden />}
			/>
		</div>
	)
}
