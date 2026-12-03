import { Spherical, Vector3 } from 'three'

import type { OrbitControlsInstance } from './viewer-keys'

type TurnControls = Pick<OrbitControlsInstance, 'object' | 'target' | 'update'>

const offset = new Vector3()
const spherical = new Spherical()

const azimuthOf = (controls: TurnControls) =>
	spherical.setFromVector3(
		offset.copy(controls.object.position).sub(controls.target)
	).theta

/** The short way between two angles, in radians. */
const angleBetween = (a: number, b: number) =>
	Math.atan2(Math.sin(a - b), Math.cos(a - b))

/** Where the camera stands around what it orbits, to hand to `movedSince`. */
export function cameraAzimuth(
	controls: Pick<OrbitControlsInstance, 'object' | 'target'>
): number {
	return azimuthOf(controls as TurnControls)
}

/**
 * Whether something other than the demo has turned the camera since it
 * stood at `azimuth`: a flight, a restored snapshot or a host command writes
 * a whole pose, which drops whatever the demo had added.
 */
export function movedSince(
	controls: Pick<OrbitControlsInstance, 'object' | 'target'>,
	azimuth: number
): boolean {
	return Math.abs(angleBetween(cameraAzimuth(controls), azimuth)) > 1e-4
}

/**
 * Turns the camera about what it orbits by `angle` radians, from wherever it
 * is now, and returns how far it really turned: `update` clamps to the orbit
 * limits, so near one the turn comes out shorter.
 *
 * Relative on purpose. The demo adds only its own step each frame, so a move
 * made by anything else meanwhile (a flight, a refit after a resize, a new
 * model's framing) is kept rather than written over, and summing what each
 * step really turned brings the demo's own share back to zero at the end.
 */
export function turnCamera(controls: TurnControls, angle: number): number {
	const before = azimuthOf(controls)
	spherical.theta = before - angle
	controls.object.position.setFromSpherical(spherical).add(controls.target)
	controls.update()
	// Across the ±π seam the difference wraps; the true step is the short way.
	return angleBetween(before, azimuthOf(controls))
}
