import { useAtom, useStore } from 'jotai/react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { lightingAtom } from '../../../../../lib/stores/scene-settings-store'
import { usePendingSceneEdit } from '../../../use-scene-history-recorder'

import type { LightingSettings } from '@vctrl/core'

type Edit = (lighting: LightingSettings) => LightingSettings

/**
 * The lighting as the panel shows it, and its edits on their way to the scene.
 *
 * A click (a switch, a setup) reaches the scene at once. A drag reaches it
 * once per frame, with the last edit of that frame: a slider moves more often
 * than the screen draws, and every write renders the scene again. The ground
 * shadow follows each one (the viewer's bake draws a live shadow until the
 * lighting holds still), and the history makes the drag one undo step
 * however often it writes.
 */
export function useLightingDraft() {
	const store = useStore()
	const [lighting, setLighting] = useAtom(lightingAtom)
	const [draft, setDraft] = useState(lighting)
	const latest = useRef(lighting)
	// What this panel last wrote, to tell its own write coming back from
	// someone else's (an undo, a setup in another panel).
	const written = useRef(lighting)
	// The frame the drag's last edit reaches the scene in.
	const pending = useRef<number | null>(null)

	/**
	 * Takes in a write someone else made since this panel's last (an undo, a
	 * setup in another panel), read from the store rather than from this
	 * render, which may not have caught up yet. True when there was one: it
	 * wins over an edit the panel made from the lighting before it, and the
	 * next edit goes on from it. The panel's own write coming back is not one,
	 * so a drag already an edit ahead of it keeps that edit.
	 */
	const rebase = useCallback(() => {
		const current = store.get(lightingAtom)
		if (current === written.current) return false
		written.current = current
		latest.current = current
		return true
	}, [store])

	useEffect(() => {
		if (rebase()) setDraft(latest.current)
	}, [lighting, rebase])

	const write = useCallback(
		(next: LightingSettings) => {
			written.current = next
			setLighting(next)
		},
		[setLighting]
	)

	const flush = useCallback(() => {
		if (pending.current === null) return
		cancelAnimationFrame(pending.current)
		pending.current = null
		if (!rebase()) write(latest.current)
	}, [rebase, write])

	// Leaving the panel mid-drag keeps the last value rather than dropping it.
	useEffect(() => flush, [flush])
	// So does an undo, which takes back the drag rather than the step before.
	usePendingSceneEdit(flush)

	const apply = useCallback(
		(edit: Edit, settle: 'now' | 'frame') => {
			// From the latest edit, not this render's draft: two edits can land
			// before the panel renders again.
			rebase()
			const next = edit(latest.current)
			latest.current = next
			setDraft(next)
			if (settle === 'now') {
				if (pending.current !== null) cancelAnimationFrame(pending.current)
				pending.current = null
				write(next)
			} else {
				pending.current ??= requestAnimationFrame(() => {
					pending.current = null
					if (rebase()) setDraft(latest.current)
					else write(latest.current)
				})
			}
		},
		[rebase, write]
	)

	/** For a click: reaches the scene at once. */
	const commit = useCallback((edit: Edit) => apply(edit, 'now'), [apply])
	/** For a drag: reaches the scene on the next frame. */
	const preview = useCallback((edit: Edit) => apply(edit, 'frame'), [apply])

	return { lighting: draft, commit, preview }
}
