/**
 * Field of view across the Publisher's cameras: your view, a saved camera,
 * Look through and the previews. Each camera owns its lens, so the lens one
 * shows never depends on the way the view got there.
 */
import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { resolveCameraPose } from './camera-pose'
import { DEFAULT_CAMERA_FOV } from './camera-settings'

import type { CameraConfig } from '../types'

const DESKTOP = 1.9
const PHONE = 9 / 19.5
const live = (viewportAspect: number) => ({
	position: new Vector3(0, 0, 10),
	target: new Vector3(),
	viewportAspect
})

describe('a camera without a stored lens', () => {
	const lensless: CameraConfig = {
		cameraId: 'b',
		name: 'B',
		position: [0, 0, 10],
		target: [0, 0, 0]
	}

	it('opens with the default lens whatever was on screen before', () => {
		// Before: the live lens, so arriving from a 35 degree camera showed 35
		// and from your view 60, while Field of view read 60.
		expect(resolveCameraPose([lensless], 'b', live(DESKTOP)).fov).toBe(
			DEFAULT_CAMERA_FOV
		)
	})

	it('widens the default lens, not a widened live one, inside the model', () => {
		const bounds = new Box3(new Vector3(-20, -20, -20), new Vector3(20, 20, 20))
		const pose = resolveCameraPose([lensless], 'b', {
			...live(PHONE),
			modelBounds: bounds
		})
		expect(pose.framing?.lens?.fov).toBe(DEFAULT_CAMERA_FOV)
	})
})
