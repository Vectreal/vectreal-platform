import { describe, expect, it } from 'vitest'

import {
	aimLegacyLight,
	bakedLightsSignature,
	groundBakeSignatureOptions,
	aimLight,
	LEGACY_LIGHTING_DEFAULTS,
	resolveLighting
} from '.'
import { MAX_LOCAL_LIGHTS } from '../types'

describe('resolveLighting for a scene saved with lighting', () => {
	it('fills every field a partial save leaves out', () => {
		expect(
			resolveLighting({
				lighting: { lights: [{ role: 'key', azimuth: 120 }] }
			})
		).toEqual({
			environment: {
				map: 'studio-natural',
				resolution: '1k',
				// Absent reads as the HDR every scene saved before it loads.
				quality: 'lossless',
				intensity: 1,
				rotation: 0
			},
			lights: [
				{
					role: 'key',
					enabled: true,
					azimuth: 120,
					elevation: 45,
					size: 20,
					intensity: 1,
					color: '#ffffff'
				}
			],
			ground: { enabled: false },
			background: { type: 'none' },
			occlusion: { mode: 'off', live: { intensity: 1.4, atRest: false } },
			bake: { lights: false },
			localLights: []
		})
	})

	it('ignores the legacy keys, even where they would add a light', () => {
		const resolved = resolveLighting({
			lighting: { environment: { map: 'outdoor-noon' } },
			environment: { preset: 'night-city', background: true },
			shadows: { enabled: true, ao: true }
		})
		expect(resolved.environment.map).toBe('outdoor-noon')
		expect(resolved.lights).toEqual([])
		expect(resolved.ground.enabled).toBe(false)
		expect(resolved.background).toEqual({ type: 'none' })
		expect(resolved.occlusion.mode).toBe('off')
	})

	it('keeps up to three lights in the order saved', () => {
		const roles = resolveLighting({
			lighting: {
				lights: [{ role: 'rim' }, { role: 'key' }, { role: 'fill' }]
			}
		}).lights.map((light) => light.role)
		expect(roles).toEqual(['rim', 'key', 'fill'])
	})

	it('fills an environment background and passes a valid stage through', () => {
		expect(
			resolveLighting({ lighting: { background: { type: 'environment' } } })
				.background
		).toEqual({ type: 'environment', intensity: 1, blur: 0.5 })
		const stage = {
			type: 'gradient',
			top: '#ffffff',
			bottom: '#d4d4d8'
		} as const
		expect(
			resolveLighting({ lighting: { background: stage } }).background
		).toEqual(stage)
	})

	it('shows no stage whose color is anything but #rrggbb hex', () => {
		expect(
			resolveLighting({
				lighting: {
					background: { type: 'color', color: 'red;background:url(x)' }
				}
			}).background
		).toEqual({ type: 'none' })
	})

	it('keeps the choice to bake the lights', () => {
		expect(
			resolveLighting({ lighting: { bake: { lights: true } } }).bake
		).toEqual({ lights: true })
	})

	it('keeps a default where a field is present but undefined', () => {
		const resolved = resolveLighting({
			lighting: {
				environment: { intensity: undefined },
				lights: [{ role: 'key', azimuth: undefined, elevation: 10 }],
				occlusion: { live: { intensity: undefined } }
			}
		})
		expect(resolved.environment.intensity).toBe(1)
		expect(resolved.lights[0].azimuth).toBe(45)
		expect(resolved.lights[0].elevation).toBe(10)
		expect(resolved.occlusion.live.intensity).toBe(1.4)
	})

	it('lights in white where a color is anything but #rrggbb hex', () => {
		expect(
			resolveLighting({
				lighting: { lights: [{ role: 'fill', color: 'red;x:url(y)' }] }
			}).lights[0].color
		).toBe('#ffffff')
	})
})

