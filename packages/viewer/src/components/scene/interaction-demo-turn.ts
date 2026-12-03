import { Spherical, Vector3 } from 'three'

import type { OrbitControlsInstance } from './viewer-keys'

type TurnControls = Pick<OrbitControlsInstance, 'object' | 'target' | 'update'>

const offset = new Vector3()
const spherical = new Spherical()

const azimuthOf = (controls: TurnControls) =>
	spherical.setFromVector3(
		offset.copy(controls.object.position).sub(controls.target)
	).theta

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
	const turned = before - azimuthOf(controls)
	// Across the ±π seam the difference wraps; the true step is the short way.
	return Math.atan2(Math.sin(turned), Math.cos(turned))
}
