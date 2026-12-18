import {
	ENVIRONMENT_LIGHTS,
	LIGHTING_SETUPS,
	lightsForEnvironment,
	type LightingSettings
} from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import { defaultLighting } from '../../../../../constants/viewer-defaults'
import { hexToKelvin, kelvinToHex, NEUTRAL_KELVIN } from './color-temperature'
import {
	backgroundOfType,
	finishAddition,
	followsEnvironment,
	withEnvironmentMap,
	withFinish,
	withoutFinish,
	matchingSetup,
	withLight,
	withLightAdded,
	withLightRemoved,
	withLocalLightShining,
	withSetup,
	wrapDegrees
} from './lighting-edits'

const [softStudio, product] = LIGHTING_SETUPS

describe('matchingSetup', () => {
	it('finds every setup from its own lighting', () => {
		for (const setup of LIGHTING_SETUPS) {
			expect(matchingSetup(setup.lighting)?.id).toBe(setup.id)
		}
	})

	it('still finds a setup turned, at 4k, on a stage, with occlusion', () => {
		const lighting: LightingSettings = {
			...softStudio.lighting,
			environment: {
				...softStudio.lighting.environment,
				rotation: 120,
				resolution: '4k'
			},
			background: { type: 'color', color: '#ffffff' },
			occlusion: { mode: 'live' }
		}

		expect(matchingSetup(lighting)?.id).toBe(softStudio.id)
	})

	it('lets go once a light is edited', () => {
		const edited = withLight(softStudio.lighting, 'key', { intensity: 2 })

		expect(matchingSetup(edited)).toBeUndefined()
	})

	it('lets go once the ground is turned off', () => {
		expect(
			matchingSetup({ ...softStudio.lighting, ground: { enabled: false } })
		).toBeUndefined()
	})
})

describe('withSetup', () => {
	it('takes the look and keeps the composition', () => {
		const current: LightingSettings = {
			...softStudio.lighting,
			environment: { map: 'night-city', resolution: '4k' },
			background: { type: 'gradient', top: '#000000', bottom: '#111111' },
			occlusion: { mode: 'live', live: { atRest: true } },
			bake: { lights: true },
			localLights: [{ id: 'cabin', type: 'glow', position: [0, 0.6, 0.2] }]
		}

		const next = withSetup(current, product)

		expect(next.environment?.map).toBe(product.lighting.environment?.map)
		expect(next.environment?.resolution).toBe('4k')
		expect(next.lights).toEqual(product.lighting.lights)
		expect(next.background).toEqual(current.background)
		expect(next.occlusion).toEqual(current.occlusion)
		expect(next.bake).toEqual(current.bake)
		expect(next.localLights).toEqual(current.localLights)
		expect(matchingSetup(next)?.id).toBe(product.id)
	})
})

