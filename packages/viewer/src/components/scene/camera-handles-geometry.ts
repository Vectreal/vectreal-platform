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
/** The upper half, from level up, short of the pole: studio lights. */
export const DOME: ElevationRange = {
	lowest: 0,
	highest: MAX_HANDLE_ELEVATION
}
/**
 * Where the distance handle sits on the line from the camera to the point it
 * looks at, as a share of the distance: in front of the camera's body
 * (`GHOST_DEPTH`, 0.12, deep in `camera-limits-geometry.ts`), and clear of the
 * body's own target (`BODY_HANDLE_SHARE` round the camera), so the two never
 * cover each other unless you look straight down the line.
 */
export const DISTANCE_HANDLE_SHARE = 0.7
/** The body's handle, as a share of the distance: about the drawn body. */
export const BODY_HANDLE_SHARE = 0.06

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
 * at the distance it already stands at:
 *
 * - the knob: the turn and height the pointer reaches on the sphere through
 *   `position` (`pointOnOrbitSphere`);
 * - `turnOnly` (the height circle): the turn, at the height it had;
 * - `heightOnly` (the turn arc): the height, at the turn it had.
 *
 * `snap` (Shift) puts what moves on 15° steps. The height stays inside
 * `range`: a whole sphere short of the poles by default, a dome for studio
 * lights.
 */
export function orbitAtRay(
	ray: Ray,
	target: Vector3,
	position: Vector3,
	{
		turnOnly = false,
		heightOnly = false,
		snap = false,
		range = FULL_SPHERE
	}: {
		turnOnly?: boolean
		heightOnly?: boolean
		snap?: boolean
		range?: ElevationRange
	} = {}
): OrbitAnchor {
	const current = orbitAnchor(position, target)
	// Read where the pointer meets the sphere, for every part: in the turn
	// arc's own plane the reading swings to the far side whenever that plane
	// is seen edge-on, which a camera drawn from beside it always is.
	const reached = orbitAnchor(
		pointOnOrbitSphere(ray, target, current.distance, position),
		target
	)
	const step = TURN_SNAP_DEGREES * RADIANS
	const azimuth = heightOnly
		? current.azimuth
		: snap
			? Math.round(reached.azimuth / step) * step
			: reached.azimuth
	// On the arc, a pointer gone over the pole onto the far side keeps going
	// up rather than coming back down: past the top reads as above 90°.
	const overThePole =
		heightOnly && Math.cos(reached.azimuth - current.azimuth) < 0
	// Over the pole it was heading for, the top or the bottom: the side the
	// knob is on, so crossing the far side's horizon does not flip it.
	const read = overThePole
		? Math.sign(current.elevation || 1) * 180 - reached.elevation
		: reached.elevation
	const height = snap
		? Math.round(read / TURN_SNAP_DEGREES) * TURN_SNAP_DEGREES
		: read
	// Never the pole itself, whatever the range, where the turn could not be
	// read back on the next drag.
	const highest = Math.min(range.highest, MAX_HANDLE_ELEVATION)
	const lowest = Math.max(range.lowest, -MAX_HANDLE_ELEVATION)
	return {
		distance: current.distance,
		azimuth,
		elevation: turnOnly
			? current.elevation
			: Math.min(highest, Math.max(lowest, height))
	}
}

/**
 * How far from `target` along `direction` (a unit vector) the pointer's
 * `ray` passes closest: where a handle that slides along that line is
 * dragged to. Never behind the target.
 */
export function distanceAlongLine(
	ray: Ray,
	target: Vector3,
	direction: Vector3
): number {
	// The closest points of two lines, solved for the parameter on the line
	// through `target`; parallel lines keep the handle where the ray starts.
	const w = closest.copy(target).sub(ray.origin)
	const b = direction.dot(ray.direction)
	const denominator = 1 - b * b
	if (denominator < 1e-9) return Math.max(0, -w.dot(direction))
	const d = direction.dot(w)
	const e = ray.direction.dot(w)
	return Math.max(0, (b * e - d) / denominator)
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

/**
 * The distance a camera at `position` is dragged to by its distance handle
 * (`DISTANCE_HANDLE_SHARE` of the way along its line to `target`), on
 * screen: where the pointer's `ray` passes the line, held outside the
 * model's guard box when `guard` is on, and within 0.01 to 50 model sizes
 * of stored distance, as the Distance control is (`fit` is this viewport's
 * scale on the stored distance).
 */
export function distanceAtRay(
	ray: Ray,
	target: Vector3,
	position: Vector3,
	{ bounds, guard, fit }: { bounds: Box3; guard: boolean; fit: number }
): number {
	const direction = position.clone().sub(target).normalize()
	const modelSize = bounds.getSize(new Vector3()).length() || 1
	const reached =
		distanceAlongLine(ray, target, direction) / DISTANCE_HANDLE_SHARE
	const closest = Math.max(
		MIN_DISTANCE_FACTOR * modelSize * fit,
		guard ? guardDistance(target, direction, bounds) : 0
	)
	const farthest = MAX_DISTANCE_FACTOR * modelSize * fit
	return Math.min(farthest, Math.max(closest, reached))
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
