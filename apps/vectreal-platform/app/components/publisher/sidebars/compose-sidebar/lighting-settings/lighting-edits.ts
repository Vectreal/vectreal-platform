import {
	freeBrightSpot,
	LIGHTING_SETUPS,
	lightsForEnvironment,
	litLights,
	resolveLighting,
	type EnvironmentKey,
	type LightingSettings,
	type LightingSetup,
	type SceneLight,
	type SceneLightingBackground,
	type SceneLightRole,
	type SceneLocalLight,
	type SceneLocalLightType
} from '@vctrl/core'

import type { StudioFinishPlan } from '../../../../../workers/publish-export.worker.types'

/** The order lights are listed and stored in. */
export const LIGHT_ROLES: readonly SceneLightRole[] = ['key', 'fill', 'rim']

/*
  The parts of the lighting a setup decides. A setup is still the same setup
  turned, or at another resolution or quality, so none counts against a match. The
  background, ambient occlusion and what is baked are composition: a setup
  leaves them alone and matches with them changed. Picking a setup does set its own turn.
*/
const lookOf = (lighting: LightingSettings) => {
	const { environment, lights, ground } = resolveLighting({ lighting })
	return JSON.stringify({
		map: environment.map,
		intensity: environment.intensity,
		lights: [...lights].sort(
			(a, b) => LIGHT_ROLES.indexOf(a.role) - LIGHT_ROLES.indexOf(b.role)
		),
		ground
	})
}

/** The setup `lighting` is, or undefined once it has been edited away from one. */
export function matchingSetup(
	lighting: LightingSettings
): LightingSetup | undefined {
	const look = lookOf(lighting)
	return LIGHTING_SETUPS.find((setup) => lookOf(setup.lighting) === look)
}

const lightsOf = (lights: readonly SceneLight[]) =>
	JSON.stringify(
		[...lights].sort(
			(a, b) => LIGHT_ROLES.indexOf(a.role) - LIGHT_ROLES.indexOf(b.role)
		)
	)

/**
 * Whether the lights are still the ones the map itself holds
 * (`lightsForEnvironment`), untouched since: what a new scene starts with.
 */
export function followsEnvironment(lighting: LightingSettings): boolean {
	const { environment, lights } = resolveLighting({ lighting })
	// Both resolved, so a default either side leaves out compares as filled.
	const derived = resolveLighting({
		lighting: { ...lighting, lights: lightsForEnvironment(environment.map) }
	}).lights
	return lightsOf(lights) === lightsOf(derived)
}

/**
 * The lighting on another map. Lights that follow the map move to the new
 * map's own bright regions, one for a sun, two or three for a studio; lights
 * the author placed or a setup chose stay as they are.
 */
export function withEnvironmentMap(
	lighting: LightingSettings,
	map: EnvironmentKey
): LightingSettings {
	const follows = followsEnvironment(lighting)
	return {
		...lighting,
		environment: { ...lighting.environment, map },
		...(follows ? { lights: lightsForEnvironment(map) } : {})
	}
}

/**
 * `setup`'s look, keeping the author's resolution, quality, background,
 * occlusion, bake and local lights. A setup is the environment and the studio
 * lights; the lights placed in the scene stay where the author put them.
 */
export function withSetup(
	lighting: LightingSettings,
	setup: LightingSetup
): LightingSettings {
	return {
		...setup.lighting,
		environment: {
			...setup.lighting.environment,
			resolution: lighting.environment?.resolution,
			quality: lighting.environment?.quality
		},
		background: lighting.background ?? setup.lighting.background,
		occlusion: lighting.occlusion,
		bake: lighting.bake,
		localLights: lighting.localLights
	}
}

/** The lighting with the light of `role` changed by `change`. */
export function withLight(
	lighting: LightingSettings,
	role: SceneLightRole,
	change: Partial<Omit<SceneLight, 'role'>>
): LightingSettings {
	return {
		...lighting,
		lights: (lighting.lights ?? []).map((light) =>
			light.role === role ? { ...light, ...change } : light
		)
	}
}

/*
  How a new light of each role starts: a broad, dim fill and a small, bright
  rim. Where a map has no free bright spot, the light stands where that role
  belongs relative to the key: the fill across from it, the rim behind the
  model.
*/
const NEW_LIGHT: Record<
	SceneLightRole,
	Omit<SceneLight, 'role' | 'azimuth'> & { offset: number }
> = {
	key: { offset: 0, elevation: 45, size: 20, intensity: 1 },
	fill: { offset: -110, elevation: 25, size: 60, intensity: 0.3 },
	rim: { offset: 160, elevation: 35, size: 15, intensity: 0.8 }
}

const DEFAULT_KEY_AZIMUTH = 45

/** Wraps degrees into [-180, 180). */
export const wrapDegrees = (degrees: number) =>
	((((degrees + 180) % 360) + 360) % 360) - 180

/**
 * The lighting with a light of `role` added, unless it has one already. It
 * stands on the map's brightest bright spot no light (on or off) stands on,
 * so its highlight and shadow agree with the map, else where the role
 * belongs relative to the key.
 */
