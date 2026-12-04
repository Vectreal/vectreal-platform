import { orbitAnchor, type OrbitAnchor } from '@vctrl/core/scene-camera'
import { Box3, Plane, Ray, Raycaster, Sphere, Vector2, Vector3 } from 'three'

import { guardBox } from './camera-guard'
import { pointOnSphere } from './orbit-sphere-geometry'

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
 * A turn (radians) and height (degrees) as a drag leaves them: both on 15°
 * steps with `snap` (Shift), and the height inside `range`, never at the
 * pole itself, where the turn could not be read back on the next drag.
 */
export function steppedOrbit(
	azimuth: number,
	elevation: number,
	snap: boolean,
	range: ElevationRange
): { azimuth: number; elevation: number } {
	const step = TURN_SNAP_DEGREES * RADIANS
	const height = snap
		? Math.round(elevation / TURN_SNAP_DEGREES) * TURN_SNAP_DEGREES
		: elevation
	return {
		azimuth: snap ? Math.round(azimuth / step) * step : azimuth,
		elevation: Math.min(
			Math.min(range.highest, MAX_HANDLE_ELEVATION),
			Math.max(Math.max(range.lowest, -MAX_HANDLE_ELEVATION), height)
		)
	}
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
	const reached = sphereAnchor(ray, target, position)
	return {
		distance: reached.distance,
		...steppedOrbit(reached.azimuth, reached.elevation, snap, range)
	}
}

/**
 * Where a pointer's `ray` meets the sphere through `position` around
 * `target` (`pointOnOrbitSphere`), as an anchor: what a two-axis drag reads.
 */
export const sphereAnchor = (ray: Ray, target: Vector3, position: Vector3) =>
	orbitAnchor(
		pointOnOrbitSphere(ray, target, position.distanceTo(target), position),
		target
	)

const upright = new Plane()
const normal = new Vector3()
const met = new Vector3()

/**
 * The turn around `target` (radians, 0 toward +Z) that a pointer's `ray`
 * points at, for a Turn handle beside a camera at `position`: read on the
 * level plane at the camera's height, so moving up or down changes nothing.
 * Null where that plane is seen edge-on (`MIN_PLANE_ANGLE_SIN`) or behind
 * the viewer: the caller reads the sphere (`sphereAnchor`) instead, for the
 * whole drag, so one drag never mixes the two.
 */
export function turnAtRay(
	ray: Ray,
	target: Vector3,
	position: Vector3
): number | null {
	level.set(UP, -position.y)
	return Math.abs(ray.direction.y) < MIN_PLANE_ANGLE_SIN ||
		!ray.intersectPlane(level, met)
		? null
		: Math.atan2(met.x - target.x, met.z - target.z)
}

/**
 * The height above level around `target` (degrees) that a pointer's `ray`
 * points at, for a Height handle beside a camera at `position`: read on the
 * upright plane through the target and the camera, so moving sideways
 * changes nothing. Past straight up it reads on beyond 90°; the caller
 * clamps. Null where that plane is seen edge-on or behind the viewer, as
 * `turnAtRay` is.
 */
export function heightAtRay(
	ray: Ray,
	target: Vector3,
	position: Vector3
): number | null {
	const { azimuth } = orbitAnchor(position, target)
	normal.set(Math.cos(azimuth), 0, -Math.sin(azimuth))
	upright.setFromNormalAndCoplanarPoint(normal, target)
	if (
		Math.abs(ray.direction.dot(normal)) < MIN_PLANE_ANGLE_SIN ||
		!ray.intersectPlane(upright, met)
	) {
		return null
	}
	met.sub(target)
	const outward = met.x * Math.sin(azimuth) + met.z * Math.cos(azimuth)
	return Math.atan2(met.y, outward) / RADIANS
}

/**
 * Where a knob's Turn and Height handles sit: the side of the knob along
 * each line (+1 is more turn, or higher) and how far along it, in radians of
 * turn and degrees of height.
 */
export interface AxisHandlePlacement {
	turnSide: 1 | -1
	turnSpread: number
	heightSide: 1 | -1
	heightSpread: number
}