describe('lights', () => {
	it('adds a role once, in key, fill, rim order, on the free bright spots', () => {
		const [brightest, next] = ENVIRONMENT_LIGHTS['studio-soft']
		const keyOnBrightest: LightingSettings = {
			environment: { map: 'studio-soft', rotation: 90 },
			lights: [
				{
					role: 'key',
					azimuth: brightest.azimuth + 5,
					elevation: brightest.elevation,
					enabled: false
				}
			]
		}

		const withRim = withLightAdded(keyOnBrightest, 'rim')
		const withBoth = withLightAdded(withRim, 'fill')

		expect(withBoth.lights?.map((light) => light.role)).toEqual([
			'key',
			'fill',
			'rim'
		])
		// The key, though off, stands on the brightest; the turn does not count.
		expect(withBoth.lights?.[2]).toMatchObject({
			azimuth: next.azimuth,
			elevation: next.elevation,
			size: 15,
			intensity: 0.8
		})
		expect(withBoth.lights?.[1]).toMatchObject({
			azimuth: ENVIRONMENT_LIGHTS['studio-soft'][2].azimuth,
			size: 60
		})
		expect(withLightAdded(withBoth, 'fill')).toBe(withBoth)
	})

	it('places a light from the key where the map has no free bright spot', () => {
		const keyOnly: LightingSettings = {
			environment: { map: 'outdoor-overcast' },
			lights: [{ role: 'key', azimuth: 100 }]
		}

		const withRim = withLightAdded(keyOnly, 'rim')
		const withBoth = withLightAdded(withRim, 'fill')

		expect(withBoth.lights?.[1]).toMatchObject({ azimuth: -10, elevation: 25 })
		expect(withBoth.lights?.[2]).toMatchObject({ azimuth: -100, elevation: 35 })

		// A map whose one spot the key already stands on.
		const [sun] = ENVIRONMENT_LIGHTS['outdoor-noon']
		const keyOnSun = withLightAdded(
			{
				environment: { map: 'outdoor-noon' },
				lights: [{ role: 'key', azimuth: sun.azimuth }]
			},
			'fill'
		)
		expect(keyOnSun.lights?.[1].azimuth).toBeCloseTo(sun.azimuth - 110)
		expect(keyOnSun.lights?.[1].elevation).toBe(25)
	})

	it('changes and removes only the light of the role', () => {
		const lighting = withLightAdded(
			{ lights: [{ role: 'key', intensity: 1 }] },
			'fill'
		)

		const changed = withLight(lighting, 'fill', { enabled: false })
		expect(changed.lights?.[0]).toEqual(lighting.lights?.[0])
		expect(changed.lights?.[1].enabled).toBe(false)

		expect(withLightRemoved(changed, 'key').lights).toEqual([
			changed.lights?.[1]
		])
	})

	it('wraps degrees into [-180, 180)', () => {
		expect(wrapDegrees(180)).toBe(-180)
		expect(wrapDegrees(270)).toBe(-90)
		expect(wrapDegrees(-190)).toBe(170)
		expect(wrapDegrees(45)).toBe(45)
	})
})

describe('withLocalLightShining', () => {
	const center: [number, number, number] = [0, 0.5, 0]
	const lampAimedAt = (
		target?: [number, number, number]
	): LightingSettings => ({
		localLights: [
			{ id: 'a', type: 'glow', position: [0, 2, 0], ...(target && { target }) }
		]
	})

	it('aims a lamp turned to shine one way at the center', () => {
		const spot = withLocalLightShining(lampAimedAt(), 'a', 'spot', center)
		expect(spot.localLights?.[0]).toMatchObject({
			type: 'spot',
			target: center
		})
	})

	it('keeps an aim of its own, and keeps it when shining all around again', () => {
		const spot = withLocalLightShining(
			lampAimedAt([1, 0, 0]),
			'a',
			'spot',
			center
		)
		expect(spot.localLights?.[0].target).toEqual([1, 0, 0])
		const glow = withLocalLightShining(spot, 'a', 'glow', center)
		expect(glow.localLights?.[0]).toMatchObject({
			type: 'glow',
			target: [1, 0, 0]
		})
	})

	it('leaves the aim to the default before the model is measured', () => {
		const spot = withLocalLightShining(lampAimedAt(), 'a', 'spot', undefined)
		expect(spot.localLights?.[0].target).toBeUndefined()
	})
})

describe('backgroundOfType', () => {
	it('keeps a stage the author picked when it is that type already', () => {
		const stage = { type: 'color', color: '#123456' } as const
		expect(backgroundOfType('color', stage)).toBe(stage)
	})

	it('starts each type from its default', () => {
		expect(backgroundOfType('gradient', { type: 'none' })).toEqual({
			type: 'gradient',
			top: '#fafafa',
			bottom: '#d4d4d8'
		})
		expect(backgroundOfType('environment', undefined)).toEqual({
			type: 'environment'
		})
	})
})

