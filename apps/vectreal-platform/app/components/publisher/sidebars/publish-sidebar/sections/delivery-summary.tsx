import { formatFileSize } from '@shared/utils'
import { Sparkles, TriangleAlert } from 'lucide-react'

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
	'GPU-compressed textures are encoded when you publish, so their size is only known then. The rest of this figure is exact.'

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
	onOpenOptimization?: () => void
}

/**
 * What the scene costs a viewer, and the offer to reduce it.
 *
 * Sits at the top of the publish sidebar because it gates everything below:
 * optimization is only worth thinking about at the moment you decide to ship,
 * and that is exactly where the user is standing when they open this panel.
 *
 * The optimize call to action is loud only while there is headroom. Once a pass
 * has run it demotes itself to a confirmation with a quiet re-run link, so it
 * stops competing with the publish action it is supposed to lead into.
 *
 * Deliberately not gated on the scene being saved or the user being signed in.
 * Optimization is a local pass over the loaded model that needs neither, and
 * gating it made it unreachable exactly when it matters most: on a fresh upload
 * that is over the plan's size limit and therefore cannot be published until
 * it shrinks.
 */
export const DeliverySummary: FC<DeliverySummaryProps> = ({
	modelBytes,
	downloadExtras = NO_DOWNLOAD_EXTRAS,
	liveBytes = null,
	sizeReductionPercent,
	originalBytes = null,
	sizeExcludesTextureEncoding = false,
	onOpenOptimization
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

			{/*
			  Only offered while there is still headroom. Once a pass has run the
			  Optimization section below owns the controls, so repeating a call to
			  action here would just compete with the publish action this section
			  is meant to lead into.
			*/}
			{onOpenOptimization && !hasOptimized ? (
				<button
					type="button"
					onClick={onOpenOptimization}
					className="shell-focus shell-nested-interactive w-full rounded-xl p-3 text-left"
				>
					{/*
					  A slow scene changes the urgency of this control, not its identity.
					  It used to swap the whole surface to an amber tint, which read as a
					  different kind of element and also cost it its hover state, since
					  the tint and the surface class set the same property.
					*/}
					<span className="flex items-center gap-2">
						{estimate?.isSlow ? (
							<TriangleAlert className="text-warning h-4 w-4 shrink-0" />
						) : (
							<Sparkles className="text-orange h-4 w-4 shrink-0" />
						)}
						<span className="text-sm font-medium">Optimize scene</span>
					</span>
					<span className="text-muted-foreground mt-1 block text-xs leading-relaxed">
						{estimate?.isSlow
							? 'This scene is slow to load. Geometry and texture compression typically cuts 40 to 70%.'
							: 'Geometry and texture compression, typically cutting 40 to 70% before you publish.'}
					</span>
				</button>
			) : null}
		</div>
	)
}
