/**
 * A view captured in the Publisher's phone frame keeps the camera's framing:
 * stored as taken, the phone's framing became the camera's, and a desktop then
 * showed the phone's backed-off distance.
 */
import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { reframedView, resolveCameraPose } from './camera-pose'
import {
	CameraFraming,
	LEGACY_FRAMING_ASPECT,
	MAX_FRAMING_SCALE,
	MAX_WIDENED_FOV
} from './viewport-framing'

import type { CameraConfig } from '../types'

const PHONE = 9 / 19.5
const DESKTOP = 1.9
const live = (viewportAspect: number, modelBounds?: Box3) => ({
	position: new Vector3(0, 0, 10),
	target: new Vector3(),
	fov: 50,
	viewportAspect,
	modelBounds
})
const camera: CameraConfig = {
	cameraId: 'a',
	name: 'A',
	position: [0, 0, 10],
	target: [0, 0, 0],
	fov: 50,
	framingAspect: DESKTOP
}

/** Your view in the phone frame, as a capture stores it. */
const takenOnPhone = (position: Vector3, fov = 50, bounds?: Box3) => {
	const framing = new CameraFraming(PHONE)
	const stored = framing.storedPose(
		position,
		new Vector3(),
		fov,
		PHONE,
		null,
		bounds
	)
	return {
		position: stored.position.toArray(),
		target: [0, 0, 0] as [number, number, number],
		fov: stored.fov,
		framingAspect: stored.framingAspect,
		viewportAspect: PHONE,
		insideModel: stored.insideModel
	}
}

const holding = (
	view: ReturnType<typeof takenOnPhone>,
	entry: CameraConfig = camera
): CameraConfig => ({
	...entry,
	position: view.position,
	target: view.target,
	fov: view.fov,
	framingAspect: view.framingAspect
})

