import { describe, expect, it } from 'vitest'

import { resolveCameraMotion } from './camera-motion'

describe('resolveCameraMotion', () => {
	it("takes the camera's own choice over the scene's", () => {
		expect(
			resolveCameraMotion(
				{ autoRotate: false, focusOnDoubleClick: true },
				{ autoRotate: true, focusOnDoubleClick: false }
			)
		).toEqual({ autoRotate: false, focusOnDoubleClick: true })
	})

	it('falls back to the scene for a camera saved before it had its own', () => {
		expect(
			resolveCameraMotion({}, { autoRotate: true, focusOnDoubleClick: true })
		).toEqual({ autoRotate: true, focusOnDoubleClick: true })
	})

	it('is off with neither', () => {
		expect(resolveCameraMotion(undefined, undefined)).toEqual({
			autoRotate: false,
			focusOnDoubleClick: false
		})
	})
})
