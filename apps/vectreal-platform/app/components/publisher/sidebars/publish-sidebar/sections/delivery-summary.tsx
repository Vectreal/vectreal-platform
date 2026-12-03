import { formatFileSize } from '@shared/utils'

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

import type { FC } from 'react'

const TEXTURE_ENCODING_EXPLANATION =
	'Faster loading on phones encodes textures when you publish, so their size is only known then. The rest is exact.'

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
	/** The size leaves out GPU texture encoding, which only publishing measures. */
	sizeExcludesTextureEncoding?: boolean
}

/**
 * What the scene costs a viewer: the download size and its load time.
 *
 * Sits under the panel's header, the publish card, whose Optimize trigger is
 * the way to reduce it. This section used to carry an Optimize call to action
 * of its own, a third way into the same drawer beside the card's and the
 * Optimization row's, and the panel keeps one.
 */
export const DeliverySummary: FC<DeliverySummaryProps> = ({
	modelBytes,
	downloadExtras = NO_DOWNLOAD_EXTRAS,
	liveBytes = null,
	sizeReductionPercent,
	originalBytes = null,
	sizeExcludesTextureEncoding = false
}) => {
	const nextBytes = sceneDownloadBytes(modelBytes, downloadExtras)
	// The live file leads while there is one that differs: visitors get it
	// until the next publish, and it is measured, so its load time is exact.
	const sceneBytes = liveBytes ?? nextBytes
	const headlineExcludesTextures =
		liveBytes === null && sizeExcludesTextureEncoding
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
				{headlineExcludesTextures ? (
					<span className="text-muted-foreground text-label-xs flex items-center gap-1">
						+ GPU textures
						<InfoTooltip content={TEXTURE_ENCODING_EXPLANATION + includesMap} />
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
					{sizeExcludesTextureEncoding && ' + GPU textures'}
				</p>
			) : null}
		</div>
	)
}
