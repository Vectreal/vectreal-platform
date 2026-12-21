/**
 * A camera inside the model (an interior shot) keeps its place on a narrower
 * viewport and widens its lens to show the width it framed; one outside backs
 * off as before. Backing an interior camera off put it through the car's rear
 * window on a phone.
 */
import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { keepsOutside, resolveCameraPose } from './camera-pose'
import { DEFAULT_CAMERA_FOV } from './camera-settings'
import {
	CameraFraming,
	fittedFov,
	isInteriorPosition,
	MAX_WIDENED_FOV,
	widenedFov
} from './viewport-framing'

import type { CameraConfig } from '../types'

const DEG = Math.PI / 180
const PHONE = 9 / 19.5
const DESKTOP = 16 / 9
/** A car-sized box. */
const car = new Box3(new Vector3(-2, 0, -1), new Vector3(2, 1.5, 1))
const live = {
	position: new Vector3(0, 2, 10),
	target: new Vector3()
}
const inside: CameraConfig = {
	cameraId: 'driver',
	name: 'Driver',
	position: [0.3, 1.1, 0.2],
	target: [0.3, 1, -1],
	fov: 60,
	framingAspect: DESKTOP
}
const outside: CameraConfig = {
	cameraId: 'hero',
	name: 'Hero',
	position: [0, 1, 6],
	target: [0, 0.5, 0],
	fov: 40,
	framingAspect: DESKTOP
}
/** The horizontal angle a vertical lens shows at an aspect, in degrees. */
const across = (fov: number, aspect: number) =>
	(2 * Math.atan(Math.tan((fov * DEG) / 2) * aspect)) / DEG

describe('widenedFov', () => {
	it('keeps the horizontal angle the camera framed', () => {
		// 40 degrees framed at 16:9 shown at 4:3: one third wider than tall.
		const fov = widenedFov(40, DESKTOP / (4 / 3))
		expect(across(fov, 4 / 3)).toBeCloseTo(across(40, DESKTOP))
	})

	it('leaves the lens alone on a viewport as wide or wider', () => {
		expect(widenedFov(60, 1)).toBe(60)
		expect(widenedFov(60, 0.5)).toBe(60)
	})

	it('stops at the cap, past which the sides are cropped', () => {
		// 60 degrees at 16:9 on an upright phone would need about 131.
		expect(widenedFov(60, DESKTOP / PHONE)).toBe(MAX_WIDENED_FOV)
		expect(across(MAX_WIDENED_FOV, PHONE)).toBeCloseTo(66.8, 1)
	})

	it('never narrows a lens already wider than the cap', () => {
		expect(widenedFov(115, 1.5)).toBe(115)
	})
})

describe('isInteriorPosition', () => {
	it('is true only inside the model’s box itself', () => {
		expect(isInteriorPosition(new Vector3(0, 1, 0), car)).toBe(true)
		expect(isInteriorPosition(new Vector3(0, 1, 1.01), car)).toBe(false)
		expect(isInteriorPosition(new Vector3(), new Box3())).toBe(false)
	})
})

