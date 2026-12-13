/**
 * The transition editor spreads the normalized transition into every edit, so
 * normalizing has to fill exactly what each type uses: a type change keeps
 * the timing the new type can use and defaults the rest.
 */
import { Object3D, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { cameraOrbit } from '../../../../../lib/domain/scene/camera-limits'
import {
	applyAimToCamera,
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

	it('keeps the camera’s own narrow screens choice, not the view’s', () => {
		const view = {
			position: [0, 0, 5] as [number, number, number],
			rotation: [0, 0, 0] as [number, number, number],
			target: [0, 0, 0] as [number, number, number],
			fov: 50,
			framingAspect: 0.5,
			viewportAspect: 0.5,
			// Stored as shown: it comes back the same under any choice.
			narrowScreens: 'keep' as const
		}
		expect(
			applySnapshotToCamera({ cameraId: 'a', name: 'A' }, view)
		).not.toHaveProperty('narrowScreens')
		expect(
			applySnapshotToCamera(
				{ cameraId: 'a', name: 'A', narrowScreens: 'widen' },
				view
			).narrowScreens
		).toBe('widen')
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

	it('keeps a hotspot camera following its hotspot: a position only', () => {
		const hotspotCamera = {
			cameraId: 'cam',
			name: 'Cam',
			kind: 'hotspot' as const,
			position: [0, 0, 3] as [number, number, number]
		}
		const moved = applyOrbitToCamera(
			hotspotCamera,
			{ distance: 1, azimuth: 0, elevation: 0 },
			[{ id: 'h', linkedCameraId: 'cam', worldPosition: [0, 0, 1] } as never]
		)
		const [x, y, z] = moved.position as number[]
		expect([x, y, z].map((axis) => axis.toFixed(6))).toEqual(
			[0, 0, 2].map((axis) => axis.toFixed(6))
		)
		expect(moved.target).toBeUndefined()
		expect(moved.rotation).toBeUndefined()
	})

	it('widens nothing on a turn at the height the tilt range already ends at', () => {
		const atThirty = applyOrbitToCamera(
			{ ...camera, constraints: { tilt: { lowest: 0, highest: 30 } } },
			{ distance: 2, azimuth: 0, elevation: 30 }
		)
		const orbit = cameraOrbit(atThirty)
		const turned = applyOrbitToCamera(atThirty, {
			...orbit!.anchor,
			azimuth: 0.3
		})
		expect(turned.constraints?.tilt?.highest).toBe(30)
	})

	it('leaves a camera with no position of its own as it is', () => {
		const poseless = { cameraId: 'b', name: 'B', fov: 50 }
		expect(
			applyOrbitToCamera(poseless, { distance: 2, azimuth: 0, elevation: 0 })
		).toBe(poseless)
	})
})

describe('applyAimToCamera', () => {
	const camera = {
		cameraId: 'a',
		name: 'A',
		position: [0, 0, 4] as [number, number, number],
		target: [0, 0, 0] as [number, number, number],
		fov: 35
	}

	it('aims at the point and moves with it, keeping its angles and distance', () => {
		const aimed = applyAimToCamera(camera, [1, 2, 0])
		expect(aimed.target).toEqual([1, 2, 0])
		const [x, y, z] = aimed.position as number[]
		expect([x, y, z].map((axis) => axis.toFixed(6))).toEqual(
			[1, 2, 4].map((axis) => axis.toFixed(6))
		)
		expect(aimed.fov).toBe(35)
		expect(aimed.rotation).toBeUndefined()
	})

	it('turns a stored rotation to look at the new point', () => {
		// Stored looking somewhere else, so only a rewrite looks at the point.
		const aimed = applyAimToCamera(
			{ ...camera, rotation: [0, 1, 0] },
			[1, 0, 0]
		)
		const viewer = new Object3D()
		viewer.position.fromArray(aimed.position as number[])
		viewer.rotation.fromArray(aimed.rotation as [number, number, number])
		const forward = new Vector3(0, 0, -1).applyQuaternion(viewer.quaternion)
		const toTarget = new Vector3(1, 0, 0).sub(viewer.position).normalize()
		expect(forward.dot(toTarget)).toBeCloseTo(1)
	})

	it('lets a hotspot camera aimed back at its hotspot follow it again', () => {
		const hotspots = [
			{ id: 'h', linkedCameraId: 'cam', worldPosition: [0, 0, 1] } as never
		]
		const hotspotCamera = {
			cameraId: 'cam',
			name: 'Cam',
			kind: 'hotspot' as const,
			position: [0, 0, 3] as [number, number, number]
		}
		const elsewhere = applyAimToCamera(hotspotCamera, [1, 0, 1], hotspots)
		expect(elsewhere.target).toEqual([1, 0, 1])

		const back = applyAimToCamera(elsewhere, [0, 0, 1], hotspots)
		expect(back.target).toBeUndefined()
		const [x, y, z] = back.position as number[]
		expect([x, y, z].map((axis) => axis.toFixed(6))).toEqual(
			[0, 0, 3].map((axis) => axis.toFixed(6))
		)
	})

	it('leaves a camera without an aim of its own as it is', () => {
		const unaimed = {
			cameraId: 'b',
			name: 'B',
			position: [0, 0, 2] as [number, number, number]
		}
		expect(applyAimToCamera(unaimed, [1, 1, 1])).toBe(unaimed)
	})
})
