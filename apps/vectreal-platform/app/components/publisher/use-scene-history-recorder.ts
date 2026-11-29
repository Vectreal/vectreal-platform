import { useStore } from 'jotai/react'
import { useEffect } from 'react'

import {
	capturedThumbnailFrameAtom,
	sceneMetaAtom
} from '../../lib/stores/publisher-config-store'
import {
	recordSceneChangeAtom,
	resetSceneHistoryAtom,
	sceneHistoryAtom
} from '../../lib/stores/scene-history-store'
import { sceneViewerSettingsAtom } from '../../lib/stores/scene-settings-store'

/** Whether keys typed here belong to the element rather than the Publisher. */
export function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false
	if (target.isContentEditable) return true
	if (target instanceof HTMLTextAreaElement) return true
	if (target instanceof HTMLSelectElement) return true
	if (target instanceof HTMLInputElement) {
		return ![
			'button',
			'checkbox',
			'radio',
			'range',
			'reset',
			'submit'
		].includes(target.type)
	}
	return false
}

/**
 * Records the Publisher's undo steps by watching the saved settings, so no
 * writer has to remember to.
 *
 * Changes are taken in once per microtask, so a click that writes several
 * settings at once is one step. What else makes one step - a drag, a field
 * visit - is decided by `recordSceneChange` from what this tracks: pointer
 * presses (and Enter or Space outside a field, the keyboard's press) and the
 * field with focus.
 */
export function useSceneHistoryRecorder() {
	const store = useStore()

	useEffect(() => {
		// Mounted after the scene was put on screen: that scene is where the
		// history starts.
		if (store.get(sceneHistoryAtom).present === null) {
			store.set(resetSceneHistoryAtom)
		}

		let gesture = 0
		let isPointerDown = false
		let releasedAt: null | number = null
		let scheduled = false

		const onPointerDown = () => {
			gesture += 1
			isPointerDown = true
			releasedAt = null
		}
		const onPointerUp = () => {
			isPointerDown = false
			releasedAt = performance.now()
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (
				(event.key === 'Enter' || event.key === ' ') &&
				!isEditableTarget(event.target)
			) {
				gesture += 1
				releasedAt = null
			}
		}

		const flush = () => {
			scheduled = false
			const focused = document.activeElement
			store.set(recordSceneChangeAtom, {
				gesture,
				isPointerDown,
				releasedAt,
				field: isEditableTarget(focused) ? focused : null,
				now: performance.now()
			})
		}
		const schedule = () => {
			if (scheduled) return
			scheduled = true
			queueMicrotask(flush)
		}

		window.addEventListener('pointerdown', onPointerDown, true)
		window.addEventListener('pointerup', onPointerUp, true)
		window.addEventListener('pointercancel', onPointerUp, true)
		window.addEventListener('keydown', onKeyDown, true)
		const unsubscribes = [
			store.sub(sceneViewerSettingsAtom, schedule),
			store.sub(sceneMetaAtom, schedule),
			store.sub(capturedThumbnailFrameAtom, schedule)
		]

		return () => {
			window.removeEventListener('pointerdown', onPointerDown, true)
			window.removeEventListener('pointerup', onPointerUp, true)
			window.removeEventListener('pointercancel', onPointerUp, true)
			window.removeEventListener('keydown', onKeyDown, true)
			for (const unsubscribe of unsubscribes) unsubscribe()
		}
	}, [store])
}
