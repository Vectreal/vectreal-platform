import { Badge } from '@shared/components/ui/badge'
import { Button } from '@shared/components/ui/button'
import { EyeOff, SquarePen, Trash2 } from 'lucide-react'
import { memo } from 'react'

import { ListRow } from '../../list-row'
import {
	ReorderHandle,
	ReorderHandleSpacer,
	ReorderItem,
	type ReorderMoveDelta
} from '../reorder-list'
import { hotspotDisplayName } from './use-hotspot-edits'

import type { HotspotDefinition } from '@vctrl/core'
import type { DragControls } from 'framer-motion'

/**
 * The view a marker row opens, which is also the key its row is found by on
 * the way back. It is one id per marker so that selecting another marker from
 * the canvas is a path change, and Back returns to that marker's row.
 */
export const hotspotViewId = (id: string) => `hotspot:${id}`

/** Id of the hint every reorder handle points at; the panel renders it once. */
export const REORDER_HINT_ID = 'hotspot-reorder-hint'

interface HotspotRowProps {
	hotspot: HotspotDefinition
	/** The step a visitor is shown, or null when this marker is outside the sequence. */
	step: number | null
	/** Present only for a marker in the sequence, which is the only one that reorders. */
	dragControls?: DragControls
	onOpen: () => void
	onDelete: () => void
	onMove?: (delta: ReorderMoveDelta) => void
}

/**
 * One marker in the list. The row opens the marker's own view rather than
 * expanding in place: an expanded editor nested a surface inside the row and
 * spent the panel's width on it, and opening *is* selecting, so the canvas
 * still shows which marker is being edited.
 */
export const HotspotRow = memo(
	({
		hotspot,
		step,
		dragControls,
		onOpen,
		onDelete,
		onMove
	}: HotspotRowProps) => {
		const name = hotspotDisplayName(hotspot)
		const hiddenFromViewers = !hotspot.visible || hotspot.internalOnly

		return (
			<ListRow
				to={hotspotViewId(hotspot.id)}
				onSelect={onOpen}
				label={name}
				dimmed={hiddenFromViewers}
				reorderHandle={
					dragControls && onMove ? (
						<ReorderHandle
							name={name}
							hintId={REORDER_HINT_ID}
							dragControls={dragControls}
							onMove={onMove}
						/>
					) : (
						<ReorderHandleSpacer />
					)
				}
				leading={
					step === null ? (
						<span className="text-muted-foreground text-label-xs flex size-5 items-center justify-center">
							&mdash;
						</span>
					) : (
						<Badge
							variant="secondary"
							className="text-label-xs flex size-5 justify-center px-0 tabular-nums"
						>
							{step}
						</Badge>
					)
				}
				description={
					<>
						<span className="font-mono tabular-nums">
							{hotspot.worldPosition.map((axis) => axis.toFixed(2)).join(', ')}
						</span>
						{/*
						  Membership and step are two different facts. A marker the
						  author hid is still in the sequence, but
						  `resolveHotspotMarkers` ranks steps over the markers a
						  visitor can reach, so it carries no step - which is why
						  the badge shows a dash. Announcing that as "not in the
						  sequence" contradicted both the group it sits in and its
						  own switch.
						*/}
						<span className="sr-only">
							{hotspot.sequenceIndex === undefined
								? ', not in the sequence'
								: step === null
									? ', in the sequence, no step in the published scene'
									: `, step ${step}`}
							{hotspot.internalOnly
								? ', editor only'
								: hotspot.visible
									? ''
									: ', hidden from viewers'}
						</span>
					</>
				}
				trailing={
					<>
						{/*
						  Bare glyphs, not tooltip triggers: both states are already in
						  the row's own `sr-only` text, so the icon is the visual cue
						  and nothing is missing.
						*/}
						{!hotspot.visible && (
							<EyeOff
								aria-hidden
								className="text-muted-foreground size-3.5 shrink-0"
							/>
						)}
						{hotspot.internalOnly && (
							<SquarePen
								aria-hidden
								className="text-muted-foreground size-3.5 shrink-0"
							/>
						)}
						<Button
							variant="ghost"
							size="icon"
							aria-label={`Delete ${name}`}
							onClick={onDelete}
							className="shell-focus text-muted-foreground hover:text-destructive size-7 shrink-0"
						>
							<Trash2 aria-hidden className="size-3.5" />
						</Button>
					</>
				}
			/>
		)
	}
)

HotspotRow.displayName = 'HotspotRow'

/** A marker in the sequence, wrapped so it can be dragged. */
export const SequencedRow = ({
	reduceMotion,
	onDragStart,
	onDragEnd,
	...rowProps
}: Omit<HotspotRowProps, 'dragControls'> & {
	reduceMotion: boolean
	onDragStart: () => void
	onDragEnd: () => void
}) => (
	<ReorderItem
		value={rowProps.hotspot.id}
		reduceMotion={reduceMotion}
		onDragStart={onDragStart}
		onDragEnd={onDragEnd}
	>
		{(dragControls) => <HotspotRow {...rowProps} dragControls={dragControls} />}
	</ReorderItem>
)
