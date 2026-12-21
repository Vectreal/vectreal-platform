import {
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState
} from 'react'

import ChevronLeftIcon from './assets/chevron-left-icon'
import ChevronRightIcon from './assets/chevron-right-icon'
import { CHROME_BUTTON } from './chrome-classes'
import { cn, withHostClasses } from './class-names'

export interface ChoiceStepperOption {
	id: string
	/** Shown as given; the caller names an unnamed option. */
	name: string
	/** Shown before the name, in the stepper and the list: a variant's swatch. */
	lead?: React.ReactNode
}

/** What the stepper says, in the viewer's language. */
export interface ChoiceStepperLabels {
	/** The group, and the list it opens. */
	group: string
	previous: string
	next: string
	/** The list trigger's name, given the option on show. */
	choose: (name: string) => string
}

export interface ChoiceStepperProps {
	options: readonly ChoiceStepperOption[]
	/** The option on show; one the list does not hold is off the list. */
	activeId: null | string
	onSelect: (id: string) => void
	/** What is on show while `activeId` names nothing on the list. */
	offListLabel: string
	labels: ChoiceStepperLabels
	/** The caller's own class, kept for hosts that style it. */
	rootClassName: string
	className?: string
}

/**
 * Below this, stepping through is faster than opening a list, so the name is
 * plain text and a list affordance would promise something pointless.
 */
const LIST_THRESHOLD = 3

const classes = {
	root: 'vctrl-viewer-stepper shell-panel vv:text-foreground vv:flex vv:items-center vv:gap-0.5 vv:p-1',
	arrow: cn(
		CHROME_BUTTON,
		'vv:flex vv:h-7 vv:w-7 vv:shrink-0 vv:items-center vv:justify-center vv:rounded-full vv:p-0 vv:leading-none vv:disabled:cursor-default vv:disabled:opacity-40 vv:disabled:hover:bg-transparent'
	),
	label:
		'vv:flex vv:h-7 vv:min-w-0 vv:items-center vv:justify-center vv:gap-2 vv:rounded-full vv:px-3 vv:text-xs vv:leading-none vv:font-medium vv:sm:min-w-32',
	counter: 'vv:text-muted-foreground vv:text-[11px] vv:tabular-nums',
	list: 'shell-panel vv:absolute vv:bottom-full vv:left-1/2 vv:mb-2 vv:flex vv:max-h-64 vv:w-56 vv:-translate-x-1/2 vv:flex-col vv:overflow-y-auto vv:p-1',
	/*
	  Focus is a tint rather than a ring: a ring is clipped by the scrolling
	  list and outweighs the rows around it. The chosen row is the
	  `--foreground` fill with its text inverted (controls.md, rules 4 and 5),
	  stated for hover and focus too, which would otherwise tint it away; its
	  focus is an inset outline in the background color, inside the fill.
	*/
	option: cn(
		'vv:text-muted-foreground vv:hover:bg-foreground/5 vv:hover:text-foreground vv:focus-visible:bg-foreground/10 vv:focus-visible:text-foreground vv:flex vv:w-full vv:cursor-pointer vv:appearance-none vv:[font-family:inherit] vv:items-center vv:gap-2 vv:rounded-[var(--radius,1rem)] vv:border-0 vv:bg-transparent vv:px-3 vv:py-2 vv:text-left vv:text-xs vv:outline-hidden vv:transition-colors vv:duration-150 vv:motion-reduce:transition-none',
		'vv:aria-selected:bg-foreground vv:aria-selected:text-background vv:aria-selected:hover:bg-foreground vv:aria-selected:hover:text-background vv:aria-selected:focus-visible:bg-foreground vv:aria-selected:focus-visible:text-background vv:aria-selected:focus-visible:outline-solid vv:aria-selected:focus-visible:outline-2 vv:aria-selected:focus-visible:-outline-offset-4 vv:aria-selected:focus-visible:outline-background'
	),
	icon: 'vv:h-3.5 vv:w-3.5 vv:shrink-0'
} as const

