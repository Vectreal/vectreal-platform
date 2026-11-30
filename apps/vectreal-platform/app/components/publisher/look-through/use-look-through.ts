import { useStore } from 'jotai/react'
import { useCallback } from 'react'
import { toast } from 'sonner'

import { resolveDefaultSceneCameraId } from '../../../lib/domain/scene/scene-camera'
import {
	capturedThumbnailFrameAtom,
	openComposeToolAtom,
	sceneMetaAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	leaveHotspotCameraViewAtom,
	lookThroughAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import { usePublisherViewerCapture } from '../publisher-viewer-capture-context'
import { useCaptureViewIntoCamera } from '../shell/use-opening-view'

import type { LookThrough } from '../../../lib/stores/scene-settings-store'
import type { CameraConfig } from '@vctrl/core'

/**
 * How Look through ends. Done and an implicit end (another tool, another
 * camera, Preview) both write the view into the camera; only the implicit one
 * says so, with a toast that can revert it, since the author did not choose
 * it. Cancel puts the camera back.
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

	/**
	 * Puts the camera's view back as it was: the pose and lens a capture
	 * writes, and with `constraints` the tilt it widened. Anything else edited
	 * meanwhile (its name, its limits) stays.
	 */
	const putBack = useCallback(
		(cameraId: string, before: CameraConfig, withConstraints = false) =>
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
								framingAspect: before.framingAspect,
								...(withConstraints && { constraints: before.constraints })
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

			if (how === 'cancel') {
				putBack(cameraId, before)
			} else {
				// The opening camera's thumbnail is written with it, so Revert puts
				// that back too.
				const isOpening =
					resolveDefaultSceneCameraId(store.get(cameraAtom).cameras) ===
					cameraId
				const thumbnailUrl = store.get(sceneMetaAtom).thumbnailUrl
				const capturedFrame = store.get(capturedThumbnailFrameAtom)
				const written = await captureViewInto(cameraId, { announce: false })
				if (!written) {
					toast.error('Could not capture the viewport.')
				} else if (how === 'implicit') {
					toast(`${cameraName(before)} camera updated`, {
						action: {
							label: 'Revert',
							onClick: () => {
								putBack(cameraId, before, true)
								if (!isOpening) return
								store.set(sceneMetaAtom, (previous) => ({
									...previous,
									thumbnailUrl
								}))
								store.set(capturedThumbnailFrameAtom, capturedFrame)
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
		[captureViewInto, putBack, restoreSceneCameraSnapshot, store]
	)

	return { enter, finish }
}