export function withLightAdded(
	lighting: LightingSettings,
	role: SceneLightRole
): LightingSettings {
	const lights = lighting.lights ?? []
	if (lights.some((light) => light.role === role)) return lighting

	const { offset, ...light } = NEW_LIGHT[role]
	const resolved = resolveLighting({ lighting })
	const spot = freeBrightSpot(resolved.environment.map, resolved.lights)
	const keyAzimuth =
		lights.find((light) => light.role === 'key')?.azimuth ?? DEFAULT_KEY_AZIMUTH
	const added: SceneLight = spot
		? { role, ...light, azimuth: spot.azimuth, elevation: spot.elevation }
		: { role, ...light, azimuth: wrapDegrees(keyAzimuth + offset) }

	return {
		...lighting,
		lights: [...lights, added].sort(
			(a, b) => LIGHT_ROLES.indexOf(a.role) - LIGHT_ROLES.indexOf(b.role)
		)
	}
}

/** The lighting without its light of `role`. */
export function withLightRemoved(
	lighting: LightingSettings,
	role: SceneLightRole
): LightingSettings {
	return {
		...lighting,
		lights: (lighting.lights ?? []).filter((light) => light.role !== role)
	}
}

/** The lighting with the local light `id` changed by `change`. */
export function withLocalLight(
	lighting: LightingSettings,
	id: string,
	change: Partial<Omit<SceneLocalLight, 'id'>>
): LightingSettings {
	return {
		...lighting,
		localLights: (lighting.localLights ?? []).map((light) =>
			light.id === id ? { ...light, ...change } : light
		)
	}
}

/**
 * The lighting with the local light `id` shining as `type`: all around (a
 * glow) or one way (a spot). A light turned to shine one way with no aim of
 * its own aims at `center`, the model's, rather than straight down.
 */
export function withLocalLightShining(
	lighting: LightingSettings,
	id: string,
	type: SceneLocalLightType,
	center: [number, number, number] | undefined
): LightingSettings {
	const light = lighting.localLights?.find((entry) => entry.id === id)
	const aim = type === 'spot' && !light?.target && center
	return withLocalLight(lighting, id, { type, ...(aim && { target: center }) })
}

/** The lighting with `light` added after the local lights it has. */
export function withLocalLightAdded(
	lighting: LightingSettings,
	light: SceneLocalLight
): LightingSettings {
	return {
		...lighting,
		localLights: [...(lighting.localLights ?? []), light]
	}
}

/** The lighting without the local light `id`. */
export function withLocalLightRemoved(
	lighting: LightingSettings,
	id: string
): LightingSettings {
	return {
		...lighting,
		localLights: (lighting.localLights ?? []).filter((light) => light.id !== id)
	}
}

export type BackgroundType = SceneLightingBackground['type']

/** A light, neutral stage: a shadow reads on it without the stage competing. */
export const DEFAULT_STAGE_COLOR = '#f4f4f5'
export const DEFAULT_STAGE_GRADIENT = {
	top: '#fafafa',
	bottom: '#d4d4d8'
} as const

/**
 * The background of `type`: `previous` when it was that type already, so
 * switching back restores a stage the author picked, otherwise the default.
 */
export function backgroundOfType(
	type: BackgroundType,
	previous: SceneLightingBackground | undefined
): SceneLightingBackground {
	if (previous?.type === type) return previous
	switch (type) {
		case 'environment':
			return { type }
		case 'color':
			return { type, color: DEFAULT_STAGE_COLOR }
		case 'gradient':
			return { type, ...DEFAULT_STAGE_GRADIENT }
		case 'none':
			return { type }
	}
}

/**
 * The parts adding the studio finish turns on: depth when a material can take
 * it, and the studio lights when one can and a light is on to draw. Without a
 * plan, while it is still being made, every part is asked for. Depth that
 * cannot bake is left as it is (undefined), not switched to live.
 */
export function finishAddition(
	lighting: LightingSettings,
	plan: StudioFinishPlan | null
): { depth: true | undefined; lights: boolean } {
	const takes = (report: StudioFinishPlan['occlusion']) =>
		!plan || report.baked.length > 0
	return {
		depth: !plan || takes(plan.occlusion) ? true : undefined,
		lights:
			(!plan || takes(plan.lights)) &&
			litLights(resolveLighting({ lighting })).length > 0
	}
}

/**
 * `prev` without the studio finish: no studio lights baked, and baked depth
 * handed back to live occlusion, as the Lighting tool's Depth switch does.
 * Occlusion that was not baked stays as it was.
 */
export function withoutFinish(prev: LightingSettings): LightingSettings {
	return withFinish(prev, {
		depth: prev.occlusion?.mode === 'baked' ? false : undefined,
		lights: false
	})
}

/**
 * `prev` with studio finish's parts switched. Depth is baked occlusion, and
 * switching it off hands the occlusion back to live, the nearest thing to
 * what was baked: the one place the mode moves between live and baked.
 */
export function withFinish(
	prev: LightingSettings,
	finish: { depth?: boolean; lights?: boolean }
): LightingSettings {
	return {
		...prev,
		...(finish.depth !== undefined && {
			occlusion: { ...prev.occlusion, mode: finish.depth ? 'baked' : 'live' }
		}),
		...(finish.lights !== undefined && {
			bake: { ...prev.bake, lights: finish.lights }
		})
	}
}
