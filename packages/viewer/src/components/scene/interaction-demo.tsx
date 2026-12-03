import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'

import {
	DEMO_HAND_TRAVEL_PX,
	DEMO_MS,
	DEMO_SWING,
	demoFrame
} from '../interaction-demo-timeline'
import { cameraAzimuth, movedSince, turnCamera } from './interaction-demo-turn'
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
	/** True once the visitor stopped it, whose drag carries on from here. */
	visitorActed: RefObject<boolean>
	/** The hand in the overlay, moved from this frame loop. */
	hand: RefObject<HTMLElement | null>
	/** Called once the view is back where it began and the hand has faded. */
	onEnd: () => void
}

/**
 * Turns the view a little to the side and back while the first-time hand
 * drags it (`demoFrame`), through the orbit controls, so the camera's own
 * orbit limits hold: a narrower limit shrinks the swing.
 *
 * Writes the camera rather than input: it reaches a host as a view change
 * (`onViewChange`), as any turn does, but never as a press, so nothing takes
 * it for the visitor moving. Each frame adds only its own step
 * (`turnCamera`). Anything else that turns the camera meanwhile (a flight,
 * a restored snapshot, a host command) ends it there, with that move left
 * as it is. Stopped by the visitor, it leaves the view where it was, for
 * their drag to carry on from; stopped by anything else (the host
 * withdrawing the hint), it turns its own share back first. Under
 * reduced motion, or without default controls to turn, the view stays put and
 * the hand only fades in and out where it is.
 */
const InteractionDemo = ({
	playing,
	live,
	visitorActed,
	hand,
	onEnd
}: InteractionDemoProps) => {
	const controls = useThree(
		(state) => state.controls
	) as OrbitControlsInstance | null
	const invalidate = useThree((state) => state.invalidate)
	const startedAt = useRef<number | null>(null)
	/** How far the demo has turned the view so far, as the controls allowed. */
	const turnedBy = useRef(0)
	/** Where the demo last left the camera; null before its first frame. */
	const leftAt = useRef<number | null>(null)
	const reduced = useRef(false)

	useEffect(() => {
		if (!playing) return
		startedAt.current = null
		turnedBy.current = 0
		leftAt.current = null
		reduced.current = prefersReducedMotion()
		// The canvas draws on demand: the demo asks for its own frames.
		invalidate()
		// Read when it stops, not now: the visitor's press sets it then.
		const stoppedBy = visitorActed
		return () => {
			if (
				!stoppedBy.current &&
				controls &&
				Math.abs(turnedBy.current) > 1e-6 &&
				leftAt.current !== null &&
				!movedSince(controls, leftAt.current)
			) {
				turnCamera(controls, -turnedBy.current)
				invalidate()
			}
			turnedBy.current = 0
		}
	}, [controls, invalidate, playing, visitorActed])

	useFrame(() => {
		const element = hand.current
		// From the first frame the hand is on screen, so its fade-in is seen.
		if (!playing || !live.current || !element) return
		invalidate()
		const now = performance.now()
		startedAt.current ??= now
		// Held at the end, so the rest frame is written however late the last
		// frames come, and only then does it end.
		const elapsed = Math.min(now - startedAt.current, DEMO_MS)
		const { swing, opacity } = demoFrame(elapsed)

		if (!reduced.current && controls) {
			if (leftAt.current !== null && movedSince(controls, leftAt.current)) {
				// Something else owns the camera now; its move stays as it is.
				turnedBy.current = 0
				element.style.opacity = '0'
				onEnd()
				return
			}
			element.style.transform = `translateX(${(swing * DEMO_HAND_TRAVEL_PX).toFixed(1)}px) rotate(${(swing * -8).toFixed(1)}deg)`
			const step = swing * DEMO_SWING - turnedBy.current
			if (step !== 0) turnedBy.current += turnCamera(controls, step)
			leftAt.current = cameraAzimuth(controls)
		}
		element.style.opacity = String(opacity)
		if (elapsed === DEMO_MS) onEnd()
	})

	return null
}

export default InteractionDemo

// In this chunk too, so the hand has arrived by the time the demo plays.
export { default as InteractionHand } from '../interaction-hand'