describe('resolveCameraPose on a narrower viewport', () => {
	it('keeps a camera inside the model where it was and widens its lens', () => {
		const pose = resolveCameraPose([inside], 'driver', {
			...live,
			viewportAspect: 4 / 3,
			modelBounds: car
		})

		expect(pose.position.toArray()).toEqual([0.3, 1.1, 0.2])
		expect(pose.fov).toBeCloseTo(widenedFov(60, DESKTOP / (4 / 3)))
		expect(pose.framing).toEqual({
			aspect: DESKTOP,
			scale: 1,
			lens: { fov: 60, scale: DESKTOP / (4 / 3) }
		})
	})

	it('still backs a camera outside the model off', () => {
		const pose = resolveCameraPose([outside], 'hero', {
			...live,
			viewportAspect: 4 / 3,
			modelBounds: car
		})

		expect(pose.fov).toBe(40)
		expect(pose.framing?.lens).toBeUndefined()
		expect(pose.framing?.scale).toBeCloseTo(DESKTOP / (4 / 3))
		expect(pose.position.distanceTo(pose.target)).toBeCloseTo(
			new Vector3(0, 1, 6).distanceTo(new Vector3(0, 0.5, 0)) *
				(DESKTOP / (4 / 3))
		)
	})

	it('backs every camera off without the model’s bounds, as before', () => {
		const pose = resolveCameraPose([inside], 'driver', {
			...live,
			viewportAspect: 4 / 3
		})
		expect(pose.fov).toBe(60)
		expect(pose.framing?.lens).toBeUndefined()
		expect(pose.framing?.scale).toBeCloseTo(DESKTOP / (4 / 3))
	})

	it('widens the default lens for an interior camera with none of its own', () => {
		const { fov: _fov, ...lensless } = inside
		const pose = resolveCameraPose([lensless], 'driver', {
			...live,
			viewportAspect: 4 / 3,
			modelBounds: car
		})
		expect(pose.position.toArray()).toEqual([0.3, 1.1, 0.2])
		expect(pose.framing?.lens).toEqual({
			fov: DEFAULT_CAMERA_FOV,
			scale: DESKTOP / (4 / 3)
		})
		expect(pose.fov).toBeCloseTo(
			widenedFov(DEFAULT_CAMERA_FOV, DESKTOP / (4 / 3))
		)
		// And keeps its place on a resize: a back-off went through the model.
		const framing = new CameraFraming(4 / 3)
		framing.show(pose.framing)
		const view = { position: pose.position, target: pose.target, fov: pose.fov }
		framing.refit(PHONE, view)
		expect(view.position.toArray()).toEqual([0.3, 1.1, 0.2])
	})
})

