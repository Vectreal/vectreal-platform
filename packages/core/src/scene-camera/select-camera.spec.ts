import { describe, expect, it } from 'vitest'

import { selectCamera } from './camera-pose'

import type { CameraConfig } from '../types/scene-types'

const cam = (
	cameraId: string,
	rest: Partial<CameraConfig> = {}
): CameraConfig => ({
	cameraId,
	name: cameraId,
	...rest
})

describe('selectCamera', () => {
	const cameras = [
		cam('spot', { kind: 'hotspot' }),
		cam('front'),
		cam('side', { initial: true })
	]

	it('takes the camera asked for', () => {
		expect(selectCamera(cameras, 'front')?.cameraId).toBe('front')
	})

	it('takes the initial camera when the one asked for is missing', () => {
		expect(selectCamera(cameras, 'gone')?.cameraId).toBe('side')
	})

	it('takes the first scene camera, not a hotspot camera, with no initial', () => {
		const plain = cameras.map(({ initial: _initial, ...camera }) => camera)
		expect(selectCamera(plain, undefined)?.cameraId).toBe('front')
	})

	it('takes the first camera when there is no scene camera', () => {
		expect(
			selectCamera([cam('spot', { kind: 'hotspot' })], 'x')?.cameraId
		).toBe('spot')
	})

	it('is undefined with no cameras', () => {
		expect(selectCamera(undefined, 'front')).toBeUndefined()
	})
})
