import { formatFileSize } from '@shared/utils'

import {
	DELIVERY_ESTIMATE_EXPLANATION,
	DELIVERY_REFERENCE_LABEL,
	estimateDeliveryTime
} from '../../../../lib/domain/scene/scene-delivery-estimate'
import { InfoTooltip } from '../../../info-tooltip'
import {
	leftOutExplanation,
	leftOutSuffix
} from '../use-publish-size-projection'

import type { DeliveryFigures } from '../use-delivery-figures'
import type { FC } from 'react'

/**
 * What the scene costs a visitor: the download size, its load time, and what
 * the next publish would make of it. At the top of the optimization drawer,
 * above the choices that change it.
 */
export const DeliverySummary: FC<{ figures: DeliveryFigures }> = ({
	figures: {
		visitorBytes,
		nextBytes,
		visitorLeavesOut,
		nextLeavesOut,
		downloadExtras: { environmentBytes }
	}
}) => {
	const estimate = estimateDeliveryTime(visitorBytes)
	const includesMap =
		environmentBytes === null
			? ''
			: ` Includes the ${formatFileSize(environmentBytes)} environment map.`

	return (
		<div className="space-y-1">
			<div className="flex items-center justify-between gap-2">
				<p className="text-muted-foreground text-eyebrow">Download size</p>
				{visitorLeavesOut.length > 0 ? (
					<span className="text-muted-foreground text-label-xs flex items-center gap-1">
						{leftOutSuffix(visitorLeavesOut).trim()}
						<InfoTooltip
							content={leftOutExplanation(visitorLeavesOut) + includesMap}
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
			<p className="text-2xl font-medium tracking-tight tabular-nums">
				{visitorBytes === null ? '-' : formatFileSize(visitorBytes)}
			</p>
			{nextBytes !== null && (
				<p className="text-muted-foreground text-xs tabular-nums">
					Next publish: {formatFileSize(nextBytes)}
					{leftOutSuffix(nextLeavesOut)}
				</p>
			)}
		</div>
	)
}
