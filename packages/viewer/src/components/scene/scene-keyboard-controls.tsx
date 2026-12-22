import { useThree } from '@react-three/fiber'
import { useEffect, type RefObject } from 'react'

import { prefersReducedMotion } from './reduced-motion'
import {
	applyViewerKey,
	type OrbitControlsInstance,
	type ViewerKeys
} from './viewer-keys'

/** Presses one key the viewer answers, as a button outside the canvas does. */
export type ViewerKeyPress = (key: string) => void

interface SceneKeyboardControlsProps {
	/** The viewer's own element, the one that takes focus. */
	container: HTMLElement | null
	keys: ViewerKeys
	onHome: () => void
	/** Filled with a press for the view buttons, which sit outside the canvas. */
	pressRef?: RefObject<ViewerKeyPress | null>
}

/**
 * Orbits, pans and zooms the camera from the keyboard, through the same
 * controls a pointer drives.
 *
 * Heard only while the viewer itself has focus: a key pressed on a hotspot or
 * the camera list inside it is theirs, and one pressed anywhere on the host
 * page never reaches this listener.
 *
 * Nothing moves while the controls themselves are off, `controlsTimeout`
 * included: they apply a damped turn only while enabled, so a turn made
 * before would land all at once when they come on.
 *
 * Under reduced motion a turn lands at once rather than gliding out through
 * the controls' damping.
 */
const SceneKeyboardControls = ({
	container,
	keys,
	onHome,
	pressRef
}: SceneKeyboardControlsProps) => {
	const controls = useThree(
		(state) => state.controls
	) as OrbitControlsInstance | null

	useEffect(() => {
		if (!container || !controls) return

		const apply = (press: Parameters<typeof applyViewerKey>[0]) => {
			if (!controls.enabled) return false
			const damping = controls.enableDamping
			if (prefersReducedMotion()) controls.enableDamping = false
			try {
				return applyViewerKey(press, controls, keys, onHome)
			} finally {
				controls.enableDamping = damping
			}
		}

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.target !== container || event.defaultPrevented) return
			if (apply(event)) event.preventDefault()
		}

		container.addEventListener('keydown', handleKeyDown)
		const press: ViewerKeyPress = (key) =>
			void apply({
				key,
				shiftKey: false,
				ctrlKey: false,
				metaKey: false,
				altKey: false
			})
		if (pressRef) pressRef.current = press
		return () => {
			container.removeEventListener('keydown', handleKeyDown)
			// Only its own: a remount may have handed the buttons a newer press.
			if (pressRef?.current === press) pressRef.current = null
		}
	}, [container, controls, keys, onHome, pressRef])

	return null
}

export default SceneKeyboardControls
