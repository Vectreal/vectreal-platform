import { cn } from './class-names'

const classes = cn(
	'vctrl-viewer-interaction-hint vv:pointer-events-none vv:absolute vv:left-1/2 vv:max-w-[calc(100%-10rem)] vv:-translate-x-1/2 vv:text-center vv:text-xs vv:text-balance vv:text-foreground/80 vv:[text-shadow:0_1px_3px_var(--background)]',
	'vv:transition-opacity vv:duration-300 vv:ease-out vv:starting:opacity-0 vv:motion-reduce:transition-none'
)

/**
 * Clear of the controls stacked at the bottom center
 * (`CHROME_PLACEMENT.bottomCenter`), by how many there are: level with the
 * bottom corners' buttons with none, above the one or two rows otherwise.
 */
const ABOVE_ROWS = ['vv:bottom-4', 'vv:bottom-13', 'vv:bottom-24'] as const

/**
 * The first-time line telling a visitor how to move the scene.
 *
 * A quiet line of text on the lower edge, no panel: above the controls at
 * the bottom center when there are any, between the bottom corners
 * otherwise, and never wider than their lane, so it covers no control on any
 * surface. A
 * soft shadow in the scheme's background keeps it legible over the scene.
 * Hidden from screen readers, which hear the same keys in the viewer's own
 * description. It fades in, and under reduced motion simply appears.
 *
 * No z-index of its own, so it paints over the canvas and under the hotspot
 * markers and cards drei gives one. Two cases still land under it, without
 * taking their clicks: the farthest marker, at drei's 0, and every marker
 * during the canvas's opening fade, while the canvas wrapper's opacity holds
 * them in a stacking context of their own.
 */
const InteractionHint = ({
	text,
	rowsBelow
}: {
	text: string
	/** How many controls are stacked at the bottom center. */
	rowsBelow: 0 | 1 | 2
}) => (
	<p className={cn(classes, ABOVE_ROWS[rowsBelow])} aria-hidden="true">
		{text}
	</p>
)

export default InteractionHint
