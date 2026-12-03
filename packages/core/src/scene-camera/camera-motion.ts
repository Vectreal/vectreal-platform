import type { CameraConfig, ControlsProps } from '../types/scene-types'

/** What a camera lets the view do by itself and on a double-click. */
export interface CameraMotion {
	autoRotate: boolean
	focusOnDoubleClick: boolean
}

/**
 * The camera's own choice, or the scene-wide one for a camera that has none.
 * Every camera saved before these were per camera has none, so it moves as
 * the scene did. Orbit limits are not applied here: the viewer stops a camera
 * limited in orbit from turning, whatever this says.
 */
export function resolveCameraMotion(
	camera: Pick<CameraConfig, 'autoRotate' | 'focusOnDoubleClick'> | undefined,
	controls: Pick<ControlsProps, 'autoRotate' | 'focusOnDoubleClick'> | undefined
): CameraMotion {
	return {
		autoRotate: camera?.autoRotate ?? controls?.autoRotate === true,
		focusOnDoubleClick:
			camera?.focusOnDoubleClick ?? controls?.focusOnDoubleClick === true
	}
}
