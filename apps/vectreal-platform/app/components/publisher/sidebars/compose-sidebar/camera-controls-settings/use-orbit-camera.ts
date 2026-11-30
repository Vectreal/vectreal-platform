import { useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import {
	cameraAtom,
	hotspotsAtom
} from '../../../../../lib/stores/scene-settings-store'
import { applyOrbitToCamera } from './camera-state'

import type { OrbitAnchor } from '@vctrl/core/scene-camera'

/**
 * Moves a camera to a place around the point it looks at: what the viewer's
 * in-scene camera handles report (`onShownCameraOrbit`). Written as the
 * Position controls write it (`applyOrbitToCamera`), so a drag and a slider
 * leave the camera the same, and the scene's undo takes one drag as one
 * step, as it does any pointer press.
 */
export function useOrbitCamera() {
	const setCamera = useSetAtom(cameraAtom)
	const hotspots = useAtomValue(hotspotsAtom)
	return useCallback(
		(cameraId: string, anchor: OrbitAnchor) =>
			setCamera((camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === cameraId
						? applyOrbitToCamera(entry, anchor, hotspots)
						: entry
				)
			})),
		[hotspots, setCamera]
	)
}
