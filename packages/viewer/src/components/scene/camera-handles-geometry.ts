import { orbitAnchor, type OrbitAnchor } from '@vctrl/core/scene-camera'
import { Box3, Plane, Ray, Raycaster, Sphere, Vector3 } from 'three'

import { guardBox } from './camera-guard'

import type { nearestHit } from './occlusion-raycast'
import type { Camera, Object3D } from 'three'

/** Short of straight up or down, where a turn could not be read back. */
export const MAX_HANDLE_ELEVATION = 89
/** The step a turn or height snaps to with Shift held, in degrees. */
export const TURN_SNAP_DEGREES = 15

/** The heights a dragged knob may reach, in degrees above level. */
export interface ElevationRange {
	lowest: number
	highest: number
}
/** A whole sphere, short of the poles: cameras and local lights. */
export const FULL_SPHERE: ElevationRange = {
	lowest: -MAX_HANDLE_ELEVATION,
	highest: MAX_HANDLE_ELEVATION
}
const RADIANS = Math.PI / 180
const RING_SEGMENTS = 96

const sphere = new Sphere()
const near = new Vector3()
const far = new Vector3()
const closest = new Vector3()
const guarded = new Box3()
const outward = new Ray()
const exit = new Vector3()

/**
 * Where a pointer's `ray` meets the sphere of `radius` around `target`: of
 * the two crossings, the one nearer `from`, so a camera behind the target
 * stays behind it. A ray that misses takes the sphere's point nearest it, so
 * dragging past the sphere's edge keeps turning the camera rather than
 * stopping.
 */
export function pointOnOrbitSphere(
	ray: Ray,
	target: Vector3,
	radius: number,
	from: Vector3
): Vector3 {
	sphere.set(target, radius)
	if (ray.intersectSphere(sphere, near)) {
		// The far crossing: the near one plus the chord, through the center.
		const chord = ray.direction.dot(closest.copy(target).sub(near)) * 2
		far.copy(near).addScaledVector(ray.direction, chord)
		return (
			near.distanceToSquared(from) <= far.distanceToSquared(from) ? near : far
		).clone()
	}
	ray.closestPointToPoint(target, closest)
	return closest.sub(target).setLength(radius).add(target)
}

/**
 * The place around `target` a knob at `position` is dragged to along `ray`,
 * at the distance it already stands at: the turn and height the pointer
 * reaches on the sphere through `position` (`pointOnOrbitSphere`).
 *
 * `snap` (Shift) puts both on 15° steps. The height stays inside
 * `range`: a whole sphere short of the poles by default, a dome for studio
 * lights.
 */
export function orbitAtRay(
	ray: Ray,
	target: Vector3,
	position: Vector3,
	{
		snap = false,
		range = FULL_SPHERE
	}: {
		snap?: boolean
		range?: ElevationRange
	} = {}
): OrbitAnchor {
	const current = orbitAnchor(position, target)
	const reached = orbitAnchor(
		pointOnOrbitSphere(ray, target, current.distance, position),
		target
	)
	const step = TURN_SNAP_DEGREES * RADIANS
	const azimuth = snap
		? Math.round(reached.azimuth / step) * step
		: reached.azimuth
	const height = snap
		? Math.round(reached.elevation / TURN_SNAP_DEGREES) * TURN_SNAP_DEGREES
		: reached.elevation
	// Never the pole itself, whatever the range, where the turn could not be
	// read back on the next drag.
	const highest = Math.min(range.highest, MAX_HANDLE_ELEVATION)
	const lowest = Math.max(range.lowest, -MAX_HANDLE_ELEVATION)
	return {
		distance: current.distance,
		azimuth,
		elevation: Math.min(highest, Math.max(lowest, height))
	}
}

/**
 * The closest a camera along `direction` from `target` may come: outside the
 * model's guard box (`camera-guard.ts`), as the viewer keeps your view. Zero
 * when the line never crosses it.
 */
export function guardDistance(
	target: Vector3,
	direction: Vector3,
	bounds: Box3
): number {
	guardBox(bounds, guarded)
	if (guarded.isEmpty()) return 0
	outward.origin.copy(target)
	outward.direction.copy(direction)
	// From inside, the ray meets the box where it leaves it.
	if (!guarded.containsPoint(target)) return 0
	return outward.intersectBox(guarded, exit) ? exit.distanceTo(target) : 0
}

/** The farthest the distance handle goes, in model sizes, as Distance does. */
export const MAX_DISTANCE_FACTOR = 50
/** The closest it comes, in model sizes, when no guard holds it off. */
const MIN_DISTANCE_FACTOR = 0.01

/** How much a px of a Distance drag changes the distance: 0.8% per px. */
const DISTANCE_PER_PX = 0.008

/**
 * The distances a camera at `position` may be dragged to: outside the
 * model's guard box when `guard` is on, and within 0.01 to 50 model sizes
 * of stored distance, as the Distance control is (`fit` is this viewport's
 * scale on the stored distance).
 */
export function distanceLimits(
	target: Vector3,
	position: Vector3,
	{ bounds, guard, fit }: { bounds: Box3; guard: boolean; fit: number }
): { closest: number; farthest: number } {
	const direction = position.clone().sub(target).normalize()
	const modelSize = bounds.getSize(new Vector3()).length() || 1
	return {
		closest: Math.max(
			MIN_DISTANCE_FACTOR * modelSize * fit,
			guard ? guardDistance(target, direction, bounds) : 0
		),
		farthest: MAX_DISTANCE_FACTOR * modelSize * fit
	}
}

