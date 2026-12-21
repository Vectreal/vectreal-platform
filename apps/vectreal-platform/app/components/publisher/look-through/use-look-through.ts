import { useStore } from 'jotai/react'
import { useCallback } from 'react'
import { toast } from 'sonner'

import {
	openComposeToolAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import {
	sceneHistoryAtom,
	undoSceneEditAtom
} from '../../../lib/stores/scene-history-store'
import {
	cameraAtom,
	leaveHotspotCameraViewAtom,
	lookThroughAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import { usePublisherViewerCapture } from '../publisher-viewer-capture-context'
import { useCaptureViewIntoCamera } from '../shell/use-opening-view'
import { useSettlePendingSceneEdits } from '../use-scene-history-recorder'

import type { LookThrough } from '../../../lib/stores/scene-settings-store'
import type { CameraConfig } from '@vctrl/core'

/**
 * How Look through ends. Done and an implicit end (another tool, another
 * camera, Preview) both write the view into the camera, one undo step either
 * way, when the author moved it; only the implicit one says so, with a toast that can undo it, since the
 * author did not choose it. Cancel puts the camera back.
 */
export type LookThroughEnd = 'done' | 'cancel' | 'implicit'

/** The Look through bar's Done button, which takes focus on entry. */
export const LOOK_THROUGH_DONE_ID = 'look-through-done'
/** The camera detail's Look through button, which gets focus back on leaving. */
export const LOOK_THROUGH_BUTTON_ID = 'look-through-button'

const cameraName = (entry: { name?: string }) => entry.name || 'Unnamed camera'

/**
 * Looking through a camera (`lookThroughAtom`): entering flies your view into
 * it, with its lens; leaving writes the view into it or puts it back, and
 * returns your view to where it was before.
 */
export function useLookThrough() {
	const store = useStore()
	const {
		requestSceneCameraSnapshot,
		restoreSceneCameraSnapshot,
		commandExecutor
	} = usePublisherViewerCapture()
	const captureViewInto = useCaptureViewIntoCamera()
	const settlePendingSceneEdits = useSettlePendingSceneEdits()

	/**
	 * Puts the camera's view back as it was on Cancel: the pose and lens.
	 * Anything else edited meanwhile (its name, its limits) stays.
	 */
	const putBack = useCallback(
		(cameraId: string, before: CameraConfig) =>
			store.set(cameraAtom, (previous) => ({
				...previous,
				cameras: previous.cameras?.map((entry) =>
					entry.cameraId === cameraId
						? {
								...entry,
								position: before.position,
								rotation: before.rotation,
								target: before.target,
								fov: before.fov,
								framingAspect: before.framingAspect
							}
						: entry
				)
			})),
		[store]
	)

	const enter = useCallback(
		async (cameraId: string) => {
			if (store.get(lookThroughAtom)) return
			const before = store
				.get(cameraAtom)
				.cameras?.find((entry) => entry.cameraId === cameraId)
			if (!before) return
			const returnView = await requestSceneCameraSnapshot()
			store.set(lookThroughAtom, {
				cameraId,
				before,
				returnView,
				returnViewCameraId: store.get(viewCameraIdAtom),
				returnViewMoved: store.get(viewMovedAtom)
			})
			// The view is on its way into the camera: only a move from here on
			// changes its shot (`finish`).
			store.set(viewMovedAtom, false)
			commandExecutor.current?.execute({ type: 'activate_camera', cameraId })
		},
		[commandExecutor, requestSceneCameraSnapshot, store]
	)

	/**
	 * Ends Look through, resolving to what it held, or null when it was not on.
	 * `keepView` leaves your view where it is for a caller that moves it next,
	 * and hands it the view to return to (Preview).
	 */
	const finish = useCallback(
		async (
			how: LookThroughEnd,
			{ keepView = false }: { keepView?: boolean } = {}
		): Promise<LookThrough | null> => {
			const state = store.get(lookThroughAtom)
			if (!state) return null
			// Claimed at once, so a second end arriving meanwhile does nothing.
			store.set(lookThroughAtom, null)
			const { cameraId, before } = state

			// Read before your view goes back, which sets it again. Not moved,
			// the view is the camera's own pose, or a flight still on its way
			// there: nothing to write, and writing it re-framed the camera at
			// whatever shape the stage had (`framingAspect`). A lens or other
			// setting changed here is already the camera's.
			const changedShot = store.get(viewMovedAtom)
			if (how === 'cancel') {
				putBack(cameraId, before)
			} else if (changedShot) {
				const latest = () => store.get(sceneHistoryAtom).past.at(-1)?.id
				const previous = latest()
				const written = await captureViewInto(cameraId, { announce: false })
				if (!written) {
					toast.error('Could not capture the viewport.')
				} else if (how === 'implicit') {
					// The write, with the widened tilt and an opening camera's
					// thumbnail, is recorded in the microtask that ran before this
					// await resumed. A capture that changed nothing made no step,
					// and then there is nothing for the toast to undo.
					const step = latest()
					const message = `${cameraName(before)} camera updated`
					if (step === previous) toast(message)
					else
						toast(message, {
							action: {
								label: 'Undo',
								onClick: () => {
									// Undo waits while a camera is looked through, as the
									// header's does: Cancel there would put this edit back.
									if (store.get(lookThroughAtom)) {
										toast('Leave Look through to undo it.')
										return
									}
									// A slider still settling is an edit made after it.
									settlePendingSceneEdits()
									if (latest() === step) store.set(undoSceneEditAtom)
									else
										toast('Edits came after it. Use Undo to step back to it.')
								}
							}
						})
				}
			}

			// Your view goes back to where it was before Look through.
			store.set(viewCameraIdAtom, state.returnViewCameraId)
			if (state.returnView && !keepView) {
				restoreSceneCameraSnapshot(state.returnView, () =>
					store.set(viewMovedAtom, state.returnViewMoved)
				)
			} else {
				store.set(viewMovedAtom, state.returnViewMoved)
			}
			// Left for another tool, where a hotspot's camera is no place to stand.
			if (store.get(openComposeToolAtom) !== 'camera-controls') {
				store.set(leaveHotspotCameraViewAtom)
			}
			if (how !== 'implicit') {
				requestAnimationFrame(() =>
					document.getElementById(LOOK_THROUGH_BUTTON_ID)?.focus()
				)
			}
			return state
		},
		[
			captureViewInto,
			putBack,
			restoreSceneCameraSnapshot,
			settlePendingSceneEdits,
			store
		]
	)

	return { enter, finish }
}
