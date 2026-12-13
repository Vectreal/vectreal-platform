import {
	orbitAnchor,
	orbitLimitsFor,
	type ResolvedCameraConstraints
} from '@vctrl/core/scene-camera'
import { Box3, Quaternion, Vector3 } from 'three'

import { guardBox } from './camera-guard'

/**
 * Which of a camera's limits the host is setting, so the viewer draws what
 * that control governs, and the limit a thumb is being dragged to, where a
 * ghost camera stands.
 */
export interface CameraLimitsFocus {
	cameraId: string
	control: 'zoom' | 'pan' | 'angle' | 'orbit'
	limit?: 'closer' | 'farther' | 'lowest' | 'highest' | 'left' | 'right'
}

/** The camera's pose as the editor shows it. */
export interface CameraLimitsPose {
	position: Vector3
	target: Vector3
	up: Vector3
	/** Vertical field of view in degrees. */
	fov: number
	aspect: number
}

/**
 * Which of the boxes the viewer actually holds this camera to: the orbit
 * point is kept inside the model only for a camera with limits of its own,
 * and a camera saved inside the model is not kept out of it.
 */
export interface CameraLimitsEnforced {
	pan: boolean
	guard: boolean
}

export interface CameraLimitsDrawing {
	/** Polylines in world space. */
	lines: Vector3[][]
	/** Dashed polylines: the guard box, which the camera stays outside. */
	dashed: Vector3[][]
	/** The ghost camera at the dragged limit, as polylines. */
	ghost: Vector3[][]
}

/** Segments in a full circle of the band; a partial arc takes its share. */
const ARC_SEGMENTS = 64
/** Off the poles, where an azimuth stops meaning anything. */
const POLE = 0.001
/** A zoom tick's half length, as a share of the camera's distance. */
const TICK = 0.04
/** The ghost camera's depth, as a share of its distance to the target. */
const GHOST_DEPTH = 0.12

const Y_UP = new Vector3(0, 1, 0)

/** The edges of `box` as two-point lines. */
function boxEdges(box: Box3): Vector3[][] {
	const { min, max } = box
	const corner = (x: number, y: number, z: number) =>
		new Vector3(x ? max.x : min.x, y ? max.y : min.y, z ? max.z : min.z)
	const edges: Vector3[][] = []
	for (const [a, b] of [
		[0b000, 0b100],
		[0b010, 0b110],
		[0b001, 0b101],
		[0b011, 0b111],
		[0b000, 0b010],
		[0b100, 0b110],
		[0b001, 0b011],
		[0b101, 0b111],
		[0b000, 0b001],
		[0b100, 0b101],
		[0b010, 0b011],
		[0b110, 0b111]
	]) {
		edges.push([corner(a & 4, a & 2, a & 1), corner(b & 4, b & 2, b & 1)])
	}
	return edges
}

/** Which way a camera at `position` looking at `target` faces, and its sides. */
function cameraBasis(position: Vector3, target: Vector3, up: Vector3) {
	const forward = target.clone().sub(position).normalize()
	const right = forward.clone().cross(up)
	if (right.lengthSq() < 1e-12) right.set(1, 0, 0)
	right.normalize()
	return { forward, right, cameraUp: right.clone().cross(forward) }
}

/**
 * A wireframe camera at `position`, looking at `target`, `depthShare` of the
 * way there: a small body by default, or its whole view cone at 1. The body
 * carries a mark for which way is up.
 */
function frustum(
	position: Vector3,
	target: Vector3,
	up: Vector3,
	fov: number,
	aspect: number,
	depthShare = GHOST_DEPTH
): Vector3[][] {
	const depth = position.distanceTo(target) * depthShare
	if (depth === 0) return []
	const { forward, right, cameraUp } = cameraBasis(position, target, up)
	const halfHeight = depth * Math.tan((fov * Math.PI) / 360)
	const halfWidth = halfHeight * aspect
	const center = position.clone().addScaledVector(forward, depth)
	const at = (x: number, y: number) =>
		center
			.clone()
			.addScaledVector(right, x * halfWidth)
			.addScaledVector(cameraUp, y * halfHeight)
	const corners = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
	const lines = [
		...corners.map((corner) => [position.clone(), corner]),
		[...corners, corners[0].clone()]
	]
	if (depthShare === 1) return lines
	// Which way is up on the ghost, as a camera helper draws it.
	return [...lines, [at(-0.5, 1.15), at(0, 1.6), at(0.5, 1.15), at(-0.5, 1.15)]]
}

