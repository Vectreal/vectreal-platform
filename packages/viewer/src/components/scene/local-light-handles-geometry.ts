import { Matrix3, Matrix4, Plane, Ray, Raycaster, Vector3 } from 'three'

import type { InstancedMesh, Intersection, Object3D } from 'three'

const RADIANS = Math.PI / 180
const CONE_SEGMENTS = 48

/** The six directions a light looks for the surface it stands off. */
const AXES = [
	new Vector3(0, -1, 0),
	new Vector3(0, 1, 0),
	new Vector3(1, 0, 0),
	new Vector3(-1, 0, 0),
	new Vector3(0, 0, 1),
	new Vector3(0, 0, -1)
]

/** The shortest a light stands off a surface or reaches, in model radii. */
export const MIN_LIGHT_SHARE = 0.005

/** A surface a light stands off: the foot of its stem, and the way out. */
export interface LightStem {
	/** Where the stem meets the surface. */
	foot: Vector3
	/** Unit length, from the foot toward the light. */
	direction: Vector3
	/** The surface's way out at the foot, toward the light: what a standoff is measured along. */
	normal: Vector3
}

/**
 * How far `position` stands off the surface `stem` meets, square to that
 * surface: the distance a drag over the model keeps, measured as it is laid
 * off, so dragging never grows it on a slope.
 */
export const standoffOf = (position: Vector3, stem: LightStem): number =>
	position.clone().sub(stem.foot).dot(stem.normal)

/** A raycaster that hits faces only, as hotspot placement's does. */
function faceRaycaster(): Raycaster {
	const raycaster = new Raycaster()
	raycaster.params.Points.threshold = 0
	raycaster.params.Line.threshold = 0
	return raycaster
}

/**
 * The surface `hit` lies on, facing back along `direction`: its world normal
 * through the normal matrix (and an instance's own transform), so a node
 * scaled unevenly does not tilt it.
 */
export function surfaceNormal(hit: Intersection, direction: Vector3): Vector3 {
	if (!hit.face) return direction.clone().negate()
	const world = hit.object.matrixWorld.clone()
	const instanced = hit.object as InstancedMesh
	if (instanced.isInstancedMesh && hit.instanceId !== undefined) {
		const instance = new Matrix4()
		instanced.getMatrixAt(hit.instanceId, instance)
		world.multiply(instance)
	}
	const normal = hit.face.normal
		.clone()
		.applyMatrix3(new Matrix3().getNormalMatrix(world))
		.normalize()
	return normal.dot(direction) > 0 ? normal.negate() : normal
}

/** Where `ray` first meets `model`, and the surface's way out, or null. */
export function hitModel(
	ray: Ray,
	model: Object3D
): { point: Vector3; normal: Vector3 } | null {
	const raycaster = faceRaycaster()
	raycaster.ray.copy(ray)
	const hit = raycaster.intersectObject(model, true)[0]
	return hit
		? { point: hit.point.clone(), normal: surfaceNormal(hit, ray.direction) }
		: null
}

/**
 * The surface a light at `position` stands off: the nearest the model comes
 * along the six axis directions. A light under a shelf finds the shelf above
 * it; one on a seat, the seat below. Null when nothing is that way, as for a
 * light out in the open.
 */
export function stemOf(position: Vector3, model: Object3D): LightStem | null {
	const raycaster = faceRaycaster()
	let nearest: { hit: Intersection; axis: Vector3 } | null = null
	for (const axis of AXES) {
		raycaster.set(position, axis)
		const hit = raycaster.intersectObject(model, true)[0]
		if (hit && (!nearest || hit.distance < nearest.hit.distance)) {
			nearest = { hit, axis }
		}
	}
	return nearest
		? {
				foot: nearest.hit.point.clone(),
				direction: nearest.axis.clone().negate(),
				normal: surfaceNormal(nearest.hit, nearest.axis)
			}
		: null
}

/** The point on `ray` nearest `point`: a free move on a plane facing the view. */
export const freeMove = (ray: Ray, point: Vector3): Vector3 =>
	ray.closestPointToPoint(point, new Vector3())

/**
 * Below this slope a view counts as level with the ring (about 6°), which it
 * then sees as a line: where the pointer crosses the ring's level would run
 * off toward the horizon.
 */
const LEVEL_SLOPE = 0.1

/**
 * The reach a ring dragged along `ray` sets: the ring is level at the light's
 * height, so where the pointer crosses that level, how far it is from the
 * light. A view level with the ring takes how far the pointer passes the
 * light instead.
 */
export function reachAtRay(ray: Ray, light: Vector3): number {
	const crossing =
		Math.abs(ray.direction.y) >= LEVEL_SLOPE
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
