import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import { Toggle } from '@shared/components/ui/toggle'
import { cn } from '@shared/utils'
import { Reorder, useReducedMotion, type DragControls } from 'framer-motion'
import { Check, ChevronRight, GripVertical } from 'lucide-react'
import {
	Children,
	createContext,
	isValidElement,
	useCallback,
	useContext,
	useId,
	useMemo,
	useRef,
	useState,
	type ComponentProps,
	type KeyboardEvent,
	type ReactElement,
	type ReactNode
} from 'react'

import {
	ReorderItem,
	useReorderDraft,
	type ReorderMoveDelta,
	type ReorderOutcome
} from './compose-sidebar/reorder-list'
import { useDrillDownTrigger } from './drill-down'

/*
  The Publisher's one list item and the list it sits in, approved by Moritz on
  20 Dec 2026 (`references/controls.md`): every capability is switched on per
  item, not a variant per list; everything an item holds sits on its plate;
  a press anywhere on the plate opens the item; its state is the plate's fill.
*/

/** An item's leading swatch made its checkbox. */
interface ItemSelection {
	selected: boolean
	/** `shiftKey` asks for the range from the last item toggled without it. */
	onToggle: (event: { shiftKey: boolean }) => void
	disabled?: boolean
}

interface ItemToggle {
	checked: boolean
	onCheckedChange: (checked: boolean) => void
	/** The switch's name, after its item: "Key light on". */
	label: string
}

interface ListItemProps extends Omit<
	ComponentProps<'div'>,
	'children' | 'onSelect' | 'id'
> {
	/** Tells this item apart in a list that reorders. */
	id?: string
	/** The view the item opens: its main action, anywhere on the plate. */
	open: {
		to: string
		/** Tells this item apart from others that open the same view. */
		focusKey?: string
		/** Runs before the view opens, to select what it will edit. */
		onSelect?: () => void
	}
	label: string
	/** A second line under the label. */
	description?: ReactNode
	/** The item's state in a word or two, after the label in its name. */
	summary?: ReactNode
	/** An icon, swatch or thumbnail. With `selection` it is the checkbox. */
	leading?: ReactNode
	selection?: ItemSelection
	/**
	 * Its step in a sequence, shown before the label; null for a member with
	 * no step, shown as a dash (its description says why).
	 */
	sequence?: number | null
	toggle?: ItemToggle
	/** One icon button, named after its item ("Delete Marker 1"). */
	action?: ReactNode
	/** The item whose view is open: the plate fills, as an on control does. */
	current?: boolean
	disabled?: boolean
	/** Why the item is quieter ("hidden", "off"): it is dimmed and its name says so. */
	dimmed?: string
}

interface ItemReorder {
	dragControls: DragControls
	onMove: (delta: ReorderMoveDelta) => void
	position: number
	total: number
	hintId: string
	dragging: boolean
}

const ItemReorderContext = createContext<ItemReorder | null>(null)

/** A list beside one that reorders keeps a handle's room, so labels line up. */
const HandleSpaceContext = createContext(false)

/**
 * The leading swatch as the item's checkbox, as on a photo thumbnail: at rest
 * a plain swatch. A ring shows where it can be ticked (on hover or focus,
 * once anything in the list is ticked, and always under a finger), and a tick
 * repeats the selected state the plate's fill carries.
 */
