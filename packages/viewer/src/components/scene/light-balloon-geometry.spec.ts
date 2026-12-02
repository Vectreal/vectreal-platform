import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	balloonLines,
	BALLOON_RANGE,
	caughtPlace,
	latitudePoints,
	lightTurnAt,
	placeAngle,
	turnAtRay,
	turnGripPoints,
	wrapDegrees
} from './light-balloon-geometry'

const center = new Vector3(1, 2, 3)

describe('the balloon', () => {
	it('is a half sphere: three circles and eight meridians, none below its base', () => {
		const lines = balloonLines(center, 2)
		expect(lines).toHaveLength(3 + 8)
		for (const line of lines) {
			for (const point of line) {
				expect(point.distanceTo(center)).toBeCloseTo(2)
				expect(point.y).toBeGreaterThanOrEqual(center.y - 1e-9)
			}
		}
	})

	it('draws a circle at its height', () => {
		for (const point of latitudePoints(center, 2, 30)) {
			expect(point.y - center.y).toBeCloseTo(1)
		}
	})

	it('holds a studio light between level and just short of overhead', () => {
		expect(BALLOON_RANGE.lowest).toBe(0)
		expect(BALLOON_RANGE.highest).toBeLessThan(90)
	})
})

describe('caughtPlace', () => {
	const spot = { azimuth: 50, elevation: 20, name: 'Bright spot' }
	const setup = { azimuth: 120, elevation: 40, name: "Setup's place" }
	const places = [spot, setup]

	it('catches the nearest place within reach, and nothing out of it', () => {
		expect(
			caughtPlace({ azimuth: 52, elevation: 21 }, places, 5, 10, null)
		).toBe(spot)
		expect(
			caughtPlace({ azimuth: 80, elevation: 20 }, places, 5, 10, null)
		).toBeNull()
	})

	it('holds what it caught until pulled past the release', () => {
		// 7° off: out of reach to catch, within reach to hold.
		const near = { azimuth: 57, elevation: 20 }
		expect(placeAngle(near, spot)).toBeGreaterThan(5)
		expect(caughtPlace(near, places, 5, 10, null)).toBeNull()
		expect(caughtPlace(near, places, 5, 10, spot)).toBe(spot)
		// A copy, as a list rebuilt each move holds, is held as well.
		expect(caughtPlace(near, places, 5, 10, { ...spot })).toEqual(spot)
		expect(
			caughtPlace({ azimuth: 70, elevation: 20 }, places, 5, 10, spot)
		).toBeNull()
	})

	it('measures across the top, where turns crowd together', () => {
		// Near overhead, 180° of turn is a few degrees apart.
		expect(
			placeAngle({ azimuth: 0, elevation: 88 }, { azimuth: 180, elevation: 88 })
		).toBeCloseTo(4)
	})
})

describe('turnGripPoints', () => {
	it('puts the grips at the base ring’s left and right as the view sees it', () => {
		// Looking from +Z: left is -X, right is +X.
		const [left, right] = turnGripPoints(
			center,
			2,
			center.clone().add(new Vector3(0, 5, 10))
		)
		expect(left.toArray()).toEqual([center.x - 2, center.y, center.z])
		expect(right.toArray()).toEqual([center.x + 2, center.y, center.z])
	})

	it('follows the view round', () => {
		// Looking from +X: left is +Z.
		const [left] = turnGripPoints(
			center,
			2,
			center.clone().add(new Vector3(9, 0, 0))
		)
		expect(left.x).toBeCloseTo(center.x)
		expect(left.z).toBeCloseTo(center.z + 2)
	})
})

describe('turnAtRay', () => {
	it('reads the turn where the pointer meets the base plane, as lights count it', () => {
		// Turn 0 is +Z and 90 is +X, as `lightDirection` has it.
		const down = (x: number, z: number) =>
			new Ray(
				new Vector3(center.x + x, center.y + 5, center.z + z),
				new Vector3(0, -1, 0)
			)
		expect(turnAtRay(down(0, 1), center)).toBeCloseTo(0)
		expect(turnAtRay(down(1, 0), center)).toBeCloseTo(90)
		expect(turnAtRay(down(-1, 0), center)).toBeCloseTo(-90)
	})
})

describe('lightTurnAt', () => {
	it('writes the light’s own Direction: the knob’s turn less the scene’s', () => {
		expect(lightTurnAt({ azimuth: 50, elevation: 30 }, 40, false, 15)).toEqual({
			azimuth: 10,
			elevation: 30
		})
		// Across the wrap.
		expect(lightTurnAt({ azimuth: -170, elevation: 5 }, 40, false, 15)).toEqual(
			{ azimuth: 150, elevation: 5 }
		)
	})

	it('steps the light’s own Height with Shift, within the balloon', () => {
		expect(
			lightTurnAt({ azimuth: 0, elevation: 37 }, 0, true, 15).elevation
		).toBe(30)
		expect(
			lightTurnAt({ azimuth: 0, elevation: 86 }, 0, true, 15).elevation
		).toBe(BALLOON_RANGE.highest)
	})

	it('steps the light’s own Direction with Shift, not the knob’s turn', () => {
		// The knob at 52° with the scene turned 40°: Direction 12° steps to 15°.
		expect(
			lightTurnAt({ azimuth: 52, elevation: 30 }, 40, true, 15).azimuth
		).toBe(15)
	})
})

describe('wrapDegrees', () => {
	it('wraps to [-180, 180)', () => {
		expect(wrapDegrees(190)).toBe(-170)
		expect(wrapDegrees(-190)).toBe(170)
		expect(wrapDegrees(180)).toBe(-180)
	})
})