describe('color temperature', () => {
	it('is white at neutral, warm below it and cool above it', () => {
		expect(kelvinToHex(NEUTRAL_KELVIN)).toBe('#ffffff')
		const warm = kelvinToHex(3200)
		const cool = kelvinToHex(9000)
		expect(parseInt(warm.slice(5), 16)).toBeLessThan(255)
		expect(parseInt(cool.slice(1, 3), 16)).toBeLessThan(255)
	})

	// Near the top of the range neighboring steps share a color, so what has
	// to hold is that the color survives the trip, not the step.
	it('reads back a temperature that writes the same color', () => {
		for (let kelvin = 2000; kelvin <= 10000; kelvin += 100) {
			const hex = kelvinToHex(kelvin)
			expect(kelvinToHex(hexToKelvin(hex))).toBe(hex)
		}
		expect(hexToKelvin(kelvinToHex(3200))).toBe(3200)
	})
})

describe('withFinish', () => {
	it('bakes the occlusion for Depth and hands it back to live without it', () => {
		const on = withFinish({ occlusion: { mode: 'off' } }, { depth: true })
		expect(on.occlusion?.mode).toBe('baked')
		expect(withFinish(on, { depth: false }).occlusion?.mode).toBe('live')
	})

	it('switches the studio lights without touching the occlusion', () => {
		const lighting: LightingSettings = {
			occlusion: { mode: 'live', live: { intensity: 2 } }
		}
		const next = withFinish(lighting, { lights: true })
		expect(next.bake?.lights).toBe(true)
		expect(next.occlusion).toBe(lighting.occlusion)
	})
})

describe('finishAddition', () => {
	const lit: LightingSettings = {
		lights: [{ role: 'key', azimuth: 30 }]
	}
	const report = (baked: string[]) => ({ baked, skipped: [] })

	it('asks for every part while the plan is still being made', () => {
		expect(finishAddition(lit, null)).toEqual({ depth: true, lights: true })
	})

	it('leaves out a part no material can take, and depth as it was', () => {
		expect(
			finishAddition(lit, { occlusion: report([]), lights: report(['body']) })
		).toEqual({ depth: undefined, lights: true })
	})

	it('turns the studio lights on only while one is on to draw', () => {
		expect(
			finishAddition(
				{ lights: [{ role: 'key', azimuth: 30, enabled: false }] },
				null
			).lights
		).toBe(false)
	})
})

describe('withoutFinish', () => {
	it('hands baked depth back to live and stops baking the lights', () => {
		const next = withoutFinish({
			occlusion: { mode: 'baked' },
			bake: { lights: true }
		})
		expect(next.occlusion?.mode).toBe('live')
		expect(next.bake?.lights).toBe(false)
	})

	it('leaves occlusion that was not baked as it was', () => {
		expect(withoutFinish({ occlusion: { mode: 'off' } }).occlusion?.mode).toBe(
			'off'
		)
	})
})

describe('lights that follow the map', () => {
	it('start a new scene', () => {
		expect(followsEnvironment(defaultLighting)).toBe(true)
	})

	it('move to the new map when the map changes', () => {
		const switched = withEnvironmentMap(defaultLighting, 'outdoor-noon')
		expect(switched.environment?.map).toBe('outdoor-noon')
		expect(switched.lights).toEqual(lightsForEnvironment('outdoor-noon'))
		expect(followsEnvironment(switched)).toBe(true)
	})

	it('stay where the author put them once one is changed', () => {
		const edited = withLight(defaultLighting, 'key', { intensity: 2 })
		expect(followsEnvironment(edited)).toBe(false)
		expect(withEnvironmentMap(edited, 'outdoor-noon').lights).toEqual(
			edited.lights
		)
	})

	it("stay a setup's when a setup was picked", () => {
		const picked = withSetup(defaultLighting, softStudio)
		expect(withEnvironmentMap(picked, 'outdoor-noon').lights).toEqual(
			picked.lights
		)
	})
})
