import { Button } from '@shared/components/ui/button'
import { EyeOff, SquarePen, Trash2 } from 'lucide-react'

import { ListItem } from '../../list-item'
import { hotspotDisplayName } from './use-hotspot-edits'

import type { HotspotDefinition } from '@vctrl/core'

/**
 * The view a marker row opens, which is also the key its row is found by on
 * the way back. It is one id per marker so that selecting another marker from
 * the canvas is a path change, and Back returns to that marker's row.
 */
export const hotspotViewId = (id: string) => `hotspot:${id}`

interface HotspotItemProps {
	hotspot: HotspotDefinition
	/** The step a visitor is shown, or null when they are shown none. */
	step: number | null
	onOpen: () => void
	onDelete: () => void
}

/**
 * One marker in the list. It opens the marker's own view rather than
 * expanding in place: an expanded editor nested a surface inside the item and
 * spent the panel's width on it, and opening *is* selecting, so the canvas
 * still shows which marker is being edited.
 *
 * A function, not a component: `List` reads each item's id and label.
 */
export function hotspotItem({
	hotspot,
	step,
	onOpen,
	onDelete
}: HotspotItemProps) {
	const name = hotspotDisplayName(hotspot)
	return (
		<ListItem
			key={hotspot.id}
			id={hotspot.id}
			open={{ to: hotspotViewId(hotspot.id), onSelect: onOpen }}
			label={name}
			// A dash for a marker a visitor is shown no step for.
			sequence={step}
			dimmed={
				hotspot.internalOnly
					? 'editor only'
					: hotspot.visible
						? undefined
						: 'hidden from viewers'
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
					  visitor can reach, so it carries no step - which is why it
					  shows a dash. Announcing that as "not in the sequence"
					  contradicted both the group it sits in and its own switch.
					*/}
					{step === null && (
						<span className="sr-only">
							{hotspot.sequenceIndex === undefined
								? ', not in the sequence'
								: ', in the sequence, no step in the published scene'}
						</span>
					)}
					{/*
					  Bare glyphs repeating what the dimmed item and its name
					  already say.
					*/}
					{!hotspot.visible && (
						<EyeOff aria-hidden className="ml-1.5 inline size-3 align-[-2px]" />
					)}
					{hotspot.internalOnly && (
						<SquarePen
							aria-hidden
							className="ml-1.5 inline size-3 align-[-2px]"
						/>
					)}
				</>
			}
			action={
				<Button
					variant="ghost"
					size="icon"
					aria-label={`Delete ${name}`}
					onClick={onDelete}
					className="shell-focus text-muted-foreground hover:text-destructive group-data-[current]/item:text-background/70 size-7 shrink-0 pointer-coarse:size-11"
				>
					<Trash2 aria-hidden className="size-3.5" />
				</Button>
			}
		/>
	)
}