/** However far the view zooms out, a handle stays this close on the sphere. */
const MAX_AXIS_SPREAD = 45 * RADIANS
/** The small step along the level circle that says which way is screen right. */
const SCREEN_STEP = 0.01

/**
 * Where the Turn and Height handles of a knob at `anchor` around `center`
 * sit as `camera` sees it (`size` is the viewport's, in px): `handlePx` from
 * the knob on screen along each line, measured where the line runs (a
 * circle seen almost edge-on needs more of it), and never past 45° of the
 * sphere. Turn sits screen right and Height higher, unless that side is
 * within `clearPx` of the Distance grip `gripPx` below the knob, which
 * takes the other side; Height also turns back short of either pole.
 */
export function axisHandlePlacement(
	center: Vector3,
	anchor: OrbitAnchor,
	camera: Camera,
	size: { width: number; height: number },
	{
		handlePx,
		gripPx,
		clearPx
	}: { handlePx: number; gripPx: number; clearPx: number }
): AxisHandlePlacement {
	const { distance, azimuth, elevation } = anchor
	const onScreen = (turn: number, height: number) => {
		const point = pointOnSphere(
			center,
			distance,
			azimuth + turn,
			elevation + height / RADIANS
		).project(camera)
		return new Vector2((point.x * size.width) / 2, (-point.y * size.height) / 2)
	}
	const knob = onScreen(0, 0)
	const grip = new Vector2(knob.x, knob.y + gripPx)
	/**
	 * A handle's side and spread along the line `along` draws (by a signed
	 * spread): `handlePx` from the knob on screen, found by halving, up to
	 * `cap`; on the side `prefersPlus` names unless only the other is clear
	 * of the grip, or the side `forced`. A side that still crowds the grip
	 * goes `clearPx` past the grip's own distance, which is that far from
	 * it in any direction.
	 */
	const place = (
		along: (spread: number) => Vector2,
		cap: number,
		prefersPlus: boolean,
		forced?: 1 | -1
	) => {
		const spreadAt = (side: number, px: number) => {
			let near = 0
			let far = cap
			for (let step = 0; step < 16; step++) {
				const mid = (near + far) / 2
				if (along(side * mid).distanceTo(knob) < px) near = mid
				else far = mid
			}
			return far
		}
		const clear = (side: number) =>
			along(side * spreadAt(side, handlePx)).distanceTo(grip) >= clearPx
		const plusClear = clear(1)
		const minusClear = clear(-1)
		const plusSide = forced
			? forced > 0
			: plusClear === minusClear
				? prefersPlus
				: plusClear
		return {
			side: plusSide ? (1 as const) : (-1 as const),
			spread: spreadAt(
				plusSide ? 1 : -1,
				(plusSide ? plusClear : minusClear) ? handlePx : gripPx + clearPx
			)
		}
	}
	const turnAlong = (spread: number) => onScreen(spread, 0)
	const turn = place(
		turnAlong,
		// 45° of the sphere, which near a pole is more turn, up to the
		// circle's far side, past which the disc would come back.
		Math.min(Math.PI, MAX_AXIS_SPREAD / Math.cos(elevation * RADIANS)),
		turnAlong(SCREEN_STEP).x >= turnAlong(-SCREEN_STEP).x
	)
	// Higher is above on screen wherever the grip leaves a choice: both sides
	// are clear of it only where the line runs across the screen. Short of
	// either pole, the side away from it, placed again.
	const placeHeight = (forced?: 1 | -1) =>
		place((spread) => onScreen(0, spread), MAX_AXIS_SPREAD, true, forced)
	let height = placeHeight()
	const reach = height.spread / RADIANS
	const pole =
		elevation + reach > MAX_HANDLE_ELEVATION
			? -1
			: elevation - reach < -MAX_HANDLE_ELEVATION
				? 1
				: height.side
	if (pole !== height.side) height = placeHeight(pole)
	return {
		turnSide: turn.side,
		turnSpread: turn.spread,
		heightSide: height.side,
		heightSpread: height.spread / RADIANS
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
