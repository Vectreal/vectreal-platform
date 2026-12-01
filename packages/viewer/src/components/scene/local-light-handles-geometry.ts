import { Plane, Ray, Vector3 } from 'three'

import { MIN_PLANE_ANGLE_SIN } from './camera-handles-geometry'

const RADIANS = Math.PI / 180
const CONE_SEGMENTS = 48

/**
 * The closest a light comes to the model's center, in model radii: near
 * enough for a lamp inside, far enough that the Distance dot, 70% of the
 * way out, stays a target apart from the knob.
 */
export const MIN_LIGHT_SHARE = 0.15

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
