import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { DEMO_DELAY_MS } from '../components/interaction-demo-timeline'

import type { InteractionInput } from '../components/interaction-help'

const COARSE_POINTER = '(pointer: coarse)'

/** Touch on a coarse pointer, else a mouse. */
export const pointerInput = (): InteractionInput =>
	typeof window !== 'undefined' &&
	typeof window.matchMedia === 'function' &&
	window.matchMedia(COARSE_POINTER).matches
		? 'touch'
		: 'mouse'

type DemoPhase = 'pending' | 'playing' | 'over'

/**
 * Whether the first-time hints are on screen, and for which input: the line,
 * and the hand that turns the scene a little and back.
 *
 * Shown once per viewer, from the moment `ready` turns true, and gone for good
 * on the first press, scroll or key inside the viewer, and only then: a
 * visitor who looks away first finds the line still there. Opening the info
 * card is such a press, so the line is never under it. Worded for touch on a
 * coarse pointer and for a mouse otherwise, and for keys once the viewer is
 * reached from the keyboard.
 *
 * The hand plays once, `DEMO_DELAY_MS` after the line appears if nobody has
 * acted, and only where `demo` allows it (a scene that turns, and not by
 * itself). Not for a keyboard arrival: a hand means a pointer. Once playing,
 * the first press, scroll or key ends it in that event, through `live`, and a
 * scene that stops being ready ends it too; otherwise the frame loop that
 * plays it calls `end` once it has put the view back, so the demo runs on one
 * clock.
 *
 * Under `mode: 'whileEnabled'`, for an authoring preview, the line stays
 * while `enabled` holds whatever the visitor does (a press still stops the
 * hand), and turning `enabled` off and on shows it, and the hand, again.
 *
 * Held here, in the viewer, rather than in the hint: the overlay that draws it
 * is torn down while the canvas is lost, and a hint that remounted would show
 * twice in one page view.
 */
export function useInteractionHint({
	enabled,
	ready,
	container,
	demo,
	mode = 'once'
}: {
	enabled: boolean
	ready: boolean
	container: HTMLElement | null
	/** Whether the scene can show the hand: it turns, and not by itself. */
	demo: boolean
	/** `once`, as a visitor gets it, or `whileEnabled`, for an authoring preview. */
	mode?: 'once' | 'whileEnabled'
}): {
	visible: boolean
	input: InteractionInput
	demo: {
		playing: boolean
		live: RefObject<boolean>
		/** True once the visitor's own press, scroll or key stopped it. */
		visitorActed: RefObject<boolean>
		end: () => void
	}
} {
	const [input, setInput] = useState<InteractionInput>('mouse')
	const [phase, setPhase] = useState<'waiting' | 'shown' | 'done'>('waiting')
	const [demoPhase, setDemoPhase] = useState<DemoPhase>('pending')
	const live = useRef(false)
	const visitorActed = useRef(false)

	useEffect(() => {
		if (phase === 'waiting' && enabled && ready) {
			setInput(pointerInput())
			setPhase('shown')
		} else if (phase === 'shown' && !enabled) {
			live.current = false
			if (mode === 'whileEnabled') {
				// Off for now: the next time it is on, it starts over.
				visitorActed.current = false
				setDemoPhase('pending')
				setPhase('waiting')
			} else {
				// Withdrawn by the host: gone, not paused.
				setPhase('done')
			}
		}
	}, [enabled, mode, phase, ready])

	useEffect(() => {
		if (phase !== 'shown' || !container) return
		const dismiss = () => {
			visitorActed.current = true
			live.current = false
			if (mode === 'whileEnabled') setDemoPhase('over')
			else setPhase('done')
		}
		const handleFocus = () => {
			if (container.matches(':focus-visible')) setInput('keys')
		}
		// Capture, so the demo stops before the controls take the press.
		container.addEventListener('pointerdown', dismiss, { capture: true })
		container.addEventListener('wheel', dismiss, {
			capture: true,
			passive: true
		})
		container.addEventListener('keydown', dismiss, { capture: true })
		container.addEventListener('focus', handleFocus)
		return () => {
			container.removeEventListener('pointerdown', dismiss, { capture: true })
			container.removeEventListener('wheel', dismiss, { capture: true })
			container.removeEventListener('keydown', dismiss, { capture: true })
			container.removeEventListener('focus', handleFocus)
		}
	}, [container, mode, phase])

	useEffect(() => {
		if (phase !== 'shown' || demoPhase === 'over') return
		if (demoPhase === 'playing') {
			// A new model, or the canvas lost: its framing owns the camera now.
			if (!ready) {
				live.current = false
				setDemoPhase('over')
			}
			// Otherwise it plays out and puts the view back, even if a keyboard
			// arrival or the host changes what the next one would be.
			return
		}
		if (!demo || input === 'keys') {
			setDemoPhase('over')
			return
		}
		const timer = setTimeout(() => {
			live.current = true
			setDemoPhase('playing')
		}, DEMO_DELAY_MS)
		return () => clearTimeout(timer)
	}, [demo, demoPhase, input, phase, ready])

	const end = useCallback(() => {
		live.current = false
		setDemoPhase('over')
	}, [])

	const visible = phase === 'shown' && enabled
	return {
		visible,
		input,
		demo: {
			playing: visible && demoPhase === 'playing',
			live,
			visitorActed,
			end
		}
	}
}