describe('resolveLighting for a scene saved before lighting', () => {
	it('lights a scene that names nothing with the default environment alone', () => {
		expect(resolveLighting()).toEqual({
			environment: {
				map: 'studio-natural',
				resolution: '1k',
				// Absent reads as the HDR every scene saved before it loads.
				quality: 'lossless',
				intensity: 1,
				rotation: 0
			},
			lights: [],
			ground: { enabled: false },
			background: { type: 'none' },
			occlusion: { mode: 'off', live: { intensity: 1.4, atRest: false } },
			bake: { lights: false },
			localLights: []
		})
	})

	it('carries the environment over exactly', () => {
		expect(
			resolveLighting({
				environment: {
					preset: 'outdoor-golden-hour',
					environmentResolution: '4k',
					environmentQuality: 'compressed',
					environmentIntensity: 0.6
				}
			}).environment
		).toEqual({
			map: 'outdoor-golden-hour',
			resolution: '4k',
			quality: 'compressed',
			intensity: 0.6,
			rotation: 0
		})
	})

	it('adds no light while shadows were off, so the scene looks as it did', () => {
		const resolved = resolveLighting({
			shadows: { enabled: false, light: { position: [3, 2, 1] } }
		})
		expect(resolved.lights).toEqual([])
		expect(resolved.ground.enabled).toBe(false)
	})

	it("turns the shadow's own light into the key, at its default overhead place", () => {
		const resolved = resolveLighting({ shadows: { enabled: true } })
		expect(resolved.ground.enabled).toBe(true)
		expect(resolved.lights).toHaveLength(1)
		const [key] = resolved.lights
		expect(key.role).toBe('key')
		expect(key.elevation).toBeCloseTo(90)
		// A 0.8-wide jitter box at distance 2.5 spans 2 * atan(0.4 / 2.5).
		expect(key.size).toBeCloseTo(18.18, 1)
	})

	it('points the key where the old light stood', () => {
		const [key] = resolveLighting({
			shadows: { enabled: true, light: { position: [3, 2, 1], radius: 0.4 } }
		}).lights
		expect(key.azimuth).toBeCloseTo(71.57, 1)
		expect(key.elevation).toBeCloseTo(32.31, 1)
		expect(key.size).toBeCloseTo(6.12, 1)
	})

	it('makes a lighter legacy shadow a weaker key', () => {
		const strength = (light: { ambient: number }, opacity: number) =>
			resolveLighting({ shadows: { enabled: true, light, opacity } }).lights[0]
				.intensity
		// 0.7 of the light blocked, drawn at 0.3: 0.21 of the ground's light.
		expect(strength({ ambient: 0.3 }, 0.3)).toBeCloseTo(0.21 / 0.79)
		expect(strength({ ambient: 0.6 }, 0.9)).toBeCloseTo(0.36 / 0.64)
		expect(strength({ ambient: 0.6 }, 0.9)).toBeLessThan(
			strength({ ambient: 0.3 }, 0.9)
		)
	})

	it('asks more of a low legacy light, which reaches the ground at a slant', () => {
		const [key] = resolveLighting({
			shadows: {
				enabled: true,
				light: { position: [1, 1, 0], ambient: 0.6 },
				opacity: 0.9
			}
		}).lights
		expect(key.intensity).toBeCloseTo(0.36 / 0.64 / Math.SQRT1_2)
	})

	it('never gives a migrated key more than the whole environment', () => {
		// The darkest preset and the default would otherwise ask for 11x and 1.7x.
		for (const [ambient, opacity] of [
			[0.08, 1],
			[0.3, 0.9],
			[0, 1]
		]) {
			const [key] = resolveLighting({
				shadows: { enabled: true, light: { ambient }, opacity }
			}).lights
			expect(key.intensity).toBe(1)
		}
	})

	it('gives no strength to a light that carried none', () => {
		const [key] = resolveLighting({
			shadows: { enabled: true, light: { ambient: 2 } }
		}).lights
		expect(key.intensity).toBe(0)
	})

	it('keeps live ambient occlusion only where the viewer drew it: with shadows on', () => {
		expect(
			resolveLighting({ shadows: { enabled: false, ao: true } }).occlusion.mode
		).toBe('off')
		expect(
			resolveLighting({
				shadows: { enabled: true, ao: true, aoIntensity: 2, aoAtRest: true }
			}).occlusion
		).toEqual({ mode: 'live', live: { intensity: 2, atRest: true } })
	})

	it('maps the background: the map wins, then the stage, then nothing', () => {
		const stage = { type: 'color', color: '#f4f4f5' } as const
		expect(
			resolveLighting({
				environment: {
					background: true,
					backgroundIntensity: 0.8,
					backgroundBlurriness: 0.2,
					backdrop: stage
				}
			}).background
		).toEqual({ type: 'environment', intensity: 0.8, blur: 0.2 })
		expect(
			resolveLighting({ environment: { background: false, backdrop: stage } })
				.background
		).toEqual(stage)
		expect(
			resolveLighting({
				environment: { backdrop: { type: 'color', color: 'tomato' } }
			}).background
		).toEqual({ type: 'none' })
	})
})

describe('aimLegacyLight', () => {
	it('turns the light and keeps its distance, which is its size', () => {
		const aimed = aimLegacyLight([0, 3, 4], [2, 0, 0])
		expect(aimed).toEqual([5, 0, 0])
		const before = resolveLighting({
			shadows: { enabled: true, light: { position: [0, 3, 4] } }
		}).lights[0]
		const after = resolveLighting({
			shadows: { enabled: true, light: { position: aimed } }
		}).lights[0]
		expect(after.size).toBeCloseTo(before.size)
		expect(after.azimuth).toBeCloseTo(90)
	})

	it('keeps the default distance for a light never moved', () => {
		const aimed = aimLegacyLight(undefined, [0, 0, 7])
		expect(Math.hypot(...aimed)).toBeCloseTo(
			Math.hypot(...LEGACY_LIGHTING_DEFAULTS.lightPosition)
		)
	})
})

