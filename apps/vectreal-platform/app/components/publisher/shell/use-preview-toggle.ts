import { useSetAtom, useStore } from 'jotai/react'
import { useCallback } from 'react'

import {
	enterPreviewModeAtom,
	exitPreviewModeAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import { viewCameraIdAtom } from '../../../lib/stores/scene-settings-store'
import { useLookThrough } from '../look-through/use-look-through'
import { usePublisherViewerCapture } from '../publisher-viewer-capture-context'

/**
 * Entering and leaving preview, with the editor's view kept across it: the
 * view is read before preview flies to the opening camera, and put back
 * exactly on exit rather than on the selected camera's saved pose.
 */
export function usePreviewToggle() {
	const enter = useSetAtom(enterPreviewModeAtom)
	const exit = useSetAtom(exitPreviewModeAtom)
	const setViewMoved = useSetAtom(viewMovedAtom)
	const store = useStore()
	const { finish: finishLookThrough } = useLookThrough()
	const {
		requestSceneCameraSnapshot,
		restoreSceneCameraSnapshot,
		commandExecutor
	} = usePublisherViewerCapture()

	/**
	 * Preview opens on the opening camera. Handing your view that camera flies
	 * there; when your view was already on it, nothing changes, so the view is
	 * sent there, out of wherever the author moved it and with its lens.
	 */
	const enterPreview = useCallback(async () => {
		const before = store.get(viewCameraIdAtom)
		// Looking through a camera ends first, writing the view into it. Preview
		// hands back your view from before it, which is not on screen yet, so
		// it is taken from Look through rather than read.
		const lookedThrough = await finishLookThrough('implicit', {
			keepView: true
		})
		const view = lookedThrough
			? lookedThrough.returnView
			: await requestSceneCameraSnapshot()
		enter(view)
		const opening = store.get(viewCameraIdAtom)
		if (opening === before) {
			commandExecutor.current?.execute({
				type: 'activate_camera',
				cameraId: opening
			})
		}
	}, [
		commandExecutor,
		enter,
		finishLookThrough,
		requestSceneCameraSnapshot,
		store
	])

	const exitPreview = useCallback(() => {
		const returned = exit()
		if (!returned) return
		const { view, viewMoved } = returned
		// The viewer puts it back on its next frame, after the selection moving
		// back and the editor's controls have landed. That arrival ends a moved
		// view, so whether this one had moved is set again once it is back, and
		// a moved view takes its own lens again.
		restoreSceneCameraSnapshot(view, () => setViewMoved(viewMoved))
	}, [exit, restoreSceneCameraSnapshot, setViewMoved])

	return { enterPreview, exitPreview }
}
