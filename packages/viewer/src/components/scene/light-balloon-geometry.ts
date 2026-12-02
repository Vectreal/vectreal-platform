import { Plane, Ray, Vector3 } from 'three'

import {
	MAX_HANDLE_ELEVATION,
	type ElevationRange
} from './camera-handles-geometry'
import { pointOnSphere } from './orbit-sphere-geometry'

const RADIANS = Math.PI / 180
const SEGMENTS = 96

/**
 * The balloon's radius, in multiples of the model's bounding radius: the
 * bounding sphere itself, which holds the model at any size. Display only:
 * studio lights are infinitely far, and only their direction reaches the
 * scene. The design's 1.3 ran past the Publisher's own framing of the model,
 * which put a high key light's knob off screen or under the Publisher's
 * header and tool bar; the bounding sphere keeps it lowest.
 */
export const BALLOON_RADIUS_FACTOR = 1

/** The heights a studio light may take: level to just short of overhead. */
export const BALLOON_RANGE: ElevationRange = {
	lowest: 0,
	highest: MAX_HANDLE_ELEVATION
}

/** The heights the balloon draws a circle at, in degrees: its base, 30° and 60°. */
const LATITUDES = [0, 30, 60]
/** A meridian every 45°. */
const MERIDIANS = 8

/** A circle around the vertical axis at `elevation` degrees. */
export function latitudePoints(
	center: Vector3,
	radius: number,
	elevation: number
): Vector3[] {
	const points: Vector3[] = []
	for (let index = 0; index <= SEGMENTS; index++) {
		points.push(
			pointOnSphere(center, radius, (index / SEGMENTS) * Math.PI * 2, elevation)
		)
	}
	return points
}

/** The arc from the base to the top at `azimuth` (radians). */
export function meridianPoints(
	center: Vector3,
	radius: number,
	azimuth: number
): Vector3[] {
	const points: Vector3[] = []
	for (let index = 0; index <= SEGMENTS / 4; index++) {
		points.push(
			pointOnSphere(center, radius, azimuth, (index / (SEGMENTS / 4)) * 90)
		)
	}
	return points
}

/**
 * The balloon's wire: its base ring, the 30° and 60° circles and a meridian
 * every 45°, the base first.
 */
export function balloonLines(center: Vector3, radius: number): Vector3[][] {
	return [
		...LATITUDES.map((elevation) => latitudePoints(center, radius, elevation)),
		...Array.from({ length: MERIDIANS }, (_, index) =>
			meridianPoints(center, radius, (index / MERIDIANS) * Math.PI * 2)
		)
	]
}

/** A place on the balloon a knob catches on, in degrees. */
export interface BalloonPlace {
	/** Degrees around the vertical axis, as the scene has it (turned). */
	azimuth: number
	/** Degrees above level. */
	elevation: number
	/** What the knob's label adds while caught ("Bright spot"). */
	name: string
}

/** The angle between two places on a sphere, in degrees. */
export function placeAngle(
	a: { azimuth: number; elevation: number },
	b: { azimuth: number; elevation: number }
): number {
	const one = pointOnSphere(new Vector3(), 1, a.azimuth * RADIANS, a.elevation)
	const two = pointOnSphere(new Vector3(), 1, b.azimuth * RADIANS, b.elevation)
	return one.angleTo(two) / RADIANS
}

/**
 * A detent on places rather than heights: the nearest of `places` within
 * `catches` degrees of `value`, held on `held` until `value` is `releases`
 * away from it, as `caughtDetent` does along one axis. Null when none.
 */
export function caughtPlace<P extends { azimuth: number; elevation: number }>(
	value: { azimuth: number; elevation: number },
	places: readonly P[],
	catches: number,
	releases: number,
	held: P | null
): P | null {
	// By value: a caller may rebuild its places on every move.
	if (held && placeAngle(value, held) <= releases) {
		return held
	}
	let caught: P | null = null
	let nearest = catches
	for (const place of places) {
		const off = placeAngle(value, place)
		if (off <= nearest) {
			nearest = off
			caught = place
		}
	}
	return caught
}

/**
 * Where the two Turn grips sit: on the base ring at its left and right edge
 * as seen from `eye`, so they stay at the sides however the view turns.
 */
export function turnGripPoints(
	center: Vector3,
	radius: number,
	eye: Vector3
): [Vector3, Vector3] {
	const toEye = eye.clone().sub(center).setY(0)
	if (toEye.lengthSq() === 0) toEye.set(0, 0, 1)
	toEye.normalize()
	// Square to the line of sight, along the ground.
	const side = new Vector3(toEye.z, 0, -toEye.x).multiplyScalar(radius)
	return [center.clone().sub(side), center.clone().add(side)]
}

/**
 * The turn, in degrees, of where `ray` meets the level plane through
 * `center` (the base ring's), or of the ray's nearest point to the center
 * when it runs level: what a Turn grip's drag reads, so turning by the
 * change from where the press began.
 */
export function turnAtRay(ray: Ray, center: Vector3): number {
	const level = new Plane().setFromNormalAndCoplanarPoint(
		new Vector3(0, 1, 0),
		center
	)
	const point =
		ray.intersectPlane(level, new Vector3()) ??
		ray.closestPointToPoint(center, new Vector3())
	return Math.atan2(point.x - center.x, point.z - center.z) / RADIANS
}

/** Degrees wrapped to [-180, 180). */
export const wrapDegrees = (degrees: number) =>
	((((degrees + 180) % 360) + 360) % 360) - 180

/**
 * What a knob at `at` on the balloon writes for its light: the scene turns
 * every light by the environment's `rotation`, so the light's own Direction
 * is the knob's turn less that. `step` rounds its Direction and Height to
 * `stepDegrees`, once, as their sliders show them, within the balloon's
 * range.
 */
export function lightTurnAt(
	at: { azimuth: number; elevation: number },
	rotation: number,
	step: boolean,
	stepDegrees: number
): { azimuth: number; elevation: number } {
	const own = wrapDegrees(at.azimuth - rotation)
	return {
		azimuth: step
			? wrapDegrees(Math.round(own / stepDegrees) * stepDegrees)
			: own,
		elevation: step
			? Math.min(
					BALLOON_RANGE.highest,
					Math.max(
						BALLOON_RANGE.lowest,
						Math.round(at.elevation / stepDegrees) * stepDegrees
					)
				)
			: at.elevation
	}
}
