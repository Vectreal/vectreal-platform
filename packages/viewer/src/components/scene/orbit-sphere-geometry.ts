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

/** An arc at one turn, from one height to another, in degrees. */
function arc(
	center: Vector3,
	radius: number,
	azimuth: number,
	from: number,
	to: number
): Vector3[] {
	const points: Vector3[] = []
	for (let index = 0; index <= SEGMENTS; index++) {
		const elevation = from + ((to - from) * index) / SEGMENTS
		points.push(pointOnSphere(center, radius, azimuth, elevation))
	}
	return points
}

/**
 * The wire sphere around `center`: the equator at the center's height and
 * two meridians, front to back and left to right. With `dome`, only the
 * upper half, its base the equator.
 */
export function orbitSphereLines(
	center: Vector3,
	radius: number,
	{ dome = false } = {}
): Vector3[][] {
	const lowest = dome ? 0 : -90
	const equator: Vector3[] = []
	for (let index = 0; index <= SEGMENTS; index++) {
		equator.push(
			pointOnSphere(center, radius, (index / SEGMENTS) * Math.PI * 2, 0)
		)
	}
	// Each meridian runs over the top from one side to the other: up the
	// front half, then down the back.
	const meridian = (azimuth: number) => [
		...arc(center, radius, azimuth, lowest, 90),
		...arc(center, radius, azimuth + Math.PI, 90, lowest).slice(1)
	]
	return [equator, meridian(0), meridian(Math.PI / 2)]
}

/**
 * The turn arc: the vertical arc through the knob at `azimuth`, across the
 * heights it may reach (`range`). Dragging along it changes the height only.
 */
export function turnArcPoints(
	center: Vector3,
	radius: number,
	azimuth: number,
	range: ElevationRange
): Vector3[] {
	return arc(center, radius, azimuth, range.lowest, range.highest)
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

/** A place a knob catches on: a turn (radians) and height (degrees). */
export interface OrbitPlace {
	azimuth: number
	elevation: number
}

/** The angle between two places on a sphere, in degrees. */
export function placeAngle(a: OrbitPlace, b: OrbitPlace): number {
	const origin = new Vector3()
	return (
		pointOnSphere(origin, 1, a.azimuth, a.elevation).angleTo(
			pointOnSphere(origin, 1, b.azimuth, b.elevation)
		) / RADIANS
	)
}

/**
 * `caughtDetent` for places on a sphere: the index of the nearest of
 * `places` within `catches` degrees of `place`, held on `held` until it is
 * `releases` away. Null when none catches.
 */
export function caughtPlace(
	place: OrbitPlace,
	places: readonly OrbitPlace[],
	catches: number,
	releases: number,
	held: number | null
): number | null {
	if (
		held !== null &&
		places[held] &&
		placeAngle(place, places[held]) <= releases
	) {
		return held
	}
	let caught: number | null = null
	let nearest = catches
	places.forEach((candidate, index) => {
		const off = placeAngle(place, candidate)
		if (off <= nearest) {
			nearest = off
			caught = index
		}
	})
	return caught
}
