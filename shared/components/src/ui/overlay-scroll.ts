/**
 * How a centered dialog holds more than fits the screen, shared by `Dialog` and
 * `AlertDialog`.
 *
 * Both grew with their content and never scrolled, so a long list or a long
 * name pushed the buttons past the edge with no way to reach them. Now the
 * dialog stops at the viewport, its body scrolls and the footer stays put. The
 * close button scrolls with the title: pinned, it would lie over whatever
 * control passes beneath it.
 */

/** On the content: stops at the viewport and lets only the body scroll. */
export const OVERLAY_FIT_CLASSNAME =
	'flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden'

/**
 * On the wrapper inside it. The gap is the content's own, so a call site keeps
 * setting it there. The scroll padding keeps a focused field clear of the
 * footer, which stacks its buttons on a narrow screen.
 */
export const OVERLAY_BODY_CLASSNAME =
	'relative grid min-h-0 grid-cols-[minmax(0,1fr)] gap-[inherit] scroll-pb-32 overflow-y-auto p-6 break-words sm:scroll-pb-24'

/**
 * On the footer. Sticky counts from inside the body's padding, so it is offset
 * by that padding and covers it: nothing shows beneath the buttons. It starts
 * short of the content's gap, to leave a field above it room for its ring.
 */
export const OVERLAY_FOOTER_CLASSNAME =
	'bg-background sticky -bottom-6 -mx-6 -mt-3 -mb-6 px-6 pt-3 pb-6'
