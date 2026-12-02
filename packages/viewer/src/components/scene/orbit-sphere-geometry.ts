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
 * (degrees) on the sphere of `radius` around `center`: four paths that
 * start at the knob, two along its turn and two along its height, each
 * `span` degrees of the sphere long. The height ones stop at `range`, and
 * one already there is left out. Drawn fading from the knob, they say
 * where it can go without the whole circle.
 */
export function orbitArcPaths(
	center: Vector3,
	radius: number,
	azimuth: number,
	elevation: number,
	span: number,
	range: ElevationRange
): Vector3[][] {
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
	return [turn(1), turn(-1), height(1), height(-1)].filter(
		(line) => line.length > 1
	)
}

/**
 * The trail of a drag: the shortest way over the sphere around `center`
 * from where the knob started to where it is, its radius eased between the
 * two.
 */
export function orbitTrailPoints(
	center: Vector3,
	from: Vector3,
	to: Vector3
): Vector3[] {
	const start = from.clone().sub(center)
	const end = to.clone().sub(center)
	const startLength = start.length()
	const endLength = end.length()
	if (startLength === 0 || endLength === 0) return [from.clone(), to.clone()]
	start.divideScalar(startLength)
	end.divideScalar(endLength)
	const angle = start.angleTo(end)
	const points: Vector3[] = []
	const steps = Math.max(2, Math.ceil((angle / Math.PI) * SEGMENTS))
	for (let index = 0; index <= steps; index++) {
		const share = index / steps
		// Slerp; near a zero angle the straight blend is exact enough.
		const direction =
			angle < 1e-6
				? start.clone().lerp(end, share)
				: start
						.clone()
						.multiplyScalar(Math.sin((1 - share) * angle) / Math.sin(angle))
						.addScaledVector(end, Math.sin(share * angle) / Math.sin(angle))
		points.push(
			direction
				.normalize()
				.multiplyScalar(startLength + (endLength - startLength) * share)
				.add(center)
		)
	}
	return points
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
