import { forwardRef } from 'react'

import HandIcon from './assets/hand-icon'

/**
 * The hand of the first-time demo, just below the middle of the scene.
 *
 * Starts invisible: the scene's frame loop (`InteractionDemo`) sets its
 * opacity and travel every frame, from the same clock that turns the view.
 * Takes no pointer, so a press lands on the scene, and is hidden from screen
 * readers, which hear the keys in the viewer's own description.
 */
const InteractionHand = forwardRef<HTMLDivElement>((_, ref) => (
	<div
		ref={ref}
		className="vctrl-viewer-interaction-hand vv:pointer-events-none vv:absolute vv:top-[58%] vv:left-1/2 vv:-mt-5 vv:-ml-5 vv:size-10 vv:opacity-0 vv:drop-shadow-[0_2px_4px_rgb(0_0_0/0.45)]"
		aria-hidden="true"
	>
		<HandIcon className="vv:size-full" />
	</div>
))

InteractionHand.displayName = 'InteractionHand'

export default InteractionHand
