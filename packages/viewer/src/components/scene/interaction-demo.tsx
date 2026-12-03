import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import { Spherical, Vector3 } from 'three'

import {
	DEMO_HAND_TRAVEL_PX,
	DEMO_MS,
	DEMO_SWING,
	demoFrame
} from '../interaction-demo-timeline'
import { prefersReducedMotion } from './reduced-motion'

import type { OrbitControlsInstance } from './viewer-keys'

interface InteractionDemoProps {
	/** From the moment the demo starts until it ends or the visitor acts. */
	playing: boolean
	/**
	 * False from the visitor's first press, scroll or key, set in that
	 * event: read every frame, so the demo stops before the next one rather
	 * than a render later, and the visitor's drag never meets a frame of it.
	 */
	live: RefObject<boolean>
	/** The hand in the overlay, moved from this frame loop. */
	hand: RefObject<HTMLElement | null>
	/** Called once the view is back where it began and the hand has faded. */
	onEnd: () => void
}

const offset = new Vector3()
const turned = new Spherical()

/**
 * Turns the view a little to the side and back while the first-time hand
 * drags it (`demoFrame`), through the orbit controls, so the camera's own
 * orbit limits hold: a narrower limit shrinks the swing.
 *
 * Writes the camera rather than input, so nothing reads it as the visitor
 * moving. Stopped, it leaves the view where it was, for the visitor's own
 * drag to carry on from. Under reduced motion the view stays put and the hand
 * only fades in and out where it is.
 */
const InteractionDemo = ({
	playing,
	live,
	hand,
	onEnd
}: InteractionDemoProps) => {
	const controls = useThree(
		(state) => state.controls
	) as OrbitControlsInstance | null
	const startedAt = useRef<number | null>(null)
	const from = useRef<Spherical | null>(null)
	const reduced = useRef(false)

	useEffect(() => {
		if (!playing) return
		startedAt.current = null
		from.current = null
		reduced.current = prefersReducedMotion()
	}, [playing])

	useFrame(() => {
		const element = hand.current
		// From the first frame the hand is on screen, so its fade-in is seen.
		if (!playing || !live.current || !controls || !element) return
		const now = performance.now()
		startedAt.current ??= now
		// Held at the end, so the rest frame is written however late the last
		// frames come, and only then does it end.
		const elapsed = Math.min(now - startedAt.current, DEMO_MS)
		const { swing, opacity } = demoFrame(elapsed)

		element.style.opacity = String(opacity)
		if (!reduced.current) {
			element.style.transform = `translateX(${(swing * DEMO_HAND_TRAVEL_PX).toFixed(1)}px) rotate(${(swing * -8).toFixed(1)}deg)`
			const camera = controls.object
			offset.copy(camera.position).sub(controls.target)
			from.current ??= new Spherical().setFromVector3(offset)
			turned.copy(from.current)
			turned.theta -= swing * DEMO_SWING
			camera.position.setFromSpherical(turned).add(controls.target)
			// Clamps to the orbit limits and wakes the frame like any turn.
			controls.update()
		}
		if (elapsed === DEMO_MS) onEnd()
	})

	return null
}

export default InteractionDemo

// In this chunk too, so the hand has arrived by the time the demo plays.
export { default as InteractionHand } from '../interaction-hand'
