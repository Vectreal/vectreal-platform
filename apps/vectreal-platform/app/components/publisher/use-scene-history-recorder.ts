import { useStore } from 'jotai/react'
import { useCallback, useEffect } from 'react'

import {
	capturedThumbnailFrameAtom,
	sceneMetaAtom
} from '../../lib/stores/publisher-config-store'
import {
	pendingSceneEditsAtom,
	recordSceneChangeAtom,
	resetSceneHistoryAtom,
	sceneHistoryAtom
} from '../../lib/stores/scene-history-store'
import { sceneViewerSettingsAtom } from '../../lib/stores/scene-settings-store'

/** Marks Undo and Redo, whose presses the recorder does not count. */
export const SCENE_HISTORY_CONTROL = 'data-scene-history-control'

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

		const onPointerDown = (event: PointerEvent) => {
			// Pressing Undo or Redo is not an edit, and must not cut off the one a
			// panel still holds back, which it settles first.
			if (
				event.target instanceof Element &&
				event.target.closest(`[${SCENE_HISTORY_CONTROL}]`)
			) {
				return
			}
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

		const pending = store.get(pendingSceneEditsAtom)
		pending.record = () => {
			if (scheduled) flush()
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
			pending.record = null
		}
	}, [store])
}

/**
 * Holds `flush` out for undo and redo to call first: for an edit a panel
 * keeps back before it reaches the settings. `flush` writes it now, if any.
 */
export function usePendingSceneEdit(flush: () => void) {
	const store = useStore()
	useEffect(() => {
		const { drafts } = store.get(pendingSceneEditsAtom)
		drafts.add(flush)
		return () => {
			drafts.delete(flush)
		}
	}, [store, flush])
}

/** Brings every held-back edit into the history, as its own step or the last. */
export function useSettlePendingSceneEdits() {
	const store = useStore()
	return useCallback(() => {
		const { drafts, record } = store.get(pendingSceneEditsAtom)
		for (const flush of drafts) flush()
		record?.()
	}, [store])
}