/**
 * `‹ Name  2/5 ›`, the viewer's control for one of several scene choices:
 * the camera switcher, and the material variant picker when its variants do
 * not fit a track.
 *
 * The arrows carry the control and wrap at either end; the name is quiet text,
 * and the counter gives the orientation a dropdown only implies. Past three
 * options the name also opens a list.
 */
const ChoiceStepper = ({
	options,
	activeId,
	onSelect,
	offListLabel,
	labels,
	rootClassName,
	className
}: ChoiceStepperProps) => {
	// Falling back to the first option keeps the control labelled before the
	// viewer has reported which one it opened on.
	const activeIndex = useMemo(() => {
		if (!options.length) return -1
		const index = options.findIndex((option) => option.id === activeId)
		return index >= 0 ? index : 0
	}, [options, activeId])

	// An option the viewer reported that is not in the list. Only a reported one:
	// before the first event the fallback above is the honest guess.
	const isOffList =
		activeId !== null && !options.some((option) => option.id === activeId)

	const cycle = useCallback(
		(direction: -1 | 1) => {
			if (!options.length) return

			// Off the list, each arrow steps onto it from its own end: next is the
			// first option, previous the last.
			const nextIndex = isOffList
				? direction === 1
					? 0
					: options.length - 1
				: (activeIndex + direction + options.length) % options.length

			onSelect(options[nextIndex].id)
		},
		[activeIndex, options, isOffList, onSelect]
	)

	// With one option, the arrows still lead back onto it from off the list.
	const isCyclable = options.length > 1 || (isOffList && options.length > 0)
	const activeName = isOffList ? offListLabel : options[activeIndex]?.name

	const label = (
		<>
			{isOffList ? null : options[activeIndex]?.lead}
			{/* Announced on change so the option is not a purely visual state. */}
			<span className="vv:truncate" aria-live="polite">
				{activeName}
			</span>
			{isCyclable && !isOffList ? (
				<span className={classes.counter}>
					{activeIndex + 1}/{options.length}
				</span>
			) : null}
		</>
	)

	return (
		<div
			className={withHostClasses(cn(rootClassName, classes.root), className)}
			role="group"
			aria-label={labels.group}
		>
			<button
				type="button"
				className={classes.arrow}
				onClick={() => cycle(-1)}
				disabled={!isCyclable}
				aria-label={labels.previous}
			>
				<ChevronLeftIcon className={classes.icon} />
			</button>

			{options.length > LIST_THRESHOLD ? (
				<ChoiceList
					options={options}
					activeIndex={isOffList ? -1 : activeIndex}
					activeName={activeName ?? ''}
					labels={labels}
					onSelect={onSelect}
				>
					{label}
				</ChoiceList>
			) : (
				<div className={classes.label}>{label}</div>
			)}

			<button
				type="button"
				className={classes.arrow}
				onClick={() => cycle(1)}
				disabled={!isCyclable}
				aria-label={labels.next}
			>
				<ChevronRightIcon className={classes.icon} />
			</button>
		</div>
	)
}

/**
 * Keeps a press inside the list from moving focus.
 *
 * Safari and macOS Firefox do not focus a button on mousedown, and a press on
 * the list's padding or scrollbar focuses nothing in any browser, so either
 * would blur the list with no target and close it before the click landed.
 * Cancelling the mousedown's default leaves focus where the keyboard put it,
 * and the click still fires.
 */
const keepFocus = (event: React.MouseEvent) => event.preventDefault()

interface ChoiceListProps {
	options: readonly ChoiceStepperOption[]
	/** -1 while the view is off the list. */
	activeIndex: number
	activeName: string
	labels: ChoiceStepperLabels
	onSelect: (id: string) => void
	children: React.ReactNode
}

/**
 * The name as a trigger for a list of every option.
 *
 * Hand-rolled like `InfoPopover`: the viewer ships into pages it does not own,
 * and carries no popover library. Escape and a press outside close it, focus
 * goes back to the trigger, and the arrow keys move between options.
 */
