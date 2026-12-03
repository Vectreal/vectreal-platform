/**
 * The demo turns the camera relative to where it is, so another move made
 * meanwhile is kept, and reports what the controls really allowed, so its
 * own share comes back to zero inside an orbit limit.
 */
import { PerspectiveCamera, Spherical, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { cameraAzimuth, movedSince, turnCamera } from './interaction-demo-turn'

function rig(limit = Infinity) {
	const object = new PerspectiveCamera()
	object.position.set(0, 0, 10)
	const target = new Vector3()
	const update = () => {
		// Like OrbitControls: clamp the azimuth to ±limit about the target.
		const s = new Spherical().setFromVector3(
			object.position.clone().sub(target)
		)
		s.theta = Math.max(-limit, Math.min(limit, s.theta))
		object.position.setFromSpherical(s).add(target)
		return true
	}
	return { object, target, update }
}

const azimuth = (controls: ReturnType<typeof rig>) =>
	new Spherical().setFromVector3(
		controls.object.position.clone().sub(controls.target)
	).theta

describe('turnCamera', () => {
	it('turns by the angle asked, keeping the distance', () => {
		const controls = rig()
		expect(turnCamera(controls, 0.2)).toBeCloseTo(0.2)
		expect(azimuth(controls)).toBeCloseTo(-0.2)
		expect(controls.object.position.length()).toBeCloseTo(10)
	})

	it('keeps a change of distance made by something else between steps', () => {
		const controls = rig()
		turnCamera(controls, 0.2)
		// A flight or refit moves the camera closer meanwhile.
		controls.object.position.multiplyScalar(0.5)
		turnCamera(controls, -0.2)
		expect(azimuth(controls)).toBeCloseTo(0)
		expect(controls.object.position.length()).toBeCloseTo(5)
	})

	it('reports the shorter turn an orbit limit allows, so the way back ends where it began', () => {
		const controls = rig(0.1)
		let turnedBy = 0
		turnedBy += turnCamera(controls, 0.24)
		expect(turnedBy).toBeCloseTo(0.1)
		turnedBy += turnCamera(controls, -turnedBy)
		expect(turnedBy).toBeCloseTo(0)
		expect(azimuth(controls)).toBeCloseTo(0)
	})
})

describe('movedSince', () => {
	it('sees a whole pose written by something else, as a flight writes one', () => {
		const controls = rig()
		turnCamera(controls, 0.2)
		const leftAt = cameraAzimuth(controls)
		expect(movedSince(controls, leftAt)).toBe(false)
		// A flight lands the camera somewhere else around the target.
		controls.object.position.setFromSpherical(new Spherical(10, Math.PI / 2, 1))
		expect(movedSince(controls, leftAt)).toBe(true)
	})

	it('ignores a change of distance alone', () => {
		const controls = rig()
		const leftAt = cameraAzimuth(controls)
		controls.object.position.multiplyScalar(0.5)
		expect(movedSince(controls, leftAt)).toBe(false)
	})

	it('measures the short way across the seam', () => {
		const controls = rig()
		controls.object.position.setFromSpherical(
			new Spherical(10, Math.PI / 2, Math.PI - 1e-6)
		)
		const leftAt = cameraAzimuth(controls)
		controls.object.position.setFromSpherical(
			new Spherical(10, Math.PI / 2, -Math.PI + 1e-6)
		)
		expect(movedSince(controls, leftAt)).toBe(false)
	})
})
