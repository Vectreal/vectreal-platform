import { ENVIRONMENT_LIGHTS, type EnvironmentLight } from './environment-lights'

import type { EnvironmentKey, SceneLight, SceneLightRole } from '../types'

/** Roles in brightness order: the brightest region keys, the next fills. */
const ROLES: readonly SceneLightRole[] = ['key', 'fill', 'rim']

/**
 * A region lights the scene when it holds at least this share of the
 * brightest region's light. Below it, a highlight is a reflection detail, not
 * a light the eye reads as one: a studio's third softbox counts, a sunlit
 * map's glints off a building do not.
 */
const MIN_RELATIVE_SHARE = 0.2

/** The brightest region's strength; the others follow from their shares. */
const KEY_INTENSITY = 0.8

/**
 * Floors so the lights cast a shadow the model stands on. A sun is under a
 * degree across and sits near the horizon at golden hour: as measured, its
 * shadow would be a hard line several times the model's length. At 20 degrees
 * a shadow is under three times the model's height. Each role keeps the size
 * the setups give it: a key may stay as crisp as a sun, a fill is broad so it
 * lifts the shadow rather than casting its own, a rim is a small accent.
 */
const MIN_ELEVATION = 20
const MIN_SIZE: Record<SceneLightRole, number> = { key: 2, fill: 40, rim: 8 }

/**
 * For a map with no bright region, an overcast sky: one broad light from
 * above, so the model still sits on a soft shadow rather than floating.
 */
const OVERHEAD: SceneLight = {
	role: 'key',
	azimuth: 0,
	elevation: 80,
	size: 40,
	intensity: 0.5
}

/**
 * The lights `map` itself holds, placed on its bright regions: one for a sun,
 * two or three for a studio, as many as the map has regions bright enough to
 * read as a light. Their highlights land on the reflections of the map's own
 * lights and their shadows fall the way those lights would cast them.
 */
export function lightsForEnvironment(map: EnvironmentKey): SceneLight[] {
	const regions: readonly EnvironmentLight[] = ENVIRONMENT_LIGHTS[map]
	const [brightest] = regions
	if (!brightest) return [{ ...OVERHEAD }]

	return regions
		.filter((region) => region.share >= brightest.share * MIN_RELATIVE_SHARE)
		.slice(0, ROLES.length)
		.map((region, index) => {
			const role = ROLES[index]
			return {
				role,
				azimuth: region.azimuth,
				elevation: Math.max(region.elevation, MIN_ELEVATION),
				size: Math.max(region.size, MIN_SIZE[role]),
				intensity: KEY_INTENSITY * (region.share / brightest.share)
			}
		})
}
