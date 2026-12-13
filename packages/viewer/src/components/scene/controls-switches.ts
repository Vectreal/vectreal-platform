/** Whether a visitor can zoom and pan. */
export interface ControlsSwitches {
	zoom: boolean
	pan: boolean
}

/**
 * The zoom and pan a visitor gets: the camera's own switches, with each one a
 * host set at runtime (`set_controls_options`, the embed's `setZoomEnabled`
 * and `setPanEnabled`) over it. A switch the host left out keeps the
 * camera's, so turning zoom off never turns pan back on.
 *
 * The one answer the pointer controls and the keyboard both read.
 */
export function controlsSwitches(
	camera: ControlsSwitches,
	override: { zoom?: boolean; pan?: boolean } | null
): ControlsSwitches {
	return {
		zoom: override?.zoom ?? camera.zoom,
		pan: override?.pan ?? camera.pan
	}
}