describe("a camera's own narrowScreens", () => {
	const on = (camera: CameraConfig, aspect: number) =>
		resolveCameraPose([camera], camera.cameraId, {
			...live,
			viewportAspect: aspect,
			modelBounds: car
		})
	const offset = (pose: ReturnType<typeof on>) =>
		pose.position.distanceTo(pose.target)
	const storedOffset = (camera: CameraConfig) =>
		new Vector3(...(camera.position as [number, number, number])).distanceTo(
			new Vector3(...(camera.target as [number, number, number]))
		)

	it('moves back on request, inside the model too', () => {
		const pose = on({ ...inside, narrowScreens: 'move-back' }, 4 / 3)
		expect(pose.fov).toBe(60)
		expect(offset(pose)).toBeCloseTo(storedOffset(inside) * (DESKTOP / (4 / 3)))
		expect(pose.framing?.lens).toBeUndefined()
	})

	it('widens on request, outside the model too', () => {
		const pose = on({ ...outside, narrowScreens: 'widen' }, 4 / 3)
		expect(offset(pose)).toBeCloseTo(storedOffset(outside))
		expect(pose.fov).toBeCloseTo(widenedFov(40, DESKTOP / (4 / 3)))
	})

	it('keeps the stored pose exactly, through any resize', () => {
		for (const camera of [inside, outside]) {
			const pose = on({ ...camera, narrowScreens: 'keep' }, PHONE)
			expect(offset(pose)).toBeCloseTo(storedOffset(camera))
			expect(pose.fov).toBe(camera.fov)
			const framing = new CameraFraming(PHONE)
			framing.show(pose.framing)
			const view = {
				position: pose.position,
				target: pose.target,
				fov: pose.fov
			}
			expect(framing.refit(0.3, view)).toBe(false)
			expect(
				framing.distanceLimits({ minDistance: 1, maxDistance: 5 })
			).toEqual({ minDistance: 1, maxDistance: 5 })
		}
	})

	const stored = (camera: CameraConfig, aspect: number) => {
		const pose = on(camera, aspect)
		const framing = new CameraFraming(aspect)
		framing.show(pose.framing)
		return framing.storedPose(
			pose.position,
			pose.target,
			pose.fov,
			aspect,
			null,
			car
		)
	}

	it('stores a view its own choice fitted as shown, whatever the choice', () => {
		for (const [camera, aspect] of [
			[{ ...inside, narrowScreens: 'move-back' }, 4 / 3],
			[{ ...outside, narrowScreens: 'widen' }, 4 / 3],
			[{ ...outside, narrowScreens: 'keep' }, PHONE]
		] as const) {
			const pose = on(camera, aspect)
			const saved = stored(camera, aspect)
			expect(saved.position.toArray()).toEqual(pose.position.toArray())
			expect(saved.fov).toBe(pose.fov)
			expect(saved.framingAspect).toBe(aspect)
			expect(saved.insideModel).toBe(true)
			// With the choice, so the view put back fits as the camera did.
			expect(saved.narrowScreens).toBe(camera.narrowScreens)

			// Back in any camera, whatever it chose, it shows as saved there,
			// so saving it again changes nothing.
			for (const narrowScreens of [
				undefined,
				'move-back',
				'widen',
				'keep'
			] as const) {
				const again = on(
					{
						...camera,
						narrowScreens,
						position: saved.position.toArray(),
						fov: saved.fov,
						framingAspect: saved.framingAspect
					},
					aspect
				)
				again.position
					.toArray()
					.forEach((value, k) =>
						expect(value).toBeCloseTo(pose.position.getComponent(k))
					)
				expect(again.fov).toBeCloseTo(pose.fov)
			}
		}
	})

	const backedOff = (framing: CameraFraming) => {
		// Outside the car, backed off by a narrower viewport: stored by
		// position, the fit would come off (z 3).
		const view = {
			position: new Vector3(0, 0.5, 3),
			target: new Vector3(0, 0.5, 0),
			fov: 40
		}
		framing.refit(PHONE, view)
		framing.refit(PHONE / 1.5, view)
		return framing.storedPose(
			view.position,
			view.target,
			view.fov,
			PHONE / 1.5,
			null,
			car
		)
	}

	it('carries no choice for a fit the camera’s place made', () => {
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: PHONE, scale: 1 })
		expect(backedOff(framing).narrowScreens).toBeUndefined()
	})

	it('carries no choice part-way to a camera that made none, as on landing', () => {
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: PHONE, scale: 1, chosen: 'widen' })
		framing.fly({ aspect: PHONE, scale: 1 })
		framing.show(null, 0.5)
		const stored = backedOff(framing)
		expect(stored.narrowScreens).toBeUndefined()
		// Stored by position, as the camera it was flying to stores it.
		expect(stored.position.z).toBeCloseTo(3)
	})

	it('carries the destination’s choice through an interrupted flight', () => {
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: PHONE, scale: 1, chosen: 'widen' })
		framing.fly({ aspect: PHONE, scale: 1, chosen: 'keep' })
		framing.show(null, 0.5)
		expect(backedOff(framing).narrowScreens).toBe('keep')
	})

	it('stays chosen when a refit gives it the viewport’s aspect', () => {
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: Number.NaN, scale: 1, chosen: 'move-back' })
		expect(backedOff(framing).position.z).toBeCloseTo(4.5)
	})

	it('stays chosen through a flight interrupted on its way to a chosen fit', () => {
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: PHONE, scale: 1 })
		framing.fly({ aspect: PHONE, scale: 1, chosen: 'move-back' })
		framing.show(null, 0.5)
		expect(backedOff(framing).position.z).toBeCloseTo(4.5)
	})

	it('stays fixed when a refit gives it the viewport’s aspect', () => {
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: Number.NaN, scale: 1, fixed: true, chosen: 'keep' })
		const view = {
			position: new Vector3(0, 0, 5),
			target: new Vector3(),
			fov: 40
		}
		framing.refit(PHONE, view)
		expect(framing.refit(0.3, view)).toBe(false)
		expect(view.position.toArray()).toEqual([0, 0, 5])
	})

	it('is automatic when absent or unknown', () => {
		const unknown = {
			...outside,
			narrowScreens: 'stretch'
		} as unknown as CameraConfig
		expect(on(unknown, 4 / 3).framing?.scale).toBeCloseTo(DESKTOP / (4 / 3))
		expect(on(inside, 4 / 3).framing?.lens).toBeDefined()
	})
})

