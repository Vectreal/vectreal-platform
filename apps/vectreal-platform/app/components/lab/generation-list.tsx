import { Button } from '@shared/components/ui/button'
import { cn } from '@shared/utils'
import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { useImgTo3dBatchStates } from '../../hooks/use-img-to-3d-generation'
import {
	IMG_TO_3D_EXPIRED_COPY,
	describeImgTo3dVariant,
	imgTo3dOpenHref,
	imgTo3dVariantFileName,
	isTerminalImgTo3dStatus,
	type ImgTo3dListedBatch,
	type ImgTo3dListedVariant,
	type ImgTo3dVariantState
} from '../../lib/domain/img-to-3d/img-to-3d-contract'
import { DetailPanelSection } from '../layout-components'

// A fixed zone, so the server's render and the browser's hydration agree.
const shortDate = new Intl.DateTimeFormat('en-US', {
	dateStyle: 'medium',
	timeZone: 'UTC'
})

function formatElapsed(ms: number): string {
	const seconds = Math.max(0, Math.floor(ms / 1000))
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function describe(
	batch: ImgTo3dListedBatch,
	state: ImgTo3dVariantState,
	now: number | null
): string {
	if (batch.expired) return IMG_TO_3D_EXPIRED_COPY
	// A cold GPU takes minutes to boot, and this is where that time shows.
	if (state.status === 'queued' && now !== null) {
		return `Queued, ${formatElapsed(now - Date.parse(batch.createdAt))}`
	}
	return describeImgTo3dVariant(state)
}

/**
 * A clock that ticks only while something is waiting, for the elapsed times.
 * Null until the page has mounted, so the server's render and hydration agree.
 */
function useNowWhile(active: boolean): number | null {
	const [now, setNow] = useState<number | null>(null)
	useEffect(() => {
		if (!active) return
		setNow(Date.now())
		const timer = setInterval(() => setNow(Date.now()), 1_000)
		return () => clearInterval(timer)
	}, [active])
	return now
}

function BatchSection({
	batch,
	stateOf,
	now
}: {
	batch: ImgTo3dListedBatch
	stateOf: (variant: ImgTo3dListedVariant) => ImgTo3dVariantState
	now: number | null
}) {
	const title = batch.sourceName ?? 'Untitled photo'
	const created = shortDate.format(new Date(batch.createdAt))
	const kept = batch.expired
		? 'past its 7 days'
		: `kept until ${shortDate.format(new Date(batch.keptUntil))}`

	return (
		<DetailPanelSection
			surface="raised"
			headingLevel="h2"
			title={title}
			description={`${batch.createdByName ?? 'A former member'} · ${created} · ${kept}`}
		>
			<ul className="space-y-2">
				{batch.variants.map((variant) => {
					const state = stateOf(variant)
					const fileName = imgTo3dVariantFileName(
						batch.sourceName,
						variant.seed
					)
					return (
						<li
							key={variant.jobId}
							className="flex items-center justify-between gap-4"
						>
							<div className="min-w-0">
								<p className="text-sm font-medium">Seed {variant.seed}</p>
								<p
									className={cn(
										'text-sm',
										!batch.expired && state.status === 'failed'
											? 'text-destructive'
											: 'text-muted-foreground'
									)}
									aria-live="polite"
								>
									{describe(batch, state, now)}
								</p>
							</div>
							{!batch.expired && state.status === 'succeeded' && (
								<div className="flex shrink-0 gap-2">
									<Button asChild variant="ghost" size="sm">
										<a
											href={`/api/img-to-3d/generations/${encodeURIComponent(variant.jobId)}/artifact`}
											download={fileName}
											aria-label={`Download ${fileName}`}
										>
											<Download />
											Download GLB
										</a>
									</Button>
									<Button asChild variant="outline" size="sm">
										<Link
											to={imgTo3dOpenHref(variant.jobId)}
											aria-label={`Open ${fileName} in the Publisher`}
										>
											Open in Publisher
										</Link>
									</Button>
								</div>
							)}
						</li>
					)
				})}
			</ul>
		</DetailPanelSection>
	)
}

/**
 * Every image-to-3D batch in the organization, polled until each variant has
 * an end, so a generation can be found again after the tab that started it is
 * gone. A ready variant downloads, or opens in the Publisher by its URL.
 */
export function GenerationList({
	batches
}: {
	batches: readonly ImgTo3dListedBatch[]
}) {
	const stateOf = useImgTo3dBatchStates(batches)
	const now = useNowWhile(
		batches.some(
			(batch) =>
				!batch.expired &&
				batch.variants.some((variant) => {
					const { status } = stateOf(variant)
					return status !== null && !isTerminalImgTo3dStatus(status)
				})
		)
	)

	return (
		<div className="space-y-4">
			{batches.map((batch) => (
				<BatchSection
					key={batch.batchId}
					batch={batch}
					stateOf={stateOf}
					now={now}
				/>
			))}
		</div>
	)
}
