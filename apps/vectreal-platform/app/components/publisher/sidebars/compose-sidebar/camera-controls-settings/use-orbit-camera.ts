import { useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import {
	cameraAtom,
	hotspotsAtom
} from '../../../../../lib/stores/scene-settings-store'
import { applyAimToCamera, applyOrbitToCamera } from './camera-state'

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

/**
 * Aims a camera at a point, moving it with the point so its angles and
 * distance stay: what the viewer's look-at handle reports
 * (`onShownCameraAim`). Written as Looks at writes it (`applyAimToCamera`),
 * so a hotspot camera dragged off its hotspot stops following it, and one
 * dragged back onto it follows it again.
 */
export function useAimCamera() {
	const setCamera = useSetAtom(cameraAtom)
	const hotspots = useAtomValue(hotspotsAtom)
	return useCallback(
		(cameraId: string, target: [number, number, number]) =>
			setCamera((camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === cameraId
						? applyAimToCamera(entry, target, hotspots)
						: entry
				)
			})),
		[hotspots, setCamera]
	)
}
