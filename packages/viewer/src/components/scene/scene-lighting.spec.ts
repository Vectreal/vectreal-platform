import {
	ENVIRONMENT_IRRADIANCE,
	MAX_LOCAL_LIGHTS,
	MAX_SCENE_LIGHTS,
	resolveLighting
} from '@vctrl/core'
import { DataTexture, FloatType, Texture } from 'three'
import { describe, expect, it } from 'vitest'

import {
	LIGHT_DISTANCE_FACTOR,
	groundBakeInputs,
	groundBakeSources,
	lightDirection,
	litLights,
	drawnLocalLights,
	localLightCandela,
	localLightSlots,
	sceneIrradiance,
	shadowFilterRadius,
	spotHalfAngle,
	studioLightSlots
} from './scene-lighting'

import type { LightingSettings, SceneLight } from '@vctrl/core'

/** The ground bake's inputs for a scene's lighting, as the viewer derives them. */
const sourcesFor = (lighting: LightingSettings, modelRadius: number) => {
	const resolved = resolveLighting({ lighting })
	return groundBakeSources(
		litLights(resolved),
		resolved.environment.rotation,
		modelRadius
	)
}

describe('lightDirection', () => {
	it('lights from +Z at azimuth 0 and from +X at 90', () => {
		const [x, y, z] = lightDirection({ azimuth: 0, elevation: 0 }, 0)
		expect([x, y, z].map((n) => +n.toFixed(6))).toEqual([0, 0, 1])
		const side = lightDirection({ azimuth: 90, elevation: 0 }, 0)
		expect(side[0]).toBeCloseTo(1)
		expect(side[2]).toBeCloseTo(0)
	})

	it('points straight up at elevation 90', () => {
		expect(lightDirection({ azimuth: 30, elevation: 90 }, 0)[1]).toBeCloseTo(1)
	})

	it('turns with the environment', () => {
		expect(lightDirection({ azimuth: 30, elevation: 20 }, 60)).toEqual(
			lightDirection({ azimuth: 90, elevation: 20 }, 0)
		)
	})
})

describe('sceneIrradiance', () => {
	it('measures a map that has pixels, as an HDR does', () => {
		const width = 64
		const height = 32
		const map = new DataTexture(
			new Float32Array(width * height * 4).fill(1),
			width,
			height,
			undefined,
			FloatType
		)
		map.flipY = true
		expect(sceneIrradiance(map, 'studio-natural')).toBeCloseTo(Math.PI, 1)
	})

	it('knows no figure for a map of the scene’s own without pixels', () => {
		expect(sceneIrradiance(new Texture(), null)).toBeNull()
	})

	it('takes the hosted HDR’s figure for a map decoded on the GPU', () => {
		// A gain map decodes into a render target, which has no pixels to read.
		expect(sceneIrradiance(new Texture(), 'studio-natural')).toBe(
			ENVIRONMENT_IRRADIANCE['studio-natural']
		)
	})
})

describe('shadowFilterRadius', () => {
	it('softens with the light size and stays within the filter range', () => {
		expect(shadowFilterRadius(30)).toBeGreaterThan(shadowFilterRadius(5))
		expect(shadowFilterRadius(0)).toBe(1)
		expect(shadowFilterRadius(45)).toBe(8)
		expect(shadowFilterRadius(170)).toBe(8)
	})
})

describe('groundBakeInputs', () => {
	it('keeps only what changes the shadow, so a new color re-bakes nothing', () => {
		const lit = (color: string) =>
			groundBakeInputs(
				resolveLighting({ lighting: { lights: [{ role: 'key', color }] } })
					.lights
			)
		expect(lit('#ff0000')).toEqual(lit('#00ff00'))
	})
})

