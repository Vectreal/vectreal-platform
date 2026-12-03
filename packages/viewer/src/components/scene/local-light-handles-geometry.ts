import { Plane, Ray, Vector3 } from 'three'

import { MIN_PLANE_ANGLE_SIN } from './camera-handles-geometry'

const RADIANS = Math.PI / 180
const CONE_SEGMENTS = 48

/**
 * The reach a ring dragged along `ray` sets: the ring is level at the light's
 * height, so where the pointer crosses that level, how far it is from the
 * light. A view level with the ring takes how far the pointer passes the
 * light instead.
 */
export function reachAtRay(ray: Ray, light: Vector3): number {
	const crossing =
		Math.abs(ray.direction.y) >= MIN_PLANE_ANGLE_SIN
			? ray.intersectPlane(
					new Plane(new Vector3(0, 1, 0), -light.y),
					new Vector3()
				)
			: null
	return crossing ? crossing.distanceTo(light) : ray.distanceToPoint(light)
}

/**
 * Where a lamp dragged along `ray` goes when it slides across the floor at
 * `height`, as a lamp is slid around a room: where the pointer crosses that
 * level. Null for a view too level with it to say, where the lamp holds.
 */
export function floorPointAtRay(ray: Ray, height: number): Vector3 | null {
	if (Math.abs(ray.direction.y) < MIN_PLANE_ANGLE_SIN) return null
	return ray.intersectPlane(
		new Plane(new Vector3(0, 1, 0), -height),
		new Vector3()
	)
}

/**
 * The floor a lamp's drop line lands on and its Height grip measures from:
 * the ground, or `lowest` under a lamp standing at or below it, so a lamp
 * under the model's base still has a height to drag rather than none.
 */
export const floorUnder = (y: number, ground: number, lowest: number) =>
	y > ground ? ground : y - lowest

/**
 * Where a slid lamp stands: the pointer's `crossing` of its level, plus the
 * `grab` offset it was picked up by, kept within `farthest` of `center`
 * across the floor and at its own `height`.
 */
export function slidOnFloor(
	crossing: Vector3,
	grab: Vector3,
	center: Vector3,
	farthest: number,
	height: number
): Vector3 {
	const next = crossing.clone().add(grab)
	const across = next.clone().sub(center).setY(0)
	if (across.length() > farthest) {
		next.copy(center).add(across.setLength(farthest))
	}
	next.y = height
	return next
}

/**
 * A spot's cone, drawn to `length` along its axis: the rim, and four lines
 * from the light to it.
 */
export function spotConeLines(
	position: Vector3,
	target: Vector3,
	beam: number,
	length: number
): Vector3[][] {
	const axis = target.clone().sub(position)
	if (axis.lengthSq() === 0 || length <= 0) return []
	axis.normalize()
	const radius = Math.tan((beam / 2) * RADIANS) * length
	const center = position.clone().addScaledVector(axis, length)
	// Two directions square to the axis, for the rim.
	const side = new Vector3(0, 1, 0).cross(axis)
	if (side.lengthSq() < 1e-6) side.set(1, 0, 0).cross(axis)
	side.normalize()
	const up = axis.clone().cross(side).normalize()
	const rim: Vector3[] = []
	for (let index = 0; index <= CONE_SEGMENTS; index++) {
		const angle = (index / CONE_SEGMENTS) * Math.PI * 2
		rim.push(
			center
				.clone()
				.addScaledVector(side, Math.cos(angle) * radius)
				.addScaledVector(up, Math.sin(angle) * radius)
		)
	}
	const quarter = CONE_SEGMENTS / 4
	return [
		rim,
		...[0, 1, 2, 3].map((step) => [position.clone(), rim[step * quarter]])
	]
}