describe('reframedView', () => {
	it('stored as taken, a phone capture shows the phone distance on desktop', () => {
		// The defect: the view the phone frame shows became the camera's.
		const view = takenOnPhone(new Vector3(0, 0, 30))
		expect(view.framingAspect).toBeCloseTo(PHONE)
		const onDesktop = resolveCameraPose([holding(view)], 'a', live(DESKTOP))
		expect(onDesktop.position.z).toBeCloseTo(30)
	})

	it('keeps the camera framing, showing on the phone what was taken there', () => {
		const view = reframedView(
			takenOnPhone(new Vector3(0, 0, 30)),
			camera,
			DESKTOP
		)
		expect(view.framingAspect).toBe(DESKTOP)
		const onPhone = resolveCameraPose([holding(view)], 'a', live(PHONE))
		expect(onPhone.position.z).toBeCloseTo(30)
		// And on desktop, the width taken on the phone, closer in, by the fit
		// the phone gets (capped at MAX_FRAMING_SCALE).
		const onDesktop = resolveCameraPose([holding(view)], 'a', live(DESKTOP))
		expect(onDesktop.position.z).toBeCloseTo(
			30 / Math.min(MAX_FRAMING_SCALE, DESKTOP / PHONE)
		)
	})

	it('takes the legacy aspect for a camera framed nowhere yet', () => {
		const { framingAspect: _, ...unframed } = camera
		const view = reframedView(
			takenOnPhone(new Vector3(0, 0, 30)),
			unframed,
			LEGACY_FRAMING_ASPECT
		)
		const onPhone = resolveCameraPose(
			[holding(view, unframed)],
			'a',
			live(PHONE)
		)
		expect(onPhone.position.z).toBeCloseTo(30)
	})

	it('narrows the lens of an interior camera to the one that widens to it', () => {
		const car = new Box3(new Vector3(-5, -5, -5), new Vector3(5, 5, 5))
		const inside: CameraConfig = { ...camera, position: [0, 0, 1] }
		// On the phone the author sees through a 70 degree lens.
		const view = reframedView(
			takenOnPhone(new Vector3(0, 0, 1), 70, car),
			inside,
			DESKTOP,
			car
		)
		expect(view.position).toEqual([0, 0, 1])
		expect(view.fov).toBeLessThan(70)
		const onPhone = resolveCameraPose(
			[holding(view, inside)],
			'a',
			live(PHONE, car)
		)
		expect(onPhone.fov).toBeCloseTo(70)
	})

	it('keeps the pose shown, not the fit-free one, in a camera that keeps its pose', () => {
		// Taken from a view fitted by distance, written into a camera that keeps.
		const kept: CameraConfig = { ...camera, narrowScreens: 'keep' }
		const taken = takenOnPhone(new Vector3(0, 0, 30))
		const view = reframedView(taken, kept, DESKTOP)
		expect(view.position[2]).toBeCloseTo(30)
		expect(view.framingAspect).toBe(DESKTOP)
		const onPhone = resolveCameraPose([holding(view, kept)], 'a', live(PHONE))
		expect(onPhone.position.z).toBeCloseTo(30)
	})

	it('stores a lens widened to the cap as taken, never narrower', () => {
		const car = new Box3(new Vector3(-5, -5, -5), new Vector3(5, 5, 5))
		const inside: CameraConfig = { ...camera, position: [0, 0, 1] }
		// On the phone the camera's 50 degrees widen to the 110 degree cap.
		const onPhone = resolveCameraPose([inside], 'a', live(PHONE, car))
		expect(onPhone.fov).toBeCloseTo(MAX_WIDENED_FOV)
		// Captured as the viewer does, with the fit holding the camera's lens.
		const framing = new CameraFraming(PHONE)
		framing.show(onPhone.framing)
		const stored = framing.storedPose(
			onPhone.position,
			onPhone.target,
			onPhone.fov,
			PHONE,
			null,
			car
		)
		const taken = {
			position: stored.position.toArray(),
			target: [0, 0, 0] as [number, number, number],
			fov: stored.fov,
			framingAspect: stored.framingAspect,
			viewportAspect: PHONE,
			insideModel: stored.insideModel
		}
		expect(taken.fov).toBe(50)
		expect(reframedView(taken, inside, DESKTOP, car)).toEqual(taken)
	})

	it('moves a camera that chose to move back inside the model if that is the fit', () => {
		const car = new Box3(new Vector3(-5, -5, -5), new Vector3(5, 5, 5))
		const movesBack: CameraConfig = { ...camera, narrowScreens: 'move-back' }
		const taken = takenOnPhone(new Vector3(0, 0, 8), 50, car)
		const view = reframedView(taken, movesBack, DESKTOP, car)
		expect(view.framingAspect).toBe(DESKTOP)
		const onPhone = resolveCameraPose(
			[holding(view, movesBack)],
			'a',
			live(PHONE, car)
		)
		expect(onPhone.position.z).toBeCloseTo(8)
	})

	it('stores a capped view taken by distance as shown in a camera that widens', () => {
		const widens: CameraConfig = { ...camera, narrowScreens: 'widen' }
		// Fitted by distance on the phone: stored at 10, shown 4 times as far.
		const taken = {
			position: [0, 0, 10] as [number, number, number],
			target: [0, 0, 0] as [number, number, number],
			fov: 112,
			framingAspect: DESKTOP,
			viewportAspect: PHONE,
			insideModel: false
		}
		const view = reframedView(taken, widens, DESKTOP)
		expect(view).toMatchObject({ fov: 112, framingAspect: PHONE })
		expect(view.position[2]).toBeCloseTo(10 * MAX_FRAMING_SCALE)
	})

	it('stores a view as taken when the framing would bring it inside the model', () => {
		const car = new Box3(new Vector3(-5, -5, -5), new Vector3(5, 5, 5))
		const taken = takenOnPhone(new Vector3(0, 0, 8), 50, car)
		expect(reframedView(taken, camera, DESKTOP, car)).toEqual(taken)
	})
})
