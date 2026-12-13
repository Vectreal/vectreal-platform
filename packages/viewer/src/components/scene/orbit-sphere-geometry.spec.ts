import { orbitAnchor } from '@vctrl/core/scene-camera'
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { FULL_SPHERE } from './camera-handles-geometry'
import {
	caughtDetent,
	orbitArcPaths,
	orbitGuidePaths,
	pointOnSphere
} from './orbit-sphere-geometry'

const center = new Vector3(1, 2, 3)

describe('orbitGuidePaths', () => {
	it('is the whole level circle at the knob’s height and the whole arc at its turn', () => {
		const range = { lowest: -30, highest: 80 }
		const { turn, height } = orbitGuidePaths(center, 4, 0.7, 25, range)
		const anchors = (path: Vector3[]) =>
			path.map((point) => orbitAnchor(point, center))
		for (const anchor of anchors(turn)) {
			expect(anchor.distance).toBeCloseTo(4)
			expect(anchor.elevation).toBeCloseTo(25)
		}
		// All the way round: it closes on itself.
		expect(turn[0].distanceTo(turn[turn.length - 1])).toBeCloseTo(0)
		const climb = anchors(height)
		for (const anchor of climb) {
			expect(anchor.distance).toBeCloseTo(4)
			expect(anchor.azimuth).toBeCloseTo(0.7)
		}
		expect(climb[0].elevation).toBeCloseTo(-30)
		expect(climb[climb.length - 1].elevation).toBeCloseTo(80)
	})
})

describe('pointOnSphere', () => {
	it('stands where `orbitAnchor` reads it back', () => {
		const point = pointOnSphere(center, 4, 0.7, 25)
		const anchor = orbitAnchor(point, center)
		expect(anchor.distance).toBeCloseTo(4)
		expect(anchor.azimuth).toBeCloseTo(0.7)
		expect(anchor.elevation).toBeCloseTo(25)
	})
})

describe('orbitArcPaths', () => {
	const azimuth = 0.5
	const at = (point: Vector3) => orbitAnchor(point, center)

	it('starts two arcs at the knob along its turn and two along its height', () => {
		const knob = pointOnSphere(center, 2, azimuth, 20)
		const { turn, height } = orbitArcPaths(
			center,
			2,
			azimuth,
			20,
			30,
			FULL_SPHERE
		)
		const arcs = [...turn, ...height]
		expect(turn).toHaveLength(2)
		expect(height).toHaveLength(2)
		for (const arc of arcs) {
			expect(arc[0].distanceTo(knob)).toBeCloseTo(0)
			for (const point of arc) expect(point.distanceTo(center)).toBeCloseTo(2)
		}
		// Along the turn: the height stays.
		expect(at(arcs[0].at(-1)!).elevation).toBeCloseTo(20)
		expect(at(arcs[0].at(-1)!).azimuth).toBeGreaterThan(azimuth)
		expect(at(arcs[1].at(-1)!).azimuth).toBeLessThan(azimuth)
		// Along the height: the turn stays, `span` degrees each way.
		expect(at(arcs[2].at(-1)!).azimuth).toBeCloseTo(azimuth)
		expect(at(arcs[2].at(-1)!).elevation).toBeCloseTo(50)
		expect(at(arcs[3].at(-1)!).elevation).toBeCloseTo(-10)
	})

	it('covers `span` of the sphere along the turn at any height', () => {
		const level = orbitArcPaths(center, 2, azimuth, 0, 30, FULL_SPHERE).turn[0]
		const raised = orbitArcPaths(center, 2, azimuth, 60, 30, FULL_SPHERE)
			.turn[0]
		const angle = (arc: Vector3[]) =>
			arc[0].clone().sub(center).angleTo(arc.at(-1)!.clone().sub(center))
		expect(angle(raised)).toBeCloseTo(angle(level), 1)
	})

	it('stops the height arcs at the range, and leaves out one already there', () => {
		const { turn, height } = orbitArcPaths(center, 2, azimuth, 0, 30, {
			lowest: 0,
			highest: 90
		})
		expect(height).toHaveLength(1)
		expect(
			Math.min(
				...[...turn, ...height].flat().map((point) => at(point).elevation)
			)
		).toBeCloseTo(0)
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
