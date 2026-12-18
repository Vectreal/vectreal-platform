import { describe, expect, it } from 'vitest'

import { ENVIRONMENT_LIGHTS } from './environment-lights'
import { lightsForEnvironment } from './lights-for-environment'

import type { EnvironmentKey } from '../types'

const maps = Object.keys(ENVIRONMENT_LIGHTS) as EnvironmentKey[]

describe('lightsForEnvironment', () => {
	it('gives a sunlit map one light, standing on its sun', () => {
		const [sun] = ENVIRONMENT_LIGHTS['outdoor-noon']
		expect(lightsForEnvironment('outdoor-noon')).toEqual([
			expect.objectContaining({
				role: 'key',
				azimuth: sun.azimuth,
				elevation: sun.elevation
			})
		])
	})

	it('keeps a fill broad, so it lifts the shadow rather than casting one', () => {
		const fill = lightsForEnvironment('studio-soft').find(
			(light) => light.role === 'fill'
		)
		expect(fill?.size).toBeGreaterThanOrEqual(40)
	})

	it('gives a studio a light for each softbox bright enough to read', () => {
		expect(lightsForEnvironment('studio-soft').map((l) => l.role)).toEqual([
			'key',
			'fill',
			'rim'
		])
		// The fourth region is a reflection detail, under a fifth of the key.
		expect(lightsForEnvironment('studio-key')).toHaveLength(3)
		expect(lightsForEnvironment('night-city')).toHaveLength(2)
	})

	it('balances each light against the key by its share of the light', () => {
		const [key, fill] = lightsForEnvironment('studio-soft')
		const [keyRegion, fillRegion] = ENVIRONMENT_LIGHTS['studio-soft']
		expect(fill.intensity! / key.intensity!).toBeCloseTo(
			fillRegion.share / keyRegion.share
		)
	})

	it('keeps a fill and a rim from washing out the key', () => {
		// studio-key's second softbox holds 84% of the key's light.
		const [key, fill, rim] = lightsForEnvironment('studio-key')
		expect(fill.intensity! / key.intensity!).toBeCloseTo(0.4)
		expect(rim.intensity! / key.intensity!).toBeLessThanOrEqual(0.75)
	})

	it('leaves a softbox beside the key to the map', () => {
		// studio-natural's second region stands 20 degrees from its first.
		expect(lightsForEnvironment('studio-natural')).toHaveLength(1)
	})

	it('lights a map with no bright region from above', () => {
		const lights = lightsForEnvironment('outdoor-overcast')
		expect(lights).toHaveLength(1)
		expect(lights[0].elevation).toBeGreaterThanOrEqual(60)
	})

	it('keeps every light high and broad enough to ground the model', () => {
		for (const map of maps) {
			for (const light of lightsForEnvironment(map)) {
				expect(light.elevation, map).toBeGreaterThanOrEqual(10)
				expect(light.size, map).toBeGreaterThanOrEqual(2)
			}
		}
	})
})