/**
 * Short of this angle between the pointer's ray and a knob's line to its
 * center, the line is a dot on screen: no way along it to drag. Above it
 * the knob follows the pointer however steeply the line recedes, the
 * distance's limits holding where it runs off toward the horizon.
 */
export const END_ON_DEGREES = 5
const END_ON_SIN_SQ = Math.sin((END_ON_DEGREES * Math.PI) / 180) ** 2

/**
 * How far from `center`, along the unit `direction` toward the knob, the
 * line comes nearest the pointer's `ray`: where a drag along the line is,
 * so the knob follows the pointer toward its center and away from it, from
 * any side. Undefined where the line points along the ray, within
 * `END_ON_DEGREES`, and where the pointer is past the line's vanishing
 * point on screen.
 */
export function distanceAlongLine(
	ray: Ray,
	center: Vector3,
	direction: Vector3
): number | undefined {
	const along = direction.dot(ray.direction)
	const across = 1 - along * along
	if (across < END_ON_SIN_SQ) return undefined
	const fromOrigin = center.clone().sub(ray.origin)
	const toward = fromOrigin.dot(ray.direction)
	const distance = (along * toward - fromOrigin.dot(direction)) / across
	// Past the line's vanishing point on screen the nearest point is behind
	// the viewer, and the distance would leap to the line's other end.
	return toward + distance * along > 0 ? distance : undefined
}

const screenFrom = new Vector3()
const screenTo = new Vector3()
/**
 * Which way `to` lies from `from` on screen, in degrees clockwise from
 * pointing right, as CSS turns: how a knob's Distance arrows lie along its
 * line to its center. Undefined where the two meet on screen.
 */
export function screenAngle(
	from: Vector3,
	to: Vector3,
	camera: Camera,
	width: number,
	height: number
): number | undefined {
	screenFrom.copy(from).project(camera)
	screenTo.copy(to).project(camera)
	const right = ((screenTo.x - screenFrom.x) * width) / 2
	const down = ((screenFrom.y - screenTo.y) * height) / 2
	if (Math.hypot(right, down) < 1) return undefined
	return (Math.atan2(down, right) * 180) / Math.PI
}

/**
 * The distance a Distance drag has reached where its line points at the
 * viewer (`distanceAlongLine` cannot tell): `from` (where it started)
 * scaled by how far the pointer moved up the screen (`upPx`, negative for
 * down), 0.8% per px compounded, so it feels the same near and far. Held
 * within `limits`.
 */
export function distanceAtDrag(
	from: number,
	upPx: number,
	limits: { closest: number; farthest: number }
): number {
	return Math.min(
		limits.farthest,
		Math.max(limits.closest, from * Math.exp(upPx * DISTANCE_PER_PX))
	)
}

const raycaster = new Raycaster()
const level = new Plane()
const onLevel = new Vector3()
const UP = new Vector3(0, 1, 0)
const reach = new Box3()
/**
 * The shallowest a ray may meet the level plane, as the sine of its angle:
 * 5°. Flatter, a pixel of pointer travel sweeps the point across the floor.
 */
export const MIN_PLANE_ANGLE_SIN = Math.sin((5 * Math.PI) / 180)

/**
 * Where the look-at point is dragged to by the pointer's `ray`: the first
 * point it meets on `model` (found by `findHit`, `nearestHit` from
 * `occlusion-raycast.ts`), sliding over the surface, or, off the model, on
 * the level plane through the point it looks at now (`target`), held within
 * one model size of the model's `bounds`. Null where the ray meets neither,
 * or meets the plane at under 5° (`MIN_PLANE_ANGLE_SIN`), where a small move
 * would throw the point far off, so the point stays.
 *
 * `findHit` is handed in because its module brings three-mesh-bvh, which is
 * only ever loaded on demand; until it is, the point slides on the plane.
 * `camera` is the editor's, which a sprite in the model needs to be hit.
 * `onSurface` says which of the two it is.
 */
export function aimAtRay(
	ray: Ray,
	{
		model,
		target,
		bounds,
		camera,
		findHit
	}: {
		model: Object3D
		target: Vector3
		bounds: Box3
		camera: Camera
		findHit: typeof nearestHit | null
	}
): { point: Vector3; onSurface: boolean } | null {
	raycaster.ray.copy(ray)
	raycaster.camera = camera
	const hit = findHit?.(model, raycaster)
	if (hit) return { point: hit, onSurface: true }
	if (Math.abs(ray.direction.y) < MIN_PLANE_ANGLE_SIN) return null
	level.setFromNormalAndCoplanarPoint(UP, target)
	const point = ray.intersectPlane(level, onLevel)
	if (!point) return null
	if (bounds.isEmpty()) return { point: point.clone(), onSurface: false }
	reach.copy(bounds).expandByScalar(bounds.getSize(onLevel.clone()).length())
	return {
		point: new Vector3(
			Math.min(reach.max.x, Math.max(reach.min.x, point.x)),
			point.y,
			Math.min(reach.max.z, Math.max(reach.min.z, point.z))
		),
		onSurface: false
	}
}

/**
 * The orbit ring: the circle a turn moves the camera along, at its height
 * and distance around `target`.
 */
export function orbitRingPoints(target: Vector3, position: Vector3): Vector3[] {
	const offset = position.clone().sub(target)
	const radius = Math.hypot(offset.x, offset.z)
	const points: Vector3[] = []
	for (let index = 0; index <= RING_SEGMENTS; index++) {
		const angle = (index / RING_SEGMENTS) * Math.PI * 2
		points.push(
			new Vector3(
				target.x + Math.sin(angle) * radius,
				position.y,
				target.z + Math.cos(angle) * radius
			)
		)
	}
	return points
}