describe('CameraFraming with a widened lens', () => {
	const shown = (aspect: number) => {
		const pose = resolveCameraPose([inside], 'driver', {
			...live,
			viewportAspect: aspect,
			modelBounds: car
		})
		const framing = new CameraFraming(aspect)
		framing.show(pose.framing)
		return { framing, pose }
	}

	it('refits the lens, not the distance, and keeps the host’s distances', () => {
		const { framing, pose } = shown(DESKTOP)
		const view = { position: pose.position, target: pose.target, fov: pose.fov }

		expect(framing.refit(4 / 3, view)).toBe(true)
		expect(view.position.toArray()).toEqual([0.3, 1.1, 0.2])
		expect(view.fov).toBeCloseTo(widenedFov(60, DESKTOP / (4 / 3)))
		expect(framing.distanceLimits({ minDistance: 1, maxDistance: 5 })).toEqual({
			minDistance: 1,
			maxDistance: 5
		})

		// And back: the camera's own lens on the viewport it was framed at.
		expect(framing.refit(DESKTOP, view)).toBe(true)
		expect(view.fov).toBe(60)
	})

	it('leaves a lens something else set alone, and stores it as shown', () => {
		const { framing, pose } = shown(4 / 3)
		// The editor's own lens for a view moved off its camera.
		const view = { position: pose.position, target: pose.target, fov: 50 }

		expect(framing.refit(1, view)).toBe(false)
		expect(view.fov).toBe(50)
		const stored = framing.storedPose(
			view.position,
			view.target,
			50,
			1,
			null,
			car
		)
		expect(stored.fov).toBe(50)
		expect(stored.framingAspect).toBe(1)
		expect(stored.insideModel).toBe(true)
		expect(stored.position.distanceTo(new Vector3(0.3, 1.1, 0.2))).toBeCloseTo(
			0
		)
	})

	it('stores a widened view as the camera’s own lens and the width it shows', () => {
		const { framing, pose } = shown(4 / 3)
		const stored = framing.storedPose(
			pose.position,
			pose.target,
			pose.fov,
			4 / 3,
			null,
			car
		)
		expect(stored.insideModel).toBe(true)

		expect(stored.fov).toBe(60)
		expect(stored.framingAspect).toBeCloseTo(DESKTOP)
		expect(stored.position.toArray()).toEqual([0.3, 1.1, 0.2])
	})

	it('stores a view past the cap at the narrower width it really shows', () => {
		const { framing, pose } = shown(PHONE)
		expect(pose.fov).toBe(MAX_WIDENED_FOV)
		const stored = framing.storedPose(
			pose.position,
			pose.target,
			pose.fov,
			PHONE,
			null,
			car
		)

		expect(stored.fov).toBe(60)
		// Shown again anywhere, it frames what the phone showed.
		expect(
			across(widenedFov(60, stored.framingAspect / PHONE), PHONE)
		).toBeCloseTo(across(MAX_WIDENED_FOV, PHONE))
		expect(stored.framingAspect).toBeLessThan(DESKTOP)
	})

	it('refits both ends of a flight, each with its own lens', () => {
		const framing = new CameraFraming(DESKTOP)
		const from = resolveCameraPose([inside], 'driver', {
			...live,
			viewportAspect: DESKTOP,
			modelBounds: car
		})
		framing.show(from.framing)
		// A flight from the interior with no fit of its own: the copy must not
		// share the view's lens, or the refit would widen one end only.
		framing.fly(null)
		const ends = {
			from: { position: from.position.clone(), target: from.target, fov: 60 },
			to: { position: from.position.clone(), target: from.target, fov: 60 }
		}

		expect(framing.refit(4 / 3, null, ends)).toBe(true)
		const wide = widenedFov(60, DESKTOP / (4 / 3))
		expect(ends.from.fov).toBeCloseTo(wide)
		expect(ends.to.fov).toBeCloseTo(wide)

		framing.land()
		expect(framing.view.lens && fittedFov(framing.view.lens)).toBeCloseTo(wide)
	})

	it('does not back off a camera interrupted mid-flight from the interior', () => {
		// From inside (lens fit, distance 1) toward a camera outside framed
		// at the live aspect: the blend has no distance fit to apply later.
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: DESKTOP, scale: 1, lens: { fov: 60, scale: 1 } })
		framing.fly({ aspect: PHONE, scale: 1 })
		framing.show(null, 0.5)
		const view = {
			position: new Vector3(0, 1, 3),
			target: new Vector3(),
			fov: 80
		}

		// A resize of a tenth of a percent moves it by that much, not by the
		// 16:9 camera's whole fit.
		framing.refit(PHONE * 0.999, view)
		expect(view.position.length()).toBeCloseTo(Math.hypot(1, 3) / 0.999)
	})
})

