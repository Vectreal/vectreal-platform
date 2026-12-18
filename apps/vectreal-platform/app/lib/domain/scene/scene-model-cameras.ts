import {
	defaultCameraConstraints,
	type CameraConfig,
	type CameraProps
} from '@vctrl/core'

import type { ModelCamera } from '@vctrl/viewer'

const DEGREES = 180 / Math.PI

/**
 * The id a model's `index`-th camera is imported under. Derived from its place
 * in the glTF, not from a counter, so importing the same model again finds the
 * cameras it already added instead of adding them twice.
 */
export const modelCameraId = (index: number) => `model-camera-${index + 1}`

/**
 * `camera` with the model's own cameras added as scene cameras, each standing
 * where the model's author placed it and looking at the model, with the limits
 * a camera the author adds gets. The scene keeps opening on its own framing:
 * the active camera is left as it is, for the author to change.
 */
export function withModelCameras(
	camera: CameraProps,
	modelCameras: readonly ModelCamera[]
): CameraProps {
	const existing = new Set(camera.cameras?.map((entry) => entry.cameraId))
	const added = modelCameras.flatMap((modelCamera, index): CameraConfig[] => {
		const cameraId = modelCameraId(index)
		if ('skipped' in modelCamera || existing.has(cameraId)) return []
		const [px, py, pz] = modelCamera.position
		const [tx, ty, tz] = modelCamera.target
		const elevation =
			Math.atan2(py - ty, Math.hypot(px - tx, pz - tz)) * DEGREES
		return [
			{
				cameraId,
				name: modelCamera.name,
				kind: 'scene',
				position: modelCamera.position,
				target: modelCamera.target,
				fov: modelCamera.fov,
				constraints: defaultCameraConstraints(elevation)
			}
		]
	})
	if (added.length === 0) return camera
	return { ...camera, cameras: [...(camera.cameras ?? []), ...added] }
}
