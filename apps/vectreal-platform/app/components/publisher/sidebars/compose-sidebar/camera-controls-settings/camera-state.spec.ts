/**
 * The transition editor spreads the normalized transition into every edit, so
 * normalizing has to fill exactly what each type uses: a type change keeps
 * the timing the new type can use and defaults the rest.
 */
import { describe, expect, it } from 'vitest'

import { cameraOrbit } from '../../../../../lib/domain/scene/camera-limits'
import {
	applyOrbitToCamera,
	applySnapshotToCamera,
	normalizeTransition
} from './camera-state'

describe('normalizeTransition', () => {
	it('reads a scene with no transition as a smooth one-second Smart move', () => {
		expect(normalizeTransition(undefined)).toEqual({
			type: 'object_avoidance',
			duration: 1000,
			easing: 'ease_in_out'
		})
	})

	it('drops the path parameters a smart move saved before they lost meaning', () => {
		expect(
			normalizeTransition({
				type: 'object_avoidance',
				duration: 400,
				objectAvoidance: {
					clearance: 2,
					arcHeight: 2,
					samples: 24,
					tension: 0.5
				}
			})
		).toEqual({
			type: 'object_avoidance',
			duration: 400,
			easing: 'ease_in_out'
		})
	})

	it('keeps the timing when a smart move becomes linear', () => {
		const smart = normalizeTransition({
			type: 'object_avoidance',
			duration: 400,
			easing: 'ease_out'
		})

		expect(normalizeTransition({ ...smart, type: 'linear' })).toEqual({
			type: 'linear',
			duration: 400,
			easing: 'ease_out'
		})
	})

	it('keeps a stored linear move linear', () => {
		expect(normalizeTransition({ type: 'linear' })).toEqual({
			type: 'linear',
			duration: 1000,
			easing: 'ease_in_out'
		})
	})

	it('drops everything but the type for an instant cut', () => {
		expect(
			normalizeTransition({ type: 'none', duration: 400, easing: 'linear' })
		).toEqual({ type: 'none' })
	})
})

describe('applySnapshotToCamera', () => {
	it('widens a camera’s tilt range to the view it now holds', () => {
		const camera = applySnapshotToCamera(
			{
				cameraId: 'a',
				name: 'A',
				constraints: { tilt: { lowest: 0, highest: 85 } }
			},
			{
				position: [0, -5, 5],
				rotation: [0, 0, 0],
				target: [0, 0, 0],
				fov: 50,
				framingAspect: 16 / 9,
				viewportAspect: 16 / 9
			}
		)
		expect(camera.constraints?.tilt?.lowest).toBe(-45)
	})
})

describe('applyOrbitToCamera', () => {
	const camera = {
		cameraId: 'a',
		name: 'A',
		position: [0, 0, 4] as [number, number, number],
		target: [1, 0, 0] as [number, number, number],
		fov: 35,
		framingAspect: 1
	}

	it('moves the camera around the point it looks at, keeping its lens', () => {
		const moved = applyOrbitToCamera(camera, {
			distance: 2,
			azimuth: Math.PI / 2,
			elevation: 0
		})
		const [x, , z] = moved.position as number[]
		expect(x).toBeCloseTo(3)
		expect(z).toBeCloseTo(0)
		expect(moved.target).toEqual([1, 0, 0])
		expect(moved.fov).toBe(35)
		expect(moved.framingAspect).toBe(1)
		expect(cameraOrbit(moved)?.anchor.distance).toBeCloseTo(2)
	})

	it('widens the camera’s tilt range to the height it now stands at', () => {
		const moved = applyOrbitToCamera(
			{ ...camera, constraints: { tilt: { lowest: 0, highest: 30 } } },
			{ distance: 2, azimuth: 0, elevation: 60 }
		)
		expect(moved.constraints?.tilt?.highest).toBe(60)
	})

	it('leaves a camera with no position of its own as it is', () => {
		const poseless = { cameraId: 'b', name: 'B', fov: 50 }
		expect(
			applyOrbitToCamera(poseless, { distance: 2, azimuth: 0, elevation: 0 })
		).toBe(poseless)
	})
})
