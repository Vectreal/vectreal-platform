import { orbitAnchor } from '@vctrl/core/scene-camera'
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { FULL_SPHERE } from './camera-handles-geometry'
import {
	caughtDetent,
	caughtPlace,
	placeAngle,
	orbitSphereLines,
	orbitTrailPoints,
	pointOnSphere,
	turnArcPoints
} from './orbit-sphere-geometry'

const center = new Vector3(1, 2, 3)

describe('pointOnSphere', () => {
	it('stands where `orbitAnchor` reads it back', () => {
		const point = pointOnSphere(center, 4, 0.7, 25)
		const anchor = orbitAnchor(point, center)
		expect(anchor.distance).toBeCloseTo(4)
		expect(anchor.azimuth).toBeCloseTo(0.7)
		expect(anchor.elevation).toBeCloseTo(25)
	})
})

describe('orbitSphereLines', () => {
	it('draws the equator and two meridians at the radius', () => {
		const lines = orbitSphereLines(center, 2)
		expect(lines).toHaveLength(3)
		for (const point of lines.flat()) {
			expect(point.distanceTo(center)).toBeCloseTo(2)
		}
		expect(Math.min(...lines[1].map((point) => point.y))).toBeCloseTo(0)
	})

	it('keeps a dome above the center’s level', () => {
		const lines = orbitSphereLines(center, 2, { dome: true })
		for (const point of lines.flat()) {
			expect(point.y).toBeGreaterThanOrEqual(center.y - 1e-9)
		}
		expect(Math.max(...lines[1].map((point) => point.y))).toBeCloseTo(4)
	})
})

describe('turnArcPoints', () => {
	it('runs over the heights the range allows, at one turn', () => {
		const arc = turnArcPoints(center, 2, 0.5, { lowest: 0, highest: 90 })
		const heights = arc.map((point) => orbitAnchor(point, center).elevation)
		expect(Math.min(...heights)).toBeCloseTo(0)
		expect(Math.max(...heights)).toBeCloseTo(90)
		expect(orbitAnchor(arc[10], center).azimuth).toBeCloseTo(0.5)
	})

	it('stops short of the poles on a whole sphere', () => {
		const arc = turnArcPoints(center, 2, 0, FULL_SPHERE)
		expect(orbitAnchor(arc[0], center).elevation).toBeCloseTo(-89)
		expect(orbitAnchor(arc.at(-1)!, center).elevation).toBeCloseTo(89)
	})
})

describe('orbitTrailPoints', () => {
	it('runs over the sphere from where the drag started to where it is', () => {
		const from = pointOnSphere(center, 2, 0, 0)
		const to = pointOnSphere(center, 2, Math.PI / 2, 0)
		const trail = orbitTrailPoints(center, from, to)
		expect(trail[0].distanceTo(from)).toBeCloseTo(0)
		expect(trail.at(-1)!.distanceTo(to)).toBeCloseTo(0)
		for (const point of trail) {
			expect(point.distanceTo(center)).toBeCloseTo(2)
		}
	})
})

describe('caughtDetent', () => {
	it('catches within reach of a place', () => {
		expect(caughtDetent(3, [0], 5, 10, null)).toBe(0)
		expect(caughtDetent(6, [0], 5, 10, null)).toBeNull()
	})

	it('holds what it caught until pulled past the release', () => {
		expect(caughtDetent(8, [0], 5, 10, 0)).toBe(0)
		expect(caughtDetent(11, [0], 5, 10, 0)).toBeNull()
	})

	it('catches on the nearest place', () => {
		// Both in reach; the nearer wins, whichever comes first.
		expect(caughtDetent(4, [0, 6], 5, 10, null)).toBe(6)
	})
})

describe('placeAngle', () => {
	const deg = Math.PI / 180
	it('measures along the sphere, so turn counts for less near the pole', () => {
		expect(
			placeAngle(
				{ azimuth: 0, elevation: 0 },
				{ azimuth: 10 * deg, elevation: 0 }
			)
		).toBeCloseTo(10, 6)
		expect(
			placeAngle(
				{ azimuth: 0, elevation: 80 },
				{ azimuth: 10 * deg, elevation: 80 }
			)
		).toBeLessThan(2)
		expect(
			placeAngle({ azimuth: 0, elevation: 10 }, { azimuth: 0, elevation: 25 })
		).toBeCloseTo(15, 6)
	})
})

describe('caughtPlace', () => {
	const deg = Math.PI / 180
	const places = [
		{ azimuth: 0, elevation: 20 },
		{ azimuth: 90 * deg, elevation: 20 }
	]
	it('catches the nearest place within reach, and none beyond it', () => {
		expect(
			caughtPlace({ azimuth: 2 * deg, elevation: 21 }, places, 5, 10, null)
		).toBe(0)
		expect(
			caughtPlace({ azimuth: 88 * deg, elevation: 20 }, places, 5, 10, null)
		).toBe(1)
		expect(
			caughtPlace({ azimuth: 45 * deg, elevation: 20 }, places, 5, 10, null)
		).toBeNull()
	})
	it('holds a caught place until the knob is past the release', () => {
		const at = { azimuth: 0, elevation: 27 }
		expect(caughtPlace(at, places, 5, 10, null)).toBeNull()
		expect(caughtPlace(at, places, 5, 10, 0)).toBe(0)
		expect(
			caughtPlace({ azimuth: 0, elevation: 31 }, places, 5, 10, 0)
		).toBeNull()
	})
})