export function SwatchCheckbox({
	label,
	selection,
	dimmed = false,
	children
}: {
	label: string
	selection: Omit<ItemSelection, 'selected'> & { checked: boolean }
	dimmed?: boolean
	children: ReactNode
}) {
	const { checked, onToggle, disabled } = selection
	return (
		<button
			type="button"
			role="checkbox"
			aria-checked={checked}
			aria-label={`Select ${label}`}
			data-state={checked ? 'checked' : 'unchecked'}
			disabled={disabled}
			// Radix's `onCheckedChange` has no event, and a range needs `shiftKey`.
			onClick={(event) => onToggle({ shiftKey: event.shiftKey })}
			// A checkbox toggles on Space alone; a button would on Enter too.
			onKeyDown={(event) => {
				if (event.key === 'Enter') event.preventDefault()
			}}
			className={cn(
				// Its 44px under a finger is its own size, not a `tap-target` layer,
				// which would reach over the item's main button.
				'group/swatch shell-focus relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full pointer-coarse:size-11',
				// One that can't be ticked is no target of its own: a press there
				// opens the item, as anywhere else on the plate.
				'disabled:pointer-events-none'
			)}
		>
			<span className="relative flex size-6 items-center justify-center rounded-full">
				<span className={cn('flex', dimmed && 'opacity-60')}>{children}</span>
				{/* A swatch that cannot be ticked shows no ring: nothing to tick. */}
				{!disabled && (
					<span
						aria-hidden
						data-swatch-ring
						className={cn(
							'ring-foreground/70 absolute inset-0 rounded-full ring-2 transition-opacity duration-150 motion-reduce:transition-none',
							'opacity-0 group-hover/swatch:opacity-100 group-focus-visible/swatch:opacity-100',
							'group-data-[selecting]/list:opacity-100 pointer-coarse:opacity-100',
							'group-data-[state=checked]/swatch:ring-foreground group-data-[state=checked]/swatch:opacity-100',
							'group-data-[current]/item:ring-background/70 group-data-[current]/item:group-data-[state=checked]/swatch:ring-background'
						)}
					/>
				)}
				{checked && (
					<span
						aria-hidden
						className="bg-foreground text-background group-data-[current]/item:bg-background group-data-[current]/item:text-foreground absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full"
					>
						<Check className="size-2.5" strokeWidth={3} />
					</span>
				)}
			</span>
		</button>
	)
}

const MOVE_BY_KEY: Record<string, ReorderMoveDelta> = {
	ArrowUp: -1,
	ArrowDown: 1,
	Home: 'first',
	End: 'last'
}

/**
 * The handle an item moves by. A drag starts here, the arrows, Home and End
 * move the item while it has focus, and Space or Enter opens the same moves
 * as a menu, for anyone who can't drag.
 */