/** The look-at mark's half width, as a share of the camera's distance. */
const LOOK_AT = 0.03

/** A camera drawn in the scene (`cameraDrawing`), as polylines. */
export interface CameraDrawing {
	/** The camera itself, small, at its position. */
	body: Vector3[][]
	/** What it sees: its view cone, out to the point it looks at. */
	cone: Vector3[][]
	/** The point it looks at, as a cross facing the camera. */
	lookAt: Vector3[][]
}

/**
 * A camera as the editor shows it in the scene: its body where it stands, its
 * view cone sized by its lens and the viewport's shape, and the point it looks
 * at.
 */
export function cameraDrawing(pose: CameraLimitsPose): CameraDrawing {
	const { position, target, up, fov, aspect } = pose
	const distance = position.distanceTo(target)
	if (distance === 0) return { body: [], cone: [], lookAt: [] }
	const { right, cameraUp } = cameraBasis(position, target, up)
	const arm = distance * LOOK_AT
	return {
		body: frustum(position, target, up, fov, aspect),
		cone: frustum(position, target, up, fov, aspect, 1),
		lookAt: [
			[
				target.clone().addScaledVector(right, -arm),
				target.clone().addScaledVector(right, arm)
			],
			[
				target.clone().addScaledVector(cameraUp, -arm),
				target.clone().addScaledVector(cameraUp, arm)
			]
		]
	}
}

/**
 * What the viewer draws for the control the host is setting:
 *
 * - `angle` and `orbit`: the band of the sphere at the camera's distance that
 *   tilt and orbit let a visitor reach (a full ring when orbit is unlimited).
 * - `zoom`: ticks on the line from the target through the camera at the
 *   closest and farthest a visitor can zoom, the camera marked between them,
 *   and the box the camera stays outside, dashed.
 * - `pan`: the box the orbit point stays inside, when pan is on.
 *
 * A box the viewer does not hold this camera to (`enforced`) is not drawn.
 *
 * With `focus.limit`, a ghost camera stands at that limit, looking at the
 * target. Nothing is drawn for a limit that is not set.
 */
