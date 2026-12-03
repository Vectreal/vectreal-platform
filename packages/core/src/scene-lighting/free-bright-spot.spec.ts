import { describe, expect, it } from 'vitest'

import { ENVIRONMENT_LIGHTS } from './environment-lights'
import { freeBrightSpot } from './free-bright-spot'
import { LIGHTING_SETUPS } from './lighting-setups'

const [first, second] = ENVIRONMENT_LIGHTS['studio-soft']

describe('freeBrightSpot', () => {
	it('is the brightest spot while nothing stands on it', () => {
		expect(freeBrightSpot('studio-soft', [])).toBe(first)
	})

	it('skips a spot a light is turned within 12° of, and takes the next', () => {
		expect(
			freeBrightSpot('studio-soft', [{ azimuth: first.azimuth + 11 }])
		).toBe(second)
		expect(
			freeBrightSpot('studio-soft', [{ azimuth: first.azimuth + 13 }])
		).toBe(first)
	})

	it('counts a setup’s light raised off its spot as standing on it', () => {
		// Soft studio lifts its fill from 13° to 30° up on the second spot.
		const softStudio = LIGHTING_SETUPS.find(({ id }) => id === 'soft-studio')
		const lights = softStudio?.lighting.lights ?? []
		expect(lights.map(({ azimuth }) => azimuth)).toEqual([
			first.azimuth,
			second.azimuth
		])
		expect(
			freeBrightSpot(
				'studio-soft',
				lights.map(({ azimuth = 0 }) => ({ azimuth }))
			)
		).toBe(ENVIRONMENT_LIGHTS['studio-soft'][2])
	})

	it('measures the turn the short way round, across ±180°', () => {
		const spot = ENVIRONMENT_LIGHTS['night-building'][0]
		expect(
			freeBrightSpot('night-building', [{ azimuth: spot.azimuth + 360 - 5 }])
		).toBeUndefined()
		expect(
			freeBrightSpot('night-building', [{ azimuth: spot.azimuth - 355 }])
		).toBeUndefined()
	})

	it('is undefined once every spot is taken, or for a map with none', () => {
		expect(
			freeBrightSpot('studio-natural', ENVIRONMENT_LIGHTS['studio-natural'])
		).toBeUndefined()
		expect(freeBrightSpot('outdoor-overcast', [])).toBeUndefined()
	})
})