function ItemHandle({
	label,
	reorder,
	disabled
}: {
	label: string
	reorder: ItemReorder
	disabled: boolean
}) {
	const { dragControls, onMove, position, total, hintId } = reorder
	const moves: [string, ReorderMoveDelta, boolean][] = [
		['Move to top', 'first', position > 1],
		['Move up', -1, position > 1],
		['Move down', 1, position < total],
		['Move to bottom', 'last', position < total]
	]
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={`Reorder ${label}`}
					disabled={disabled}
					aria-keyshortcuts="ArrowUp ArrowDown Home End"
					aria-describedby={hintId}
					// The drag, not the menu: Radix opens on pointer down unless the
					// press is already taken.
					onPointerDown={(event) => {
						event.preventDefault()
						dragControls.start(event)
					}}
					onKeyDown={(event) => {
						const move = MOVE_BY_KEY[event.key]
						if (move === undefined) return
						event.preventDefault()
						onMove(move)
					}}
					className="shell-focus text-muted-foreground hover:text-foreground group-data-[current]/item:text-background/70 relative z-10 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md active:cursor-grabbing pointer-coarse:size-11"
				>
					<GripVertical aria-hidden className="size-3.5" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				{moves.map(([text, delta, enabled]) => (
					<DropdownMenuItem
						key={text}
						disabled={!enabled}
						onSelect={() => onMove(delta)}
					>
						{text}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	)
}

/**
 * One item of a Publisher list. The plate is the item: its main button is
 * stretched across all of it, so a press anywhere that isn't another control
 * opens the item, and the controls it holds (handle, swatch, switch, action)
 * sit on top of that button, each its own target and focus stop.
 *
 * On a fine pointer, Cmd or Ctrl and a press toggle a selectable item, and
 * Shift and a press select the range to it, as in Finder.
 */
export function ListItem({
	id: _id,
	open,
	label,
	description,
	summary,
	leading,
	selection,
	sequence,
	toggle,
	action,
	current = false,
	disabled = false,
	dimmed,
	className,
	...props
}: ListItemProps) {
	const trigger = useDrillDownTrigger(open)
	const reorder = useContext(ItemReorderContext)
	const handleSpace = useContext(HandleSpaceContext)
	const selected = selection?.selected ?? false
	// The list sets it while the item is dragged; a story of every state holds
	// it with `data-dragging`, as it holds hover with `data-hover`.
	const dragging =
		(reorder?.dragging ?? false) ||
		(props as Record<string, unknown>)['data-dragging'] !== undefined
	const canSelect = selection !== undefined && !selection.disabled

	const muted =
		'text-muted-foreground group-data-[current]/item:text-background/70'

	return (
		<div
			data-list-item
			data-current={current || undefined}
			// Current fills the plate whatever else it is; the tick still shows.
			data-selected={(selected && !current) || undefined}
			data-dragging={dragging || undefined}
			className={cn(
				'group/item relative flex items-center gap-2 rounded-xl pr-1 pl-2 pointer-coarse:min-h-11',
				dragging ? 'ds-raised-interactive' : 'ds-field-interactive',
				// The main button's focus rings the plate, since the plate is its
				// target; the other controls ring themselves.
				'has-[[data-list-item-open]:focus-visible]:outline-ring has-[[data-list-item-open]:focus-visible]:outline-2 has-[[data-list-item-open]:focus-visible]:outline-offset-2',
				'data-[focus]:outline-ring data-[focus]:outline-2 data-[focus]:outline-offset-2',
				'data-[current]:bg-foreground data-[current]:text-background',
				// A switch on a filled plate inverts with it.
				'[&[data-current]_[role=switch]]:bg-background/20 [&[data-current]_[role=switch][data-state=checked]]:bg-background',
				'[&[data-current]_[role=switch]>span]:bg-background/60 [&[data-current]_[role=switch][data-state=checked]>span]:bg-foreground',
				disabled && 'pointer-events-none opacity-50',
				className
			)}
			{...props}
		>
			{reorder ? (
				<ItemHandle label={label} reorder={reorder} disabled={disabled} />
			) : (
				handleSpace && (
					<span
						aria-hidden
						data-handle-space
						className="size-6 shrink-0 pointer-coarse:size-11"
					/>
				)
			)}
			{leading !== undefined &&
				(selection ? (
					<SwatchCheckbox
						label={label}
						selection={{
							...selection,
							checked: selected,
							disabled: disabled || selection.disabled
						}}
						dimmed={dimmed !== undefined}
					>
						{leading}
					</SwatchCheckbox>
				) : (
					<span
						aria-hidden
						className={cn(
							'flex shrink-0 [&_svg]:size-4',
							dimmed && 'opacity-60'
						)}
					>
						{leading}
					</span>
				))}
			{sequence !== undefined && (
				<span
					aria-hidden
					className={cn(
						'text-label-xs flex size-5 shrink-0 items-center justify-center rounded-full font-medium tabular-nums',
						'bg-foreground/10 group-data-[current]/item:bg-background/20',
						dimmed && 'opacity-60'
					)}
				>
					{sequence ?? '–'}
				</span>
			)}
			<button
				type="button"
				{...trigger}
				onClick={(event) => {
					// With a modifier, a selectable list selects and never opens: Shift
					// asks for the range even from an item that can't itself be ticked,
					// which the range leaves out.
					if (selection && (event.metaKey || event.ctrlKey || event.shiftKey)) {
						if (event.shiftKey || canSelect) {
							selection.onToggle({ shiftKey: event.shiftKey })
						}
						return
					}
					trigger.onClick()
				}}
				// The button the list's arrow keys move to.
				data-list-item-open
				aria-current={current || undefined}
				disabled={disabled}
				className={cn(
					// Stretched over the whole plate, beneath the plate's other controls.
					"flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2.5 pr-2 text-left text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']",
					leading === undefined && sequence === undefined && !reorder && 'pl-1'
				)}
			>
				{/* Two parts of the room to the summary's one, so it gives way first. */}
				<span className={cn('min-w-0 flex-[2_1_0%]', dimmed && 'opacity-60')}>
					<span className="block truncate">{label}</span>
					{description !== undefined && (
						<span
							className={cn('text-label-xs block truncate font-normal', muted)}
						>
							{description}
						</span>
					)}
				</span>
				{/*
				  Inline text joins without a space in the accessible name, so each
				  part starts with a comma read only by a screen reader.
				*/}
				{typeof sequence === 'number' && (
					<span className="sr-only">, step {sequence}</span>
				)}
				{selected && <span className="sr-only">, selected</span>}
				{dimmed && <span className="sr-only">, {dimmed}</span>}
				{summary !== undefined && (
					<span
						className={cn(
							'min-w-0 flex-[1_1_0%] truncate text-right text-xs font-normal',
							muted
						)}
					>
						<span className="sr-only">,</span> {summary}
					</span>
				)}
				{toggle === undefined && action === undefined && (
					<ChevronRight aria-hidden className={cn('size-4 shrink-0', muted)} />
				)}
			</button>
			{toggle && (
				<span className="relative z-10 flex shrink-0 items-center">
					<Toggle
						layout="switch"
						disabled={disabled}
						// Under a finger the switch itself reaches 44 px, so no strip
						// around it catches a press that does nothing. Disabled, it
						// takes the plate's half opacity, not a second half of its own.
						className="relative disabled:opacity-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']"
						label={toggle.label}
						checked={toggle.checked}
						onCheckedChange={toggle.onCheckedChange}
					/>
				</span>
			)}
			{action !== undefined && (
				// The action is the caller's button: `inert` turns it off with the item.
				<span
					inert={disabled}
					className="relative z-10 flex shrink-0 items-center"
				>
					{action}
				</span>
			)}
			{(toggle !== undefined || action !== undefined) && (
				<ChevronRight
					aria-hidden
					className={cn('mr-2 size-4 shrink-0', muted)}
				/>
			)}
		</div>
	)
}

interface ListReorder {
	/**
	 * Writes an order and says where the moved item landed, or returns null
	 * when the order is not a move.
	 */
	onReorder: (order: string[], movedId: string) => ReorderOutcome | null
	announce: (message: string) => void
	describeMove?: (name: string, outcome: ReorderOutcome) => string
	/** What the handles say they do, when the order means more than order. */
	instructions?: string
}

interface ListProps extends Omit<ComponentProps<'ul'>, 'onKeyDown'> {
	/** A list items can be selected in: Escape clears it while anything is. */
	selection?: { selecting: boolean; onClear: () => void }
	/** A list whose items move, by their `id`, with a handle each. */
	reorder?: ListReorder
	/** Keeps a handle's room on each item, beside a list that reorders. */
	handleSpace?: boolean
	children: ReactNode
}

type ItemElement = ReactElement<ListItemProps>

/** Reorders `items` to `order` by their ids. */
function inOrder(items: ItemElement[], order: string[]) {
	const byId = new Map(items.map((item) => [item.props.id, item]))
	return order.flatMap((id) => byId.get(id) ?? [])
}

function ReorderingItems({
	items,
	reorder,
	hintId,
	listProps
}: {
	items: ItemElement[]
	reorder: ListReorder
	hintId: string
	listProps: ComponentProps<'ul'>
}) {
	const reduceMotion = useReducedMotion() ?? false
	// One array while the order is the same: the draft re-seeds whenever the
	// ids it is given change, and a new array each render would never settle.
	const idsKey = items.map((item) => item.props.id ?? '').join('\n')
	const ids = useMemo(() => (idsKey ? idsKey.split('\n') : []), [idsKey])
	const labels = new Map(items.map((item) => [item.props.id, item.props.label]))
	const draft = useReorderDraft({
		ids,
		commit: reorder.onReorder,
		announce: reorder.announce,
		describeMove: reorder.describeMove
	})
	const [dragging, setDragging] = useState<string | null>(null)

	return (
		<Reorder.Group
			as="ul"
			axis="y"
			values={draft.draftOrder}
			onReorder={draft.applyDraftOrder}
			{...(listProps as object)}
		>
			{inOrder(items, draft.draftOrder).map((item, at) => {
				const id = item.props.id ?? ''
				const label = labels.get(id) ?? id
				return (
					<ReorderItem
						key={id}
						value={id}
						reduceMotion={reduceMotion}
						onDragStart={() => {
							setDragging(id)
							draft.startDrag()
						}}
						onDragEnd={() => {
							setDragging(null)
							draft.endDrag(id, label)
						}}
					>
						{(dragControls) => (
							<ItemReorderContext.Provider
								value={{
									dragControls,
									onMove: (delta) => draft.moveByKeyboard(id, label, delta),
									position: at + 1,
									// The draft's, as the moves it offers are checked against it.
									total: draft.draftOrder.length,
									hintId,
									dragging: dragging === id
								}}
							>
								{item}
							</ItemReorderContext.Provider>
						)}
					</ReorderItem>
				)
			})}
		</Reorder.Group>
	)
}

/**
 * Up and Down from anywhere on an item move to the next item's main button
 * within `event.currentTarget`, passing over a disabled one, unless a control
 * there took the key first (a handle moves its item with the same arrows).
 * Past the last item the key goes on, to a `ListGroup` around the list.
 */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
	if (event.defaultPrevented) return
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
	const { target } = event
	if (step === undefined || !(target instanceof Node)) return
	const plates = [
		...event.currentTarget.querySelectorAll<HTMLElement>('[data-list-item]')
	]
	const at = plates.findIndex((plate) => plate.contains(target))
	if (at < 0) return
	const next = (step > 0 ? plates.slice(at + 1) : plates.slice(0, at).reverse())
		.map((plate) =>
			plate.querySelector<HTMLElement>('[data-list-item-open]:not(:disabled)')
		)
		.find((button) => button !== null)
	if (next) {
		event.preventDefault()
		next.focus()
	}
}

/**
 * Lists that read as one, under headings of their own (a sequence and what
 * is outside it): the arrows carry on from one into the next.
 */
export function ListGroup({ className, ...props }: ComponentProps<'div'>) {
	return <div className={className} onKeyDown={moveFocus} {...props} />
}

/**
 * The list items sit in. Its children are the `ListItem`s themselves, not
 * components that render one: it reads each one's `id` and `label` to
 * order and announce them. Up and Down move between the items' main buttons,
 * from anywhere on an item, unless a control there took the key first (a
 * handle moves its item with the same arrows). Escape clears a selection, and
 * only then: with nothing selected it goes on to whatever it did before.
 */
export function List({
	selection,
	reorder,
	handleSpace = false,
	className,
	children,
	...props
}: ListProps) {
	const hintId = useId()
	const items = Children.toArray(children).filter(
		isValidElement
	) as ItemElement[]

	const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
		if (event.defaultPrevented) return
		if (event.key === 'Escape') {
			if (!selection?.selecting) return
			// Consumed, so the drill-down and the sidebar do not also act on it.
			event.preventDefault()
			event.stopPropagation()
			selection.onClear()
			return
		}
		moveFocus(event)
	}

	const listProps = {
		// Safari drops a list's role once its markers are styled away.
		role: 'list',
		'data-selecting': selection?.selecting || undefined,
		className: cn('group/list space-y-1', className),
		onKeyDown,
		...props
	}

	if (!reorder) {
		return (
			<HandleSpaceContext.Provider value={handleSpace}>
				<ul {...listProps}>
					{items.map((item, at) => (
						<li key={item.key ?? at}>{item}</li>
					))}
				</ul>
			</HandleSpaceContext.Provider>
		)
	}
	return (
		<>
			<ReorderingItems
				items={items}
				reorder={reorder}
				hintId={hintId}
				listProps={listProps}
			/>
			<p id={hintId} className="sr-only">
				{reorder.instructions ??
					'Drag, or use the arrow keys, Home and End, to move. Space opens the moves as a menu.'}
			</p>
		</>
	)
}