describe('groundBakeSources', () => {
	it('fills from the environment alone when there is no light', () => {
		const { sources, ambient, blockedShare, distance } = sourcesFor(
			{ ground: { enabled: true } },
			2
		)
		expect(sources).toEqual([])
		expect(ambient).toBe(1)
		expect(blockedShare).toBe(1)
		expect(distance).toBe(LIGHT_DISTANCE_FACTOR * 2)
	})

	it('keeps 1 / (1 + total strength) of the light under lights overhead', () => {
		const { blockedShare } = sourcesFor(
			{
				lights: [
					{ role: 'key', elevation: 90, intensity: 1.5 },
					{ role: 'fill', elevation: 90, intensity: 0.5 },
					{ role: 'rim', intensity: 2, enabled: false }
				]
			},
			1
		)
		expect(blockedShare).toBeCloseTo(1 / 3)
	})

	it('counts a low light for less, as it reaches the ground at a slant', () => {
		const { blockedShare } = sourcesFor(
			{ lights: [{ role: 'key', elevation: 30, intensity: 1 }] },
			1
		)
		expect(blockedShare).toBeCloseTo(1 / 1.5)
	})

	it('samples so the baked shadow keeps the share the lights promise', () => {
		const lights = [
			{ role: 'key', elevation: 50, intensity: 0.8 },
			{ role: 'fill', elevation: 20, intensity: 0.3 },
			{ role: 'rim', elevation: 70, intensity: 0.5 }
		] as const
		const { sources, ambient, blockedShare } = sourcesFor(
			{ lights: [...lights] },
			1
		)
		// What one sample delivers to a Lambertian plane: a uniform hemisphere
		// sample averages a cosine of 1/2, a light the sine of its elevation.
		const totalWeight = sources.reduce((sum, { weight }) => sum + weight, 0)
		const fromHemisphere = ambient / 2
		const fromLights = sources.reduce(
			(sum, { position, weight }) =>
				sum +
				(1 - ambient) *
					(weight / totalWeight) *
					(position[1] / Math.hypot(...position)),
			0
		)
		expect(fromHemisphere / (fromHemisphere + fromLights)).toBeCloseTo(
			blockedShare
		)
	})

	it('places each light where it stands, as wide as it looks, weighted by strength', () => {
		const { sources } = sourcesFor(
			{
				environment: { rotation: 90 },
				lights: [
					{ role: 'key', azimuth: 0, elevation: 0, size: 90, intensity: 2 }
				]
			},
			1
		)
		const [key] = sources
		expect(key.position[0]).toBeCloseTo(LIGHT_DISTANCE_FACTOR)
		expect(key.position[2]).toBeCloseTo(0)
		// A light 90 degrees across spans twice its distance.
		expect(key.radius).toBeCloseTo(2 * LIGHT_DISTANCE_FACTOR)
		expect(key.weight).toBe(2)
	})

	it('skips lights that are off or give nothing', () => {
		const { sources } = sourcesFor(
			{
				lights: [
					{ role: 'key', enabled: false },
					{ role: 'fill', intensity: 0 }
				]
			},
			1
		)
		expect(sources).toEqual([])
	})
})

describe('local lights', () => {
	it('draws the local lights that are on, a dark one included', () => {
		const lighting = resolveLighting({
			lighting: {
				localLights: [
					{ id: 'on', type: 'glow', position: [0, 1, 0] },
					{ id: 'off', type: 'glow', position: [0, 1, 0], enabled: false },
					{ id: 'dark', type: 'spot', position: [0, 1, 0], intensity: 0 }
				]
			}
		})
		// Kept at 0 so a slider passing through it recompiles nothing.
		expect(drawnLocalLights(lighting).map((light) => light.id)).toEqual([
			'on',
			'dark'
		])
	})

	it('lights a facing surface half its reach away as the environment does, at 1', () => {
		const reach = 3
		const environmentLight = 2.4
		const candela = localLightCandela({ intensity: 1, reach }, environmentLight)
		// three's falloff for a light with a reach, half that reach away.
		const d = reach / 2
		const received = (candela * (1 - (d / reach) ** 4) ** 2) / d ** 2
		expect(received).toBeCloseTo(environmentLight, 10)
		expect(localLightCandela({ intensity: 2, reach }, environmentLight)).toBe(
			2 * candela
		)
	})

	it("turns a spot's full beam into three's half-angle", () => {
		expect(spotHalfAngle(90)).toBeCloseTo(Math.PI / 4, 10)
	})
})

