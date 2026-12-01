import { orbitAnchor } from '@vctrl/core/scene-camera'
import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { reachAtRay, spotConeLines } from './local-light-handles-geometry'
import { pointOnSphere } from './orbit-sphere-geometry'

describe('reachAtRay', () => {
	const ray = new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1))

	it('reaches to where the pointer crosses the ring’s level', () => {
		// Seen from above at a slant: the near side of the ring, 2 out.
		const slant = new Ray(
			new Vector3(0, 5, 5),
			new Vector3(2, 0, 0).sub(new Vector3(0, 5, 5)).normalize()
		)
		expect(reachAtRay(slant, new Vector3(0, 0, 0))).toBeCloseTo(2)
	})

	it('reaches as far as the pointer passes the light, seen level', () => {
		expect(reachAtRay(ray, new Vector3(3, 4, 0))).toBeCloseTo(5)
		expect(
			reachAtRay(
				new Ray(new Vector3(0, 0, 5), new Vector3(0, -0.05, -1).normalize()),
				new Vector3(3, 0, 0)
			)
		).toBeLessThan(4)
	})
})

describe('spotConeLines', () => {
	it('draws a rim as wide as the beam and four lines to it', () => {
		const lines = spotConeLines(
			new Vector3(0, 2, 0),
			new Vector3(0, 0, 0),
			90,
			1
		)
		expect(lines).toHaveLength(5)
		const [rim] = lines
		for (const point of rim) {
			expect(point.y).toBeCloseTo(1)
			expect(Math.hypot(point.x, point.z)).toBeCloseTo(1)
		}
	})

	it('draws nothing for a spot aimed at itself', () => {
		const at = new Vector3(1, 1, 1)
		expect(spotConeLines(at, at.clone(), 45, 1)).toEqual([])
	})
})

describe('a light’s place on its orbit', () => {
	it('is where it was, read as turn, height and distance and written back', () => {
		// What a knob drag stores: the anchor it reads, put back as a point.
		const center = new Vector3(0.2, 0.5, -0.3)
		for (const point of [
			new Vector3(1, 2, 3),
			new Vector3(-2, -0.5, 0.4),
			new Vector3(0.2, 0.5, 2)
		]) {
			const { distance, azimuth, elevation } = orbitAnchor(point, center)
			const back = pointOnSphere(center, distance, azimuth, elevation)
			expect(back.distanceTo(point)).toBeLessThan(1e-9)
		}
	})
})
