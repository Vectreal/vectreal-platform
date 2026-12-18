import { defaultCameraConstraints, type CameraProps } from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import { withModelCameras } from './scene-model-cameras'

import type { ModelCamera } from '@vctrl/viewer'

const scene: CameraProps = {
	activeCameraId: 'default',
	cameras: [{ cameraId: 'default', name: 'Default Camera', kind: 'scene' }]
}

const hero: ModelCamera = {
	name: 'Hero',
	position: [0, 10, 10],
	target: [0, 0, 0],
	fov: 35,
	aspect: 1.5
}

describe('withModelCameras', () => {
	it("adds a model's cameras and keeps the scene opening on its own view", () => {
		const camera = withModelCameras(scene, [
			hero,
			{ name: 'Fly-in', skipped: 'animated' }
		])
		expect(camera.activeCameraId).toBe('default')
		expect(camera.cameras).toEqual([
			scene.cameras?.[0],
			{
				cameraId: 'model-camera-1',
				name: 'Hero',
				kind: 'scene',
				position: [0, 10, 10],
				target: [0, 0, 0],
				fov: 35,
				constraints: defaultCameraConstraints(45)
			}
		])
	})

	it('adds nothing twice when the same model is imported again', () => {
		const once = withModelCameras(scene, [hero])
		expect(withModelCameras(once, [hero])).toBe(once)
	})
})
