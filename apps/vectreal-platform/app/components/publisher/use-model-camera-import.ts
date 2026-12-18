import { atom } from 'jotai'
import { useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import { withModelCameras } from '../../lib/domain/scene/scene-model-cameras'
import { modelCamerasAtom } from '../../lib/stores/publisher-config-store'
import { amendSceneHistoryAtom } from '../../lib/stores/scene-history-store'

import type { ModelCamera } from '@vctrl/viewer'

/**
 * Adds the reported cameras to the new scene of an upload, once both have
 * arrived, in either order (see `modelCamerasAtom`).
 *
 * An amendment rather than a step: the cameras arrive with the model, so undo
 * does not take them away.
 */
const applyModelCamerasAtom = atom(null, (get, set) => {
	const { cameras, import: phase, reported } = get(modelCamerasAtom)
	// The first report from the upload's model settles it, cameras or none:
	// a later report is another model's.
	if (phase !== 'ready' || !reported) return
	set(modelCamerasAtom, { cameras, reported, import: 'done' })
	set(amendSceneHistoryAtom, (settings) => ({
		...settings,
		camera: withModelCameras(settings.camera, cameras)
	}))
})

/** For the viewer's `onModelCameras`: keeps the report and applies it. */
export function useModelCameraImport() {
	const setModelCameras = useSetAtom(modelCamerasAtom)
	const apply = useSetAtom(applyModelCamerasAtom)
	return useCallback(
		(cameras: ModelCamera[]) => {
			setModelCameras((previous) => ({ ...previous, cameras, reported: true }))
			apply()
		},
		[apply, setModelCameras]
	)
}

export { applyModelCamerasAtom }
