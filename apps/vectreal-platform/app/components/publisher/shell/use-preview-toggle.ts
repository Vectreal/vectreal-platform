import { useSetAtom, useStore } from 'jotai/react'
import { useCallback } from 'react'

import {
	enterPreviewModeAtom,
	exitPreviewModeAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import { selectedCameraIdAtom } from '../../../lib/stores/scene-settings-store'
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
	const {
		requestSceneCameraSnapshot,
		restoreSceneCameraSnapshot,
		commandExecutor
	} = usePublisherViewerCapture()

	/**
	 * Preview opens on the opening camera. Selecting it flies there; when it
	 * was already selected, the selection does not change, so the view is sent
	 * there, out of wherever the author moved it and with the camera's lens.
	 */
	const enterPreview = useCallback(async () => {
		const view = await requestSceneCameraSnapshot()
		const selected = store.get(selectedCameraIdAtom)
		enter(view)
		const opening = store.get(selectedCameraIdAtom)
		if (opening === selected) {
			commandExecutor.current?.execute({
				type: 'activate_camera',
				cameraId: opening
			})
		}
	}, [commandExecutor, enter, requestSceneCameraSnapshot, store])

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
