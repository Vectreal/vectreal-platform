import { orbitAnchor } from '@vctrl/core/scene-camera'
import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	floorPointAtRay,
	floorUnder,
	reachAtRay,
	slidOnFloor,
	spotConeLines
} from './local-light-handles-geometry'
import { pointOnSphere } from './orbit-sphere-geometry'

describe('floorPointAtRay', () => {
	it('slides the lamp to where the pointer crosses its own height', () => {
		// From 5 up and 5 back, looking down at 45°: crosses height 1 at z = 1.
		const ray = new Ray(
			new Vector3(0, 5, 5),
			new Vector3(0, -1, -1).normalize()
		)
		const point = floorPointAtRay(ray, 1)
		expect(point?.y).toBeCloseTo(1)
		expect(point?.z).toBeCloseTo(1)
	})

	it('holds the lamp for a view level with its height', () => {
		const ray = new Ray(new Vector3(0, 1, 5), new Vector3(0, 0, -1))
		expect(floorPointAtRay(ray, 1)).toBeNull()
	})
})

describe('floorUnder', () => {
	it('is the ground under a lamp above it, however little', () => {
		expect(floorUnder(2, 0, 0.1)).toBe(0)
		expect(floorUnder(0.01, 0, 0.1)).toBe(0)
	})

	it('sits just under a lamp at or below the ground, so it has a height', () => {
		expect(floorUnder(0, 0, 0.1)).toBeCloseTo(-0.1)
		expect(floorUnder(-1, 0, 0.1)).toBeCloseTo(-1.1)
	})
})

describe('slidOnFloor', () => {
	const center = new Vector3(0, 0, 0)

	it('keeps the offset the lamp was picked up by, at its own height', () => {
		const next = slidOnFloor(
			new Vector3(1, 2, 0),
			new Vector3(0.1, 0, -0.2),
			center,
			4,
			2
		)
		expect(next.toArray()).toEqual([1.1, 2, -0.2])
	})

	it('stops at the farthest it may go from the model, across the floor', () => {
		const next = slidOnFloor(
			new Vector3(10, 5, 0),
			new Vector3(0, 0, 0),
			center,
			4,
			5
		)
		expect(next.x).toBeCloseTo(4)
		expect(next.y).toBe(5)
		expect(next.z).toBeCloseTo(0)
	})
})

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
