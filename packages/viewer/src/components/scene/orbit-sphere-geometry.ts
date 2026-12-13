import { Vector3 } from 'three'

import type { ElevationRange } from './camera-handles-geometry'

/**
 * The lines of the orbit sphere: what every knob in the scene (a camera, a
 * studio light, a local light) travels on, drawn the same way for each.
 */

const RADIANS = Math.PI / 180
const SEGMENTS = 96

/** A point at `radius` around `center`, at a turn (radians) and height (degrees). */
export function pointOnSphere(
	center: Vector3,
	radius: number,
	azimuth: number,
	elevation: number
): Vector3 {
	const level = Math.cos(elevation * RADIANS) * radius
	return new Vector3(
		center.x + Math.sin(azimuth) * level,
		center.y + Math.sin(elevation * RADIANS) * radius,
		center.z + Math.cos(azimuth) * level
	)
}

const ARC_STEPS = 24

/**
 * The orbit arcs through a knob at `azimuth` (radians) and `elevation`
 * (degrees) on the sphere of `radius` around `center`: paths that start at
 * the knob, two along its turn and up to two along its height, each `span`
 * degrees of the sphere long. The height ones stop at `range`, and one
 * already there is left out. Drawn fading from the knob, they say where it
 * can go without the whole circle; kept per axis, so a handle that moves
 * one axis lights only its own.
 */
export function orbitArcPaths(
	center: Vector3,
	radius: number,
	azimuth: number,
	elevation: number,
	span: number,
	range: ElevationRange
): { turn: Vector3[][]; height: Vector3[][] } {
	const path = (at: (share: number) => Vector3) =>
		Array.from({ length: ARC_STEPS + 1 }, (_, step) => at(step / ARC_STEPS))
	// Along the level circle, a turn covers less of the sphere the higher
	// it is; held to a fifth of it near the poles.
	const turnPerDegree = RADIANS / Math.max(0.2, Math.cos(elevation * RADIANS))
	const turn = (sign: number) =>
		path((share) =>
			pointOnSphere(
				center,
				radius,
				azimuth + sign * share * span * turnPerDegree,
				elevation
			)
		)
	const height = (sign: number) => {
		const to = Math.min(
			range.highest,
			Math.max(range.lowest, elevation + sign * span)
		)
		return to === elevation
			? []
			: path((share) =>
					pointOnSphere(
						center,
						radius,
						azimuth,
						elevation + (to - elevation) * share
					)
				)
	}
	return {
		turn: [turn(1), turn(-1)],
		height: [height(1), height(-1)].filter((line) => line.length > 1)
	}
}

/**
 * The whole of a knob's orbit while it is dragged: the level circle it
 * turns on, at its height, and the arc it climbs, at its turn, from the
 * lowest to the highest `range` lets it reach.
 */
export function orbitGuidePaths(
	center: Vector3,
	radius: number,
	azimuth: number,
	elevation: number,
	range: ElevationRange
): { turn: Vector3[]; height: Vector3[] } {
	const turn = Array.from({ length: SEGMENTS + 1 }, (_, step) =>
		pointOnSphere(center, radius, (step / SEGMENTS) * Math.PI * 2, elevation)
	)
	const steps = Math.max(
		2,
		Math.ceil(((range.highest - range.lowest) / 360) * SEGMENTS)
	)
	const height = Array.from({ length: steps + 1 }, (_, step) =>
		pointOnSphere(
			center,
			radius,
			azimuth,
			range.lowest + ((range.highest - range.lowest) * step) / steps
		)
	)
	return { turn, height }
}

/**
 * A detent: a value that catches on the nearest of `places` within `catches`
 * of it, and stays caught on `held` until it is `releases` away. Returns the
 * place it is caught on, or null. The values share one unit (degrees, say);
 * `releases` past `catches` keeps a drag from flickering at the edge.
 */
export function caughtDetent(
	value: number,
	places: readonly number[],
	catches: number,
	releases: number,
	held: number | null
): number | null {
	if (held !== null && Math.abs(value - held) <= releases) return held
	let caught: number | null = null
	let nearest = catches
	for (const place of places) {
		const off = Math.abs(value - place)
		if (off <= nearest) {
			nearest = off
			caught = place
		}
	}
	return caught
}
