import {
	isCameraTransition,
	isSceneCamera,
	repairCameraEntry
} from '../camera-schema/camera-rules'

import type { CameraRepair } from '../camera-schema/camera-rules'
import type {
	CameraConfig,
	CameraProps,
	CameraTransitionConfig
} from '../types'

/*
  The one definition of a scene camera, owned by the camera schema beside the
  rest of its rules. Normalization, the viewer's opening camera and the
  platform's default-camera and embed rules all ask it, so they cannot drift
  apart on which camera a scene opens on.
*/
export { isSceneCamera }

/** Where a repair is reported when the caller names nowhere else. */
const warnOfRepairs = (repairs: CameraRepair[]) => {
	console.warn(
		`[vectreal] Repaired stored camera values that the viewer cannot use: ${repairs
			.map(({ cameraIndex, field }) =>
				cameraIndex === undefined ? field : `cameras[${cameraIndex}].${field}`
			)
			.join(', ')}`
	)
}

/**
 * The lens of a camera that stores none, in degrees: the default camera's,
 * and every other camera's without one of its own (`resolveCameraPose`).
 */
export const DEFAULT_CAMERA_FOV = 60

/** The camera a scene falls back to when it stores none. */
export const DEFAULT_CAMERA: CameraConfig = {
	cameraId: 'default',
	name: 'Default Camera',
	fov: DEFAULT_CAMERA_FOV,
	initial: true
}

/**
 * How a scene that stores no transition moves between cameras: Smart, over a
 * second, eased at both ends.
 *
 * Smart flies in orbit space and keeps `SMART_FLIGHT_CLEARANCE` outside the
 * model's bounding sphere, so a move between cameras on opposite sides turns
 * around the subject rather than passing through it, and the clearance scales
 * with the model. A scene that stores a transition keeps it.
 */
export const DEFAULT_SCENE_TRANSITION: Readonly<
	Required<Pick<CameraTransitionConfig, 'type' | 'duration' | 'easing'>>
> = {
	type: 'object_avoidance',
	duration: 1000,
	easing: 'ease_in_out'
}

/**
 * Normalizes the canonical camera payload and enforces implicit first-camera defaults.
 *
 * This helper:
 * 1. Finds the first scene camera (non-hotspot) and marks it as initial
 * 2. Resolves a stable `activeCameraId` that points to the first scene camera
 * 3. Fills missing camera ids/names
 * 4. Keeps `initial` flag aligned with the active camera
 * 5. Drops each stored value the viewer cannot use (`repairCameraEntry`:
 *    an fov outside (0, 180), a malformed `framingAspect` or legacy
 *    `transition`, or a `sceneTransition` the viewer cannot play), reporting
 *    each repair to `onRepair`, a console warning by default.
 *    A read repairs rather than refuses, so a published scene keeps opening
 *    and its next save passes the write schema.
 *
 * The semantic is: the first scene camera is ALWAYS the default unless explicitly
 * reordered by the user (moving a camera to the front via the pin action).
 */
export function normalizeCameraSettings(
	camera?: CameraProps,
	{
		onRepair = warnOfRepairs
	}: { onRepair?: (repairs: CameraRepair[]) => void } = {}
): CameraProps | undefined {
	if (!camera?.cameras || camera.cameras.length === 0) {
		return camera
	}

	const repairs: CameraRepair[] = []
	const normalizedCameras = camera.cameras.map((stored, index) => {
		// Dropped rather than fixed up: an absent value has a defined meaning in
		// the viewer, a malformed one does not.
		const { entry, repairs: dropped } = repairCameraEntry(
			stored as typeof stored & Record<string, unknown>,
			index
		)
		repairs.push(...dropped)
		return {
			...entry,
			cameraId: entry.cameraId || `camera-${index + 1}`,
			name: entry.name || `Camera ${index + 1}`
		}
	})
	// Saves stored a falsy one as sent before the write schema refused it.
	const { sceneTransition, ...rest } = camera
	const keepsSceneTransition =
		sceneTransition === undefined || isCameraTransition(sceneTransition)
	if (!keepsSceneTransition) repairs.push({ field: 'sceneTransition' })
	if (repairs.length > 0) onRepair(repairs)
	const repaired = keepsSceneTransition ? camera : rest

	// Find the first scene camera (non-hotspot)
	const firstSceneCameraId = normalizedCameras.find(isSceneCamera)?.cameraId

	if (!firstSceneCameraId) {
		return { ...repaired, cameras: normalizedCameras }
	}

	return {
		...repaired,
		// Always set activeCameraId to the first scene camera (implicit default)
		activeCameraId: firstSceneCameraId,
		cameras: normalizedCameras.map((entry) => ({
			...entry,
			// Mark first scene camera as initial; all others as non-initial
			initial: entry.cameraId === firstSceneCameraId
		}))
	}
}
