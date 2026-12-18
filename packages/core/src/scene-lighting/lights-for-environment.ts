import { ENVIRONMENT_LIGHTS, type EnvironmentLight } from './environment-lights'

import type { EnvironmentKey, SceneLight, SceneLightRole } from '../types'

/*
  Every number here decides the lights a new scene is saved with, and the
  Lighting tool recognizes a scene whose lights still follow its map by
  comparing them with what this returns. Changing one, or re-measuring the
  maps (`measure-environment-lights.ts`), leaves scenes saved before reading
  "Custom": their lights and look stay as they are, and a map switch keeps
  them, as it does for lights the author placed.
*/

/** Roles in brightness order: the brightest region keys, the next fills. */
const ROLES: readonly SceneLightRole[] = ['key', 'fill', 'rim']

/**
 * A region lights the scene when it holds at least this share of the
 * brightest region's light. Below it, a highlight is a reflection detail, not
 * a light the eye reads as one: a studio's third softbox counts, a sunlit
 * map's glints off a building do not.
 */
const MIN_RELATIVE_SHARE = 0.2

/**
 * Degrees of azimuth a region must stand from every light already placed. A
 * second softbox beside the key adds a second shadow pointing the same way
 * rather than lifting the key's, so it is left to the map's own light.
 */
const MIN_SEPARATION = 45

/** The key's strength, relative to the environment's own light. */
const KEY_INTENSITY = 0.8

/**
 * The most each role may give, as a share of the key, the balance the setups
 * keep: a fill lifts the key's shadow without washing it out, a rim stays an
 * accent. Below these, a light follows its region's share of the key's.
 */
const MAX_SHARE_OF_KEY: Record<SceneLightRole, number> = {
	key: 1,
	fill: 0.4,
	rim: 0.75
}

/**
 * Floors so the lights cast a shadow the model stands on. A sun is under a
 * degree across and can sit on the horizon: as measured, its shadow would be a
 * hard line running off the ground. Ten degrees is where the Golden hour setup
 * holds its low sun. Each role keeps the size the setups give it: a key may
 * stay as crisp as a sun, a fill is broad so it lifts the shadow rather than
 * casting its own, a rim is a small accent.
 */
const MIN_ELEVATION = 10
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

/** Degrees between two azimuths, 0 to 180. */
const azimuthGap = (a: number, b: number) => {
	const gap = Math.abs(a - b) % 360
	return gap > 180 ? 360 - gap : gap
}

/**
 * The lights `map` itself holds, placed on its bright regions: one for a sun,
 * two or three for a studio, as many as the map has regions bright enough and
 * far enough apart to read as lights of their own. Each stands on its region,
 * raised to at least ten degrees, so its highlight lands on the reflection of
 * the map's own light and its shadow falls the way that light would cast it.
 */
export function lightsForEnvironment(map: EnvironmentKey): SceneLight[] {
	const regions: readonly EnvironmentLight[] = ENVIRONMENT_LIGHTS[map]
	const [brightest] = regions
	if (!brightest) return [{ ...OVERHEAD }]

	const placed: EnvironmentLight[] = []
	for (const region of regions) {
		if (placed.length === ROLES.length) break
		if (region.share < brightest.share * MIN_RELATIVE_SHARE) continue
		const apart = placed.every(
			(light) => azimuthGap(light.azimuth, region.azimuth) >= MIN_SEPARATION
		)
		if (apart) placed.push(region)
	}

	return placed.map((region, index) => {
		const role = ROLES[index]
		const shareOfKey = Math.min(
			region.share / brightest.share,
			MAX_SHARE_OF_KEY[role]
		)
		return {
			role,
			azimuth: region.azimuth,
			elevation: Math.max(region.elevation, MIN_ELEVATION),
			size: Math.max(region.size, MIN_SIZE[role]),
			intensity: KEY_INTENSITY * shareOfKey
		}
	})
}