describe('storedPose stores a view the way resolveCameraPose shows it again', () => {
	const roundTrip = (
		stored: { position: Vector3; fov: number; framingAspect: number },
		target: Vector3,
		aspect: number
	) =>
		resolveCameraPose(
			[
				{
					cameraId: 'saved',
					name: 'Saved',
					position: stored.position.toArray(),
					target: target.toArray(),
					fov: stored.fov,
					framingAspect: stored.framingAspect
				}
			],
			'saved',
			{ ...live, viewportAspect: aspect, modelBounds: car }
		)

	it('stores an interior camera orbited out of the model as an exterior pose', () => {
		// The guard leaves an interior camera free, so it can leave the box with
		// its widened lens; stored without a lens fit, it shows the same again.
		const framing = new CameraFraming(4 / 3)
		const wide = widenedFov(60, DESKTOP / (4 / 3))
		framing.show({
			aspect: DESKTOP,
			scale: 1,
			lens: { fov: 60, scale: DESKTOP / (4 / 3) }
		})
		const position = new Vector3(0, 1, 4)
		const target = new Vector3(0, 1, 0)
		const stored = framing.storedPose(position, target, wide, 4 / 3, null, car)

		expect(stored.insideModel).toBe(false)
		const shown = roundTrip(stored, target, 4 / 3)
		expect(shown.position.distanceTo(position)).toBeCloseTo(0)
		expect(shown.fov).toBeCloseTo(wide)
	})

	it('stores a view whose fit would come off into the model as it stands', () => {
		// An exterior fit of 3 about a target in the cabin: taking it off lands
		// inside the box, where nothing would back it off again.
		const framing = new CameraFraming(PHONE)
		framing.show({ aspect: 3 * PHONE, scale: 3 })
		const position = new Vector3(0, 1, 2.4)
		const target = new Vector3(0, 1, 0)
		const stored = framing.storedPose(position, target, 40, PHONE, null, car)

		expect(stored.insideModel).toBe(true)
		const shown = roundTrip(stored, target, PHONE)
		expect(shown.position.distanceTo(position)).toBeCloseTo(0)
		expect(shown.fov).toBeCloseTo(40)
	})

	it('round-trips a widened interior view on this viewport and the wider one', () => {
		const pose = resolveCameraPose([inside], 'driver', {
			...live,
			viewportAspect: 4 / 3,
			modelBounds: car
		})
		const framing = new CameraFraming(4 / 3)
		framing.show(pose.framing)
		const stored = framing.storedPose(
			pose.position,
			pose.target,
			pose.fov,
			4 / 3,
			null,
			car
		)

		expect(roundTrip(stored, pose.target, 4 / 3).fov).toBeCloseTo(pose.fov)
		expect(roundTrip(stored, pose.target, DESKTOP).fov).toBeCloseTo(60)
	})
})

describe('keepsOutside', () => {
	const at = (camera: CameraConfig) =>
		new Vector3(...(camera.position as [number, number, number]))

	it('keeps a camera saved outside the model out, and one inside free', () => {
		expect(keepsOutside(outside, at(outside), car)).toBe(true)
		expect(keepsOutside(inside, at(inside), car)).toBe(false)
		// No position of its own: outside, as before.
		expect(keepsOutside({ cameraId: 'free', name: 'Free' }, null, car)).toBe(
			true
		)
	})

	it("follows the camera's own choice wherever it stands", () => {
		expect(
			keepsOutside({ ...inside, keepOutside: true }, at(inside), car)
		).toBe(true)
		expect(
			keepsOutside({ ...outside, keepOutside: false }, at(outside), car)
		).toBe(false)
	})
})
