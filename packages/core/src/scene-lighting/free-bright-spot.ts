import { ENVIRONMENT_LIGHTS, type EnvironmentLight } from './environment-lights'

import type { EnvironmentKey, SceneLight } from '../types'

const RADIANS = Math.PI / 180

/** A light this close to a bright spot, in degrees, stands on it. */
const TAKEN_WITHIN = 12

/** The angle in degrees between two directions given as azimuth and elevation. */
const degreesBetween = (
	a: Pick<EnvironmentLight, 'azimuth' | 'elevation'>,
	b: Pick<EnvironmentLight, 'azimuth' | 'elevation'>
) => {
	const cos =
		Math.sin(a.elevation * RADIANS) * Math.sin(b.elevation * RADIANS) +
		Math.cos(a.elevation * RADIANS) *
			Math.cos(b.elevation * RADIANS) *
			Math.cos((a.azimuth - b.azimuth) * RADIANS)
	return Math.acos(Math.min(1, Math.max(-1, cos))) / RADIANS
}

/**
 * `map`'s brightest bright spot with no light standing on it, or undefined
 * when every one is taken or the map has none. Lights and spots are both
 * placed relative to the map, so the environment's turn does not matter.
 */
export function freeBrightSpot(
	map: EnvironmentKey,
	lights: readonly Required<Pick<SceneLight, 'azimuth' | 'elevation'>>[]
): EnvironmentLight | undefined {
	const spots: readonly EnvironmentLight[] = ENVIRONMENT_LIGHTS[map]
	return spots.find((spot) =>
		lights.every((light) => degreesBetween(spot, light) > TAKEN_WITHIN)
	)
}
