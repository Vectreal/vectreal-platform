import { ENVIRONMENT_LIGHTS, type EnvironmentLight } from './environment-lights'

import type { EnvironmentKey, SceneLight } from '../types'

/** A light turned this close to a bright spot, in degrees, stands on it. */
const TAKEN_WITHIN = 12

/** Degrees between two turns, the short way round. */
const turnBetween = (a: number, b: number) =>
	Math.abs(((((a - b + 180) % 360) + 360) % 360) - 180)

/**
 * `map`'s brightest bright spot with no light standing on it, or undefined
 * when every one is taken or the map has none. Only the turn counts: a setup
 * raises a light off its spot (`onRegion`'s elevation) and it still stands
 * there, lighting that side. Lights and spots are both placed relative to the
 * map, so the environment's own turn does not matter.
 */
export function freeBrightSpot(
	map: EnvironmentKey,
	lights: readonly Required<Pick<SceneLight, 'azimuth'>>[]
): EnvironmentLight | undefined {
	const spots: readonly EnvironmentLight[] = ENVIRONMENT_LIGHTS[map]
	return spots.find((spot) =>
		lights.every(
			(light) => turnBetween(spot.azimuth, light.azimuth) > TAKEN_WITHIN
		)
	)
}