describe('localLightSlots', () => {
	const light = (id: string, type: 'glow' | 'spot', enabled = true) => ({
		id,
		type,
		position: [0, 1, 0] as [number, number, number],
		enabled
	})
	const drawn = (lights: ReturnType<typeof light>[]) =>
		drawnLocalLights(resolveLighting({ lighting: { localLights: lights } }))
	/** What three compiles into every lit material: the count of each kind. */
	const counts = (lights: ReturnType<typeof light>[], reserve: boolean) => {
		const { glows, spots } = localLightSlots(drawn(lights), reserve)
		return [glows.length, spots.length]
	}

	it('keeps every kind’s count while a host edits, whatever changes', () => {
		// Nothing, a light added, another, one switched off, one made a Spot.
		const edits = [
			[],
			[light('a', 'glow')],
			[light('a', 'glow'), light('b', 'spot')],
			[light('a', 'glow', false), light('b', 'spot')],
			[light('a', 'spot'), light('b', 'spot')],
			// One taken out from the middle, a Spot made a Glow.
			[light('a', 'spot'), light('c', 'glow')],
			[light('c', 'glow')]
		]
		for (const lights of edits) {
			expect(counts(lights, true)).toEqual([MAX_LOCAL_LIGHTS, MAX_LOCAL_LIGHTS])
		}
	})

	it('fills slots in order, the rest dark', () => {
		const { glows, spots } = localLightSlots(
			drawn([light('a', 'glow'), light('b', 'spot'), light('c', 'glow')]),
			true
		)
		expect(glows.map((slot) => slot?.id ?? null)).toEqual([
			'a',
			'c',
			...Array(MAX_LOCAL_LIGHTS - 2).fill(null)
		])
		expect(spots.map((slot) => slot?.id ?? null)).toEqual([
			'b',
			...Array(MAX_LOCAL_LIGHTS - 1).fill(null)
		])
	})

	it('draws only the lights there are for a visitor, who never edits them', () => {
		expect(counts([light('a', 'glow'), light('b', 'spot')], false)).toEqual([
			1, 1
		])
		expect(counts([], false)).toEqual([0, 0])
	})
})

describe('studioLightSlots', () => {
	const light = (
		role: SceneLight['role'],
		{ enabled = true, intensity = 1 } = {}
	): SceneLight => ({ role, azimuth: 0, elevation: 45, enabled, intensity })
	const slots = (lights: SceneLight[], reserve: boolean) =>
		studioLightSlots(resolveLighting({ lighting: { lights } }), reserve)

	it('keeps the count three compiles in while a host edits, whatever changes', () => {
		// None, one added, another, one switched off, one dimmed to nothing,
		// the first taken out, all three.
		const edits = [
			[],
			[light('key')],
			[light('key'), light('fill')],
			[light('key', { enabled: false }), light('fill')],
			[light('key'), light('fill', { intensity: 0 })],
			[light('fill')],
			[light('key'), light('fill'), light('rim')]
		]
		for (const lights of edits) {
			expect(slots(lights, true)).toHaveLength(MAX_SCENE_LIGHTS)
		}
	})

	it('fills slots with the lit lights in order, the rest empty', () => {
		const filled = slots(
			[light('key', { enabled: false }), light('fill'), light('rim')],
			true
		)
		expect(filled.map((slot) => slot?.role ?? null)).toEqual([
			'fill',
			'rim',
			null
		])
	})

	it('draws only the lit lights for a visitor, who never edits them', () => {
		expect(
			slots([light('key'), light('fill', { enabled: false })], false).map(
				(slot) => slot?.role
			)
		).toEqual(['key'])
		expect(slots([], false)).toEqual([])
	})
})
