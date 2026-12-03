import { describe, expect, it } from 'vitest'

import { ENVIRONMENT_LIGHTS } from './environment-lights'
import { freeBrightSpot } from './free-bright-spot'

const [first, second, third] = ENVIRONMENT_LIGHTS['studio-key']

describe('freeBrightSpot', () => {
	it('is the brightest spot while nothing stands on it', () => {
		expect(freeBrightSpot('studio-key', [])).toBe(first)
	})

	it('skips a spot a light stands within 12° of, and takes the next', () => {
		const near = { azimuth: first.azimuth + 8, elevation: first.elevation }
		expect(freeBrightSpot('studio-key', [near])).toBe(second)
		expect(freeBrightSpot('studio-key', [near, second])).toBe(third)
	})

	it('measures across the sphere, not in raw degrees', () => {
		// At the key spot's 52° up, 15° of azimuth is about 9° of arc.
		expect(
			freeBrightSpot('studio-key', [
				{ azimuth: first.azimuth + 15, elevation: first.elevation }
			])
		).toBe(second)
		// Across the seam at ±180°.
		const spot = ENVIRONMENT_LIGHTS['night-building'][0]
		expect(
			freeBrightSpot('night-building', [
				{ azimuth: spot.azimuth + 360 - 5, elevation: spot.elevation }
			])
		).toBeUndefined()
	})

	it('is undefined once every spot is taken, or for a map with none', () => {
		expect(
			freeBrightSpot('studio-natural', ENVIRONMENT_LIGHTS['studio-natural'])
		).toBeUndefined()
		expect(freeBrightSpot('outdoor-overcast', [])).toBeUndefined()
	})
})
