import { useLayoutEffect, useRef, useState } from 'react'

import { CHROME_BUTTON } from './chrome-classes'
import { cn, withHostClasses } from './class-names'
import { useViewerMessages } from './viewer-messages'

import type { ViewerMessages } from '../locales/en'
import type { ViewerKeys } from './scene/viewer-keys'
import type { ReactNode } from 'react'

/** The key each button presses, answered by the viewer's own keyboard rules. */
export type ViewButtonKey =
	'+' | '-' | 'ArrowUp' | 'ArrowLeft' | 'ArrowRight' | 'ArrowDown' | 'Home'

export interface ViewControlsProps {
	/** Which actions the camera in view allows a visitor. */
	keys: Pick<ViewerKeys, 'zoom' | 'rotate' | 'home'>
	onPress: (key: ViewButtonKey) => void
	/** The viewer's own element, measured to fit the buttons to its height. */
	stage: HTMLElement | null
	className?: string
}

/** The pill's height as one column of 28px buttons. */
export const COLUMN_PX = 224
/** Its height as two columns: zoom and reset, then turning. */
export const TWO_COLUMNS_PX = 126
/**
 * The stack's margin at the stage's foot, kept clear at its head too, and the
 * gap between the stack's controls (`CHROME_PLACEMENT.cornerStack`).
 */
const STACK_EDGE_PX = 8
const STACK_GAP_PX = 8

const classes = {
	root: 'vctrl-viewer-view-controls shell-panel vv:gap-1.5 vv:p-1',
	column: 'vv:flex vv:flex-col vv:items-center',
	group: 'vv:flex vv:flex-col vv:items-center vv:gap-0.5',
	button: cn(
		CHROME_BUTTON,
		'vv:flex vv:items-center vv:justify-center vv:rounded-full vv:p-0 vv:leading-none'
	),
	icon: 'vv:h-3.5 vv:w-3.5'
} as const

interface ViewButton {
	key: ViewButtonKey
	label: keyof ViewerMessages
	icon: ReactNode
}

// The pill's own one-stroke glyphs, drawn here so its chunk needs no other.
const Glyph = ({ d }: { d: string }) => (
	<svg className={classes.icon} viewBox="0 0 15 15" aria-hidden="true">
		<path
			d={d}
			fill="none"
			stroke="currentColor"
			strokeWidth="1.4"
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	</svg>
)

const ZOOM: readonly ViewButton[] = [
	{ key: '+', label: 'zoomIn', icon: <Glyph d="M7.5 3v9M3 7.5h9" /> },
	{ key: '-', label: 'zoomOut', icon: <Glyph d="M3 7.5h9" /> }
]

// Chevrons, as the camera switcher draws them, pointing each way.
const TURN: readonly ViewButton[] = [
	{ key: 'ArrowUp', label: 'turnUp', icon: <Glyph d="M3.5 9l4-4 4 4" /> },
	{ key: 'ArrowLeft', label: 'turnLeft', icon: <Glyph d="M9 3.5l-4 4 4 4" /> },
	{ key: 'ArrowRight', label: 'turnRight', icon: <Glyph d="M6 3.5l4 4-4 4" /> },
	{ key: 'ArrowDown', label: 'turnDown', icon: <Glyph d="M3.5 6l4 4 4-4" /> }
]

const RESET: readonly ViewButton[] = [
	{
		key: 'Home',
		label: 'resetView',
		// A target: back to the camera's own view.
		icon: (
			<Glyph d="M7.5 1.5v2.5M7.5 11v2.5M1.5 7.5H4M11 7.5h2.5M10.5 7.5a3 3 0 1 1-6 0a3 3 0 1 1 6 0" />
		)
	}
]

/*
  Two columns: zoom over reset, then turning beside both. A grid, so each group
  keeps its element (and a focused button its focus) as the shape changes.
*/
const TWO_COLUMNS = {
	gridTemplateColumns: 'auto auto',
	gridTemplateRows: 'auto 1fr'
} as const
const TWO_COLUMN_AREAS = { zoom: '1/1', turn: '1/2/3', reset: '2/1' } as const

/**
 * How much height the pill may take: the stage's, less the other controls
 * stacked with it and the stack's margins. Its own height is left out, so the
 * answer does not change with the shape it picks.
 */
function roomFor(pill: HTMLElement, stage: HTMLElement): number {
	let taken = 2 * STACK_EDGE_PX
	for (const control of pill.parentElement?.children ?? []) {
		if (control !== pill)
			taken += control.getBoundingClientRect().height + STACK_GAP_PX
	}
	return stage.clientHeight - taken
}

/**
 * Zoom, turn and reset buttons: a way to move the view with single presses,
 * for a visitor who cannot drag, pinch or scroll (WCAG 2.2 SC 2.5.1 and
 * 2.5.7). A column at the right edge, as a map's zoom buttons are. Where the
 * stage has no room for it beside the other corner controls, two columns, and
 * with no room for those either, 24px buttons, the least SC 2.5.8 allows.
 *
 * Each button presses the key the viewer already answers, so a press moves
 * exactly as far as the keyboard does and within the same limits. A group the
 * camera in view does not allow is left out. Groups keep their elements
 * whatever the shape, so a focused button keeps its focus.
 */
const ViewControls = ({
	keys,
	onPress,
	stage,
	className
}: ViewControlsProps) => {
	const messages = useViewerMessages()
	const pill = useRef<HTMLDivElement>(null)
	const [room, setRoom] = useState(Infinity)
	const visible = keys.zoom || keys.rotate

	// Measured before paint, so a short stage never shows the tall shape.
	useLayoutEffect(() => {
		const element = pill.current
		const stack = element?.parentElement
		if (!element || !stack || !stage) return
		const measure = () => setRoom(roomFor(element, stage))
		measure()
		if (typeof ResizeObserver === 'undefined') return
		// The stack resizes as the controls beside the pill come and go.
		const observer = new ResizeObserver(measure)
		observer.observe(stage)
		observer.observe(stack)
		return () => observer.disconnect()
	}, [stage, visible])

	if (!visible) return null

	const column = room >= COLUMN_PX
	const groups: [keyof typeof TWO_COLUMN_AREAS, readonly ViewButton[]][] = [
		['zoom', keys.zoom ? ZOOM : []],
		['turn', keys.rotate ? TURN : []],
		['reset', keys.home ? RESET : []]
	]

	return (
		<div
			ref={pill}
			className={withHostClasses(
				cn(classes.root, column ? classes.column : 'vv:grid'),
				className
			)}
			style={column ? undefined : TWO_COLUMNS}
			role="group"
			aria-label={messages.viewButtons}
		>
			{groups.map(
				([name, buttons]) =>
					buttons.length > 0 && (
						<div
							key={name}
							className={classes.group}
							style={column ? undefined : { gridArea: TWO_COLUMN_AREAS[name] }}
						>
							{buttons.map(({ key, label, icon }) => (
								<button
									key={key}
									type="button"
									className={cn(
										classes.button,
										room >= TWO_COLUMNS_PX ? 'vv:h-7 vv:w-7' : 'vv:h-6 vv:w-6'
									)}
									onClick={() => onPress(key)}
									aria-label={messages[label]}
								>
									{icon}
								</button>
							))}
						</div>
					)
			)}
		</div>
	)
}

export default ViewControls
