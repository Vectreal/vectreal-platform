import { useSetAtom, useStore } from 'jotai/react'
import { useCallback } from 'react'

import { withModelCameras } from '../../lib/domain/scene/scene-model-cameras'
import {
	lastSavedSettingsAtom,
	skippedModelCamerasAtom
} from '../../lib/stores/publisher-config-store'
import { amendSceneHistoryAtom } from '../../lib/stores/scene-history-store'

import type { ModelCamera } from '@vctrl/viewer'

/**
 * Adds the cameras a model carries to a scene never saved, when the viewer
 * reports them: an upload's first open. A saved scene already holds whatever
 * the author kept of them, so it is left alone, and a camera they deleted does
 * not come back.
 *
 * An amendment rather than a step: the cameras arrive with the model, so undo
 * does not take them away, and the scene opens with them already there.
 */
export function useModelCameraImport() {
	const store = useStore()
	const amend = useSetAtom(amendSceneHistoryAtom)
	const setSkipped = useSetAtom(skippedModelCamerasAtom)

	return useCallback(
		(cameras: ModelCamera[]) => {
			setSkipped(cameras.filter((camera) => 'skipped' in camera))
			if (store.get(lastSavedSettingsAtom)) return
			amend((settings) => ({
				...settings,
				camera: withModelCameras(settings.camera, cameras)
			}))
		},
		[amend, setSkipped, store]
	)
}