/**
 * Which items are selected, in a list ordered by `order`. A toggle with
 * `shiftKey` sets the items from the last one toggled without it to that
 * item's state, leaving out those `canSelect` refuses.
 */
export function useListSelection<Key>(
	order: readonly Key[],
	canSelect: (key: Key) => boolean = () => true
) {
	const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set())
	const anchorRef = useRef<Key | null>(null)

	const toggle = (key: Key, { shiftKey }: { shiftKey: boolean }) => {
		const anchor = anchorRef.current
		const from = anchor === null ? -1 : order.indexOf(anchor)
		const to = order.indexOf(key)
		if (shiftKey && anchor !== null && from >= 0 && to >= 0) {
			const range = order
				.slice(Math.min(from, to), Math.max(from, to) + 1)
				.filter(canSelect)
			// The range takes the state the anchor was left in: ticking it and
			// shift-pressing further ticks the items between, unticking it unticks them.
			setSelected((previous) => {
				const on = previous.has(anchor)
				const next = new Set(previous)
				for (const key of range) {
					if (on) next.add(key)
					else next.delete(key)
				}
				return next
			})
			return
		}
		// One that can't be selected stays out, whatever asked for it.
		if (!canSelect(key)) return
		anchorRef.current = key
		setSelected((previous) => {
			const next = new Set(previous)
			if (next.has(key)) next.delete(key)
			else next.add(key)
			return next
		})
	}

	const clear = useCallback(() => {
		anchorRef.current = null
		setSelected(new Set())
	}, [])

	return { selected, toggle, clear }
}
