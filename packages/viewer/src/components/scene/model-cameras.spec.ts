import {
	AnimationClip,
	Group,
	OrthographicCamera,
	PerspectiveCamera,
	Vector3,
	VectorKeyframeTrack
} from 'three'
import { describe, expect, it } from 'vitest'

import { readModelCameras } from './model-cameras'

/*
  A model as the viewer holds it: inside a group that centers and scales it,
  a camera node standing 10 units in front of the model, looking at it.
*/
function centeredModel() {
	const model = new Group()
	const camera = new PerspectiveCamera(30, 1.5)
	camera.name = 'Hero'
	camera.position.set(0, 0, 10)
	model.add(camera)
	const centering = new Group()
	centering.position.set(1, -2, 0)
	centering.scale.setScalar(2)
	centering.add(model)
	return { model, camera, root: centering }
}

describe('readModelCameras', () => {
	it("reads a camera's pose in the scene's space, aimed at the model", () => {
		const { model } = centeredModel()
		const [camera] = readModelCameras(model, [], new Vector3(1, -2, 0))
		expect(camera).toMatchObject({ name: 'Hero', fov: 30, aspect: 1.5 })
		if (!('position' in camera)) throw new Error('skipped')
		expect(camera.position).toEqual([1, -2, 20])
		expect(camera.target[0]).toBeCloseTo(1)
		expect(camera.target[1]).toBeCloseTo(-2)
		expect(camera.target[2]).toBeCloseTo(0)
	})

	it('skips a camera a clip moves', () => {
		const { model } = centeredModel()
		const clip = new AnimationClip('fly', 1, [
			new VectorKeyframeTrack('Hero.position', [0, 1], [0, 0, 10, 0, 0, 5])
		])
		expect(readModelCameras(model, [clip], new Vector3())).toEqual([
			{ name: 'Hero', skipped: 'animated' }
		])
	})

	it('skips an orthographic camera', () => {
		const model = new Group()
		const camera = new OrthographicCamera()
		camera.name = 'Plan'
		model.add(camera)
		expect(readModelCameras(model, [], new Vector3())).toEqual([
			{ name: 'Plan', skipped: 'orthographic' }
		])
	})

	it('reads nothing from a model without cameras', () => {
		expect(readModelCameras(new Group(), [], new Vector3())).toEqual([])
	})

	it('names a camera as its author did, not as three sanitized it', () => {
		const { model, camera } = centeredModel()
		camera.name = 'Main_Cam'
		camera.userData.name = 'Main Cam'
		expect(readModelCameras(model, [], new Vector3())[0].name).toBe('Main Cam')
	})
})
