import { cn } from '@shared/utils'
import { ChevronRight } from 'lucide-react'
import { type ComponentProps, type KeyboardEvent, type ReactNode } from 'react'

import { useDrillDownTrigger } from './drill-down'
import { SwatchCheckbox } from './list-item'

/** A row's leading swatch made its checkbox, for a list rows can be selected in. */
interface RowSelection {
	checked: boolean
	/** `shiftKey` asks for the range from the last swatch clicked without it. */
	onToggle: (event: { shiftKey: boolean }) => void
	disabled?: boolean
}

interface ListRowProps extends Omit<
	ComponentProps<'div'>,
	'children' | 'onSelect'
> {
	/** The view the row opens. */
	to: string
	/** Tells this row apart from others that open the same view. */
	focusKey?: string
	/** Runs before the view opens, to select what it will edit. */
	onSelect?: () => void
	label: string
	/** A second line under the label. */
	description?: ReactNode
	/** The row's state in a word or two. It follows the label in the row's name. */
	summary?: ReactNode
	/** An icon, swatch or thumbnail. With `selection` it is the checkbox. */
	leading?: ReactNode
	selection?: RowSelection
	/** Switches or icon actions: beside the row's button, never inside it. */
	trailing?: ReactNode
	/** A `ReorderHandle`, first in the row. */
	reorderHandle?: ReactNode
	/** The row whose view is open, filled as a chosen option is. */
	current?: boolean
	disabled?: boolean
	/** Hidden from viewers: shown, but quieter. */
	dimmed?: boolean
}

/**
 * One row of a publisher list. The row itself is the filled surface, so the
 * swatch, the switches and the handle all sit inside it; the button that
 * opens the row's view fills what they leave, and carries the drill-down's
 * trigger key so Back focuses it again.
 */
export function ListRow({
	to,
	focusKey,
	onSelect,
	label,
	description,
	summary,
	leading,
	selection,
	trailing,
	reorderHandle,
	current = false,
	disabled = false,
	dimmed = false,
	className,
	...props
}: ListRowProps) {
	const trigger = useDrillDownTrigger({ to, focusKey, onSelect })
	const hasLeading = leading !== undefined || reorderHandle !== undefined

	return (
		<div
			data-list-row
			data-current={current || undefined}
			className={cn(
				'group/row ds-field-interactive flex items-center gap-2 rounded-xl',
				'data-[current]:bg-foreground data-[current]:text-background',
				hasLeading && 'pl-2',
				trailing !== undefined && 'pr-1',
				disabled && 'opacity-50',
				className
			)}
			{...props}
		>
			{reorderHandle}
			{leading !== undefined &&
				(selection ? (
					<SwatchCheckbox label={label} selection={selection}>
						{leading}
					</SwatchCheckbox>
				) : (
					<span aria-hidden className="flex shrink-0 [&_svg]:size-4">
						{leading}
					</span>
				))}
			<button
				type="button"
				{...trigger}
				// The button the list's arrow keys move to.
				data-list-row-open
				aria-current={current || undefined}
				disabled={disabled}
				className={cn(
					'shell-focus flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2.5 pr-3 text-left text-sm font-medium pointer-coarse:min-h-11',
					!hasLeading && 'pl-3',
					'disabled:pointer-events-none'
				)}
			>
				<span className={cn('min-w-0 flex-1', dimmed && 'opacity-60')}>
					<span className="block truncate">{label}</span>
					{description !== undefined && (
						<span className="text-label-xs text-muted-foreground group-data-[current]/row:text-background/70 block truncate font-normal">
							{description}
						</span>
					)}
				</span>
				{summary !== undefined && (
					<span className="text-muted-foreground group-data-[current]/row:text-background/70 max-w-[45%] truncate text-xs font-normal">
						{/*
						  Inline text joins without a space in the accessible name. The
						  space sits at the line's start, so it takes no room on screen.
						*/}
						<span className="sr-only">,</span> {summary}
					</span>
				)}
				<ChevronRight
					aria-hidden
					className="text-muted-foreground group-data-[current]/row:text-background/70 size-4 shrink-0"
				/>
			</button>
			{trailing}
		</div>
	)
}

interface ListRowsProps extends Omit<ComponentProps<'div'>, 'onKeyDown'> {
	/** Whether any row is selected: every swatch then shows its ring. */
	selecting?: boolean
	/** Clears the selection; Escape calls it while anything is selected. */
	onClearSelection?: () => void
}

/**
 * The list the rows sit in. Up and Down move between the rows' buttons, from
 * anywhere in a row, unless a control there took the key first (a reorder
 * handle moves its row with the same arrows). Escape clears a selection, and
 * only then: with nothing selected it goes on to whatever it did before.
 */
export function ListRows({
	selecting = false,
	onClearSelection,
	className,
	...props
}: ListRowsProps) {
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.defaultPrevented) return
		if (event.key === 'Escape') {
			if (!selecting || !onClearSelection) return
			// Consumed, so the drill-down and the sidebar do not also act on it.
			event.preventDefault()
			event.stopPropagation()
			onClearSelection()
			return
		}
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
		const { target } = event
		if (step === undefined || !(target instanceof Node)) return
		const rows = [
			...event.currentTarget.querySelectorAll<HTMLElement>('[data-list-row]')
		]
		const at = rows.findIndex((row) => row.contains(target))
		if (at < 0) return
		// A disabled row cannot take focus, so the arrows pass over it.
		const next = (step > 0 ? rows.slice(at + 1) : rows.slice(0, at).reverse())
			.map((row) =>
				row.querySelector<HTMLElement>('[data-list-row-open]:not(:disabled)')
			)
			.find((button) => button !== null)
		if (next) {
			event.preventDefault()
			next.focus()
		}
	}

	return (
		<div
			data-selecting={selecting || undefined}
			className={cn('group/list space-y-1', className)}
			onKeyDown={onKeyDown}
			{...props}
		/>
	)
}

export { useListSelection as useRowSelection } from './list-item'
