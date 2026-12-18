import { atom } from 'jotai'
import { useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import { withModelCameras } from '../../lib/domain/scene/scene-model-cameras'
import {
	lastSavedSettingsAtom,
	modelCamerasAtom
} from '../../lib/stores/publisher-config-store'
import { amendSceneHistoryAtom } from '../../lib/stores/scene-history-store'

import type { ModelCamera } from '@vctrl/viewer'

/**
 * Adds the reported model cameras to a scene never saved: an upload's first
 * open. A saved scene already holds whatever the author kept of them, so it
 * is left alone, and a camera they deleted does not come back.
 *
 * An amendment rather than a step: the cameras arrive with the model, so undo
 * does not take them away. Safe to run again: `withModelCameras` adds each
 * camera once.
 */
const applyModelCamerasAtom = atom(null, (get, set) => {
	if (get(lastSavedSettingsAtom)) return
	const cameras = get(modelCamerasAtom)
	if (!cameras.some((camera) => !('skipped' in camera))) return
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
			setModelCameras(cameras)
			apply()
		},
		[apply, setModelCameras]
	)
}

export { applyModelCamerasAtom }