describe('aimLight', () => {
	const toward = (azimuth: number, elevation: number) => {
		const a = (azimuth * Math.PI) / 180
		const e = (elevation * Math.PI) / 180
		return [
			Math.sin(a) * Math.cos(e) * 3,
			Math.sin(e) * 3,
			Math.cos(a) * Math.cos(e) * 3
		] as [number, number, number]
	}

	it('reads the direction a point stands in', () => {
		const aimed = aimLight(toward(70, 35), 0)
		expect(aimed.azimuth).toBeCloseTo(70)
		expect(aimed.elevation).toBeCloseTo(35)
	})

	it('stores the azimuth on the map, before the environment turns it', () => {
		// The viewer draws a light at azimuth + rotation.
		expect(aimLight(toward(100, 20), 60).azimuth).toBeCloseTo(40)
		expect(aimLight(toward(-170, 20), 60).azimuth).toBeCloseTo(130)
	})
})

describe('resolveLighting for local lights', () => {
	const glow = (id: string, extra: object = {}) => ({
		id,
		type: 'glow' as const,
		position: [0, 1, 0] as [number, number, number],
		...extra
	})

	it('reads a scene saved before local lights, or before lighting, as none', () => {
		expect(resolveLighting({ lighting: {} }).localLights).toEqual([])
		expect(resolveLighting({}).localLights).toEqual([])
		expect(resolveLighting({ shadows: { enabled: true } }).localLights).toEqual(
			[]
		)
	})

	it('fills every field a light leaves out', () => {
		expect(
			resolveLighting({ lighting: { localLights: [glow('a')] } }).localLights
		).toEqual([
			{
				id: 'a',
				type: 'glow',
				enabled: true,
				position: [0, 1, 0],
				// Straight down from where it stands.
				target: [0, 0, 0],
				intensity: 1,
				color: '#ffffff',
				reach: 2,
				beam: 45,
				softness: 0.5,
				// No beam in the air unless asked for.
				beamVisible: false,
				haze: 0.4
			}
		])
	})

	it('keeps what a light sets, its name included', () => {
		const spot = {
			id: 'shelf',
			name: 'Shelf',
			type: 'spot' as const,
			enabled: false,
			position: [0.4, 1.2, 0] as [number, number, number],
			target: [0.4, 0, 0.1] as [number, number, number],
			intensity: 2,
			color: '#ffd9a8',
			reach: 0.9,
			beam: 30,
			softness: 0.2,
			beamVisible: true,
			haze: 0.8
		}
		expect(
			resolveLighting({ lighting: { localLights: [spot] } }).localLights
		).toEqual([spot])
	})

	it('drops a light it cannot place and draws the rest', () => {
		const stored = [
			null,
			{ type: 'glow', position: [0, 0, 0] },
			{ id: 'b', type: 'area', position: [0, 0, 0] },
			{ id: 'c', type: 'glow', position: [0, Number.NaN, 0] },
			{ id: 'd', type: 'glow', position: [0, 0] },
			glow('kept'),
			glow('kept')
		]
		const ids = resolveLighting({
			lighting: { localLights: stored as never }
		}).localLights.map((light) => light.id)
		expect(ids).toEqual(['kept'])
	})

	it('falls back field by field where a readable light holds a bad value', () => {
		const [light] = resolveLighting({
			lighting: {
				localLights: [
					glow('a', {
						target: ['x', 0, 0],
						color: 'tomato',
						intensity: -1,
						reach: 0,
						beam: 400,
						softness: -3,
						enabled: 'yes',
						beamVisible: 'on',
						haze: 7
					})
				] as never
			}
		}).localLights
		expect(light).toMatchObject({
			target: [0, 0, 0],
			color: '#ffffff',
			intensity: 0,
			reach: 2,
			beam: 160,
			softness: 0,
			enabled: true,
			beamVisible: false,
			haze: 1
		})
	})

	it(`draws at most ${MAX_LOCAL_LIGHTS}, in the order saved`, () => {
		const ids = resolveLighting({
			lighting: {
				localLights: ['a', 'b', 'c', 'd', 'e'].map((id) => glow(id))
			}
		}).localLights.map((light) => light.id)
		expect(ids).toEqual(['a', 'b', 'c', 'd'])
	})

	it('leaves both bake signatures as they were: local lights are never baked', () => {
		const lighting = {
			lights: [{ role: 'key' as const, azimuth: 30 }],
			ground: { enabled: true },
			bake: { lights: true }
		}
		const without = resolveLighting({ lighting })
		const withLocal = resolveLighting({
			lighting: { ...lighting, localLights: [glow('a'), glow('b')] }
		})
		expect(withLocal.localLights).toHaveLength(2)
		expect(bakedLightsSignature(withLocal)).toBe(bakedLightsSignature(without))
		expect(groundBakeSignatureOptions(withLocal)).toEqual(
			groundBakeSignatureOptions(without)
		)
	})
})