export function cameraLimitsDrawing(
	focus: CameraLimitsFocus,
	pose: CameraLimitsPose,
	resolved: ResolvedCameraConstraints,
	bounds: Box3,
	enforced: CameraLimitsEnforced = { pan: true, guard: true }
): CameraLimitsDrawing {
	const { position, target, up } = pose
	const anchor = orbitAnchor(position, target, up)
	const limits = orbitLimitsFor(resolved, anchor)
	const fromYUp = new Quaternion().setFromUnitVectors(Y_UP, up)
	const around = (radius: number, polar: number, azimuth: number) =>
		new Vector3()
			.setFromSphericalCoords(
				radius,
				Math.min(Math.max(polar, POLE), Math.PI - POLE),
				azimuth
			)
			.applyQuaternion(fromYUp)
			.add(target)

	const polarMin = Math.max(limits.minPolarAngle ?? 0, POLE)
	const polarMax = Math.min(limits.maxPolarAngle ?? Math.PI, Math.PI - POLE)
	const allRound =
		!Number.isFinite(limits.minAzimuthAngle ?? -Infinity) ||
		!Number.isFinite(limits.maxAzimuthAngle ?? Infinity)
	const azimuthMin = allRound
		? anchor.azimuth - Math.PI
		: (limits.minAzimuthAngle as number)
	const azimuthMax = allRound
		? anchor.azimuth + Math.PI
		: (limits.maxAzimuthAngle as number)

	const axis = position.clone().sub(target)
	const distance = axis.length()
	axis.normalize()
	const { distance: zoom } = resolved
	const nearest = zoom.relative ? distance / zoom.closer : zoom.min
	const farthest = zoom.relative ? distance * zoom.farther : zoom.max
	const onAxis = (at: number) => target.clone().addScaledVector(axis, at)

	const drawing: CameraLimitsDrawing = { lines: [], dashed: [], ghost: [] }

	if (focus.control === 'angle' || focus.control === 'orbit') {
		const segments = Math.max(
			2,
			Math.ceil(((azimuthMax - azimuthMin) / (2 * Math.PI)) * ARC_SEGMENTS)
		)
		const parallel = (polar: number) =>
			Array.from({ length: segments + 1 }, (_, index) =>
				around(
					distance,
					polar,
					azimuthMin + ((azimuthMax - azimuthMin) * index) / segments
				)
			)
		const meridian = (azimuth: number) =>
			Array.from({ length: 17 }, (_, index) =>
				around(
					distance,
					polarMin + ((polarMax - polarMin) * index) / 16,
					azimuth
				)
			)
		drawing.lines.push(parallel(polarMin), parallel(polarMax))
		if (allRound) {
			for (let quarter = 0; quarter < 4; quarter++) {
				drawing.lines.push(meridian(anchor.azimuth + (quarter * Math.PI) / 2))
			}
		} else {
			drawing.lines.push(meridian(azimuthMin), meridian(azimuthMax))
		}
	} else if (focus.control === 'zoom' && resolved.zoom) {
		const tickSide = new Vector3().crossVectors(axis, up)
		if (tickSide.lengthSq() < 1e-12) tickSide.set(1, 0, 0)
		tickSide.normalize().multiplyScalar(distance * TICK)
		const tick = (at: number, scale = 1) => {
			const point = onAxis(at)
			return [
				point.clone().addScaledVector(tickSide, -scale),
				point.clone().addScaledVector(tickSide, scale)
			]
		}
		const reach = Number.isFinite(farthest) ? farthest : distance * 1.5
		drawing.lines.push([onAxis(Math.max(nearest, 0)), onAxis(reach)])
		if (nearest > 0) drawing.lines.push(tick(nearest))
		if (Number.isFinite(farthest)) drawing.lines.push(tick(farthest))
		drawing.lines.push(tick(distance, 0.5))
		if (enforced.guard) drawing.dashed.push(...boxEdges(guardBox(bounds)))
	} else if (
		focus.control === 'pan' &&
		resolved.pan &&
		enforced.pan &&
		!bounds.isEmpty()
	) {
		// The box the viewer clamps the orbit point to, which takes in the
		// camera's own target.
		drawing.lines.push(...boxEdges(bounds.clone().expandByPoint(target)))
	}

	const ghostAt = (() => {
		switch (focus.limit) {
			case 'closer':
				return nearest > 0 ? onAxis(nearest) : null
			case 'farther':
				return Number.isFinite(farthest) ? onAxis(farthest) : null
			case 'lowest':
				return around(distance, polarMax, anchor.azimuth)
			case 'highest':
				return around(distance, polarMin, anchor.azimuth)
			case 'left':
				return allRound ? null : around(distance, polarOf(anchor), azimuthMin)
			case 'right':
				return allRound ? null : around(distance, polarOf(anchor), azimuthMax)
			default:
				return null
		}
	})()
	if (ghostAt) {
		drawing.ghost = frustum(ghostAt, target, up, pose.fov, pose.aspect)
	}

	return drawing
}

/** The camera's own angle from straight up. */
const polarOf = (anchor: { elevation: number }) =>
	((90 - anchor.elevation) * Math.PI) / 180

/** Every point a drawing reaches, for the clip planes. */
export function drawingPoints(drawing: CameraLimitsDrawing): Vector3[] {
	return [...drawing.lines, ...drawing.dashed, ...drawing.ghost].flat()
}