const ChoiceList = ({
	options,
	activeIndex,
	activeName,
	labels,
	onSelect,
	children
}: ChoiceListProps) => {
	const [isOpen, setIsOpen] = useState(false)
	const listId = useId()
	const rootRef = useRef<HTMLDivElement>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const optionRefs = useRef<(HTMLButtonElement | null)[]>([])

	const close = useCallback((returnFocus: boolean) => {
		setIsOpen(false)
		if (returnFocus) triggerRef.current?.focus({ preventScroll: true })
	}, [])

	// Opening lands on the current option, so the arrow keys start from it.
	// Only on opening: an option change while the list is open (a host's
	// command, an interaction) must not pull focus off the visitor's place.
	const activeIndexRef = useRef(activeIndex)
	activeIndexRef.current = activeIndex
	useLayoutEffect(() => {
		if (!isOpen) return
		optionRefs.current[Math.max(activeIndexRef.current, 0)]?.focus({
			preventScroll: true
		})
	}, [isOpen])

	useEffect(() => {
		if (!isOpen) return

		// A press outside on something that takes no focus - the canvas, empty
		// page - would leave focus where it is, so it closes the list itself.
		const handlePointerDown = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) close(false)
		}
		document.addEventListener('pointerdown', handlePointerDown)
		return () => document.removeEventListener('pointerdown', handlePointerDown)
	}, [close, isOpen])

	// On the root rather than the listbox, so Escape also closes the list from
	// the trigger, where Shift+Tab out of the first option lands.
	const handleKeyDown = (event: React.KeyboardEvent) => {
		if (!isOpen) return

		if (event.key === 'Escape') {
			// The viewer's own Escape (leaving a hotspot view) skips an expanded
			// trigger and the listbox; claiming the key keeps a host's Escape
			// (the preview page leaves on one) from acting on it too.
			event.preventDefault()
			close(true)
			return
		}

		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
		event.preventDefault()
		const focused = optionRefs.current.indexOf(
			document.activeElement as HTMLButtonElement
		)
		const step = event.key === 'ArrowDown' ? 1 : -1
		// From the trigger, each arrow enters the list at its own end.
		const next =
			focused < 0
				? step === 1
					? 0
					: options.length - 1
				: (focused + step + options.length) % options.length
		optionRefs.current[next]?.focus({ preventScroll: true })
	}

	return (
		<div
			ref={rootRef}
			className="vv:relative vv:min-w-0"
			onKeyDown={handleKeyDown}
			/*
			  Focus leaving the control closes the list, whether it moved to
			  another element, to nothing, or out of the document (a click in the
			  page around an embed). Presses inside never move focus - see
			  `keepFocus` - so a blur here is always focus really leaving.
			*/
			onBlur={(event) => {
				if (!rootRef.current?.contains(event.relatedTarget)) setIsOpen(false)
			}}
		>
			<button
				ref={triggerRef}
				type="button"
				className={cn(
					CHROME_BUTTON,
					classes.label,
					'vv:text-foreground vv:w-full'
				)}
				onMouseDown={keepFocus}
				onClick={() => (isOpen ? close(true) : setIsOpen(true))}
				aria-haspopup="listbox"
				aria-expanded={isOpen}
				aria-controls={isOpen ? listId : undefined}
				aria-label={labels.choose(activeName)}
			>
				{children}
			</button>

			{isOpen ? (
				<div
					id={listId}
					role="listbox"
					aria-label={labels.group}
					className={classes.list}
					onMouseDown={keepFocus}
				>
					{options.map((option, index) => {
						const isActive = index === activeIndex
						return (
							<button
								key={option.id}
								ref={(node) => {
									optionRefs.current[index] = node
								}}
								type="button"
								role="option"
								aria-selected={isActive}
								className={classes.option}
								onClick={() => {
									onSelect(option.id)
									close(true)
								}}
							>
								{option.lead}
								<span className="vv:truncate">{option.name}</span>
							</button>
						)
					})}
				</div>
			) : null}
		</div>
	)
}

export default ChoiceStepper
