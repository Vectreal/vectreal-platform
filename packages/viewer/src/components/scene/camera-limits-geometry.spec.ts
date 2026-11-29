import { orbitAnchor, resolveCameraConstraints } from '@vctrl/core/scene-camera'
import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	cameraDrawing,
	cameraLimitsDrawing,
	drawingPoints,
	type CameraLimitsFocus
} from './camera-limits-geometry'
import { CAMERA_LIMITS_LAYER } from './camera-limits-layer'
import { buildCaptureCamera } from './screenshot-pose'

import type { CameraConstraints } from '@vctrl/core'

const target = new Vector3(0, 1, 0)
// 10 from the target, level, looking from +Z.
const pose = {
	position: new Vector3(0, 1, 10),
	target,
	up: new Vector3(0, 1, 0),
	fov: 50,
	aspect: 16 / 9
}
const bounds = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1))

const draw = (
	focus: Omit<CameraLimitsFocus, 'cameraId'>,
	constraints: CameraConstraints
) =>
	cameraLimitsDrawing(
		{ cameraId: 'hero', ...focus },
		pose,
		resolveCameraConstraints(constraints, {}),
		bounds
	)

const elevationOf = (point: Vector3) =>
	orbitAnchor(point, target, pose.up).elevation
const azimuthOf = (point: Vector3) =>
	(orbitAnchor(point, target, pose.up).azimuth * 180) / Math.PI
const distanceOf = (point: Vector3) => point.distanceTo(target)

describe('the angle and orbit band', () => {
	const limited: CameraConstraints = {
		tilt: { lowest: 0, highest: 60 },
		orbit: { left: 30, right: 45 }
	}

	it('lies on the sphere at the camera’s distance', () => {
		for (const point of drawingPoints(draw({ control: 'angle' }, limited))) {
			expect(distanceOf(point)).toBeCloseTo(10, 6)
		}
	})

	it('runs along the lowest and highest angles, between the orbit limits', () => {
		const [lowest, highest, left, right] = draw(
			{ control: 'orbit' },
			limited
		).lines
		// The highest elevation is the smaller angle from straight up.
		expect(elevationOf(lowest[0])).toBeCloseTo(60, 6)
		expect(elevationOf(highest[0])).toBeCloseTo(0, 6)
		expect(azimuthOf(lowest[0])).toBeCloseTo(-30, 6)
		expect(azimuthOf(lowest.at(-1) as Vector3)).toBeCloseTo(45, 6)
		expect(azimuthOf(left[0])).toBeCloseTo(-30, 6)
		expect(azimuthOf(right[0])).toBeCloseTo(45, 6)
	})

	it('follows the scene-wide controls for a camera without limits of its own', () => {
		const { lines } = cameraLimitsDrawing(
			{ cameraId: 'hero', control: 'angle' },
			pose,
			// The visitor's controls: never below level.
			resolveCameraConstraints(undefined, { maxPolarAngle: Math.PI / 2 }),
			bounds
		)
		expect(elevationOf(lines[1][0])).toBeCloseTo(0, 6)
	})

	it('is a full ring when the camera turns all the way round', () => {
		const lines = draw({ control: 'angle' }, { tilt: limited.tilt }).lines
		expect(lines).toHaveLength(6)
		const ring = lines[0]
		expect(ring[0].distanceTo(ring.at(-1) as Vector3)).toBeCloseTo(0, 6)
	})
})

describe('the zoom range', () => {
	it('ticks the closest and farthest, and marks the camera between them', () => {
		const { lines, dashed } = draw(
			{ control: 'zoom' },
			{ zoom: { closer: 2, farther: 4 } }
		)
		const [axis, near, far, camera] = lines
		expect(distanceOf(axis[0])).toBeCloseTo(5, 6)
		expect(distanceOf(axis[1])).toBeCloseTo(40, 6)
		expect(distanceOf(near[0].clone().lerp(near[1], 0.5))).toBeCloseTo(5, 6)
		expect(distanceOf(far[0].clone().lerp(far[1], 0.5))).toBeCloseTo(40, 6)
		expect(distanceOf(camera[0].clone().lerp(camera[1], 0.5))).toBeCloseTo(
			10,
			6
		)
		// The box the camera stays outside: the model grown by the margin.
		expect(dashed).toHaveLength(12)
		const corners = dashed.flat()
		expect(Math.max(...corners.map((point) => point.x))).toBeGreaterThan(1)
	})

	it('leaves out the box for a camera saved inside the model, which is not kept out', () => {
		const { dashed } = cameraLimitsDrawing(
			{ cameraId: 'hero', control: 'zoom' },
			pose,
			resolveCameraConstraints({ zoom: { closer: 2 } }, {}),
			bounds,
			{ pan: true, guard: false }
		)
		expect(dashed).toEqual([])
	})

	it('leaves out a limit that is not set', () => {
		const { lines } = draw({ control: 'zoom' }, { zoom: { closer: 2 } })
		// The axis, the closest tick and the camera's mark.
		expect(lines).toHaveLength(3)
	})

	it('ticks nothing for a camera held to scene-wide controls with no zoom limit', () => {
		const { lines } = cameraLimitsDrawing(
			{ cameraId: 'hero', control: 'zoom' },
			pose,
			resolveCameraConstraints(undefined, {}),
			bounds
		)
		// The axis and the camera's mark.
		expect(lines).toHaveLength(2)
	})

	it('draws nothing while zoom is off', () => {
		const drawing = draw({ control: 'zoom' }, { zoom: { enabled: false } })
		expect(drawingPoints(drawing)).toEqual([])
	})
})

describe('the pan box', () => {
	it('is the model’s box while pan is on', () => {
		const { lines } = draw({ control: 'pan' }, { pan: true })
		expect(lines).toHaveLength(12)
		for (const point of lines.flat()) {
			expect(bounds.containsPoint(point)).toBe(true)
		}
	})

	it('takes in the camera’s own target, as the viewer’s clamp does', () => {
		const { lines } = cameraLimitsDrawing(
			{ cameraId: 'hero', control: 'pan' },
			{ ...pose, target: new Vector3(0, 3, 0) },
			resolveCameraConstraints({ pan: true }, {}),
			bounds
		)
		expect(Math.max(...lines.flat().map((point) => point.y))).toBeCloseTo(3, 6)
	})

	it('is not drawn for a camera the viewer does not clamp', () => {
		const { lines } = cameraLimitsDrawing(
			{ cameraId: 'hero', control: 'pan' },
			pose,
			resolveCameraConstraints(undefined, {}),
			bounds,
			{ pan: false, guard: true }
		)
		expect(lines).toEqual([])
	})

	it('is not drawn while pan is off', () => {
		expect(draw({ control: 'pan' }, { pan: false }).lines).toEqual([])
	})
})

describe('the ghost camera', () => {
	const constraints: CameraConstraints = {
		zoom: { closer: 2 },
		tilt: { lowest: -10, highest: 60 },
		orbit: { left: 30, right: 45 }
	}
	const apexOf = (focus: Omit<CameraLimitsFocus, 'cameraId'>) =>
		draw(focus, constraints).ghost[0]?.[0]

	it('stands at the limit being dragged', () => {
		expect(
			distanceOf(apexOf({ control: 'zoom', limit: 'closer' }))
		).toBeCloseTo(5, 6)
		expect(
			elevationOf(apexOf({ control: 'angle', limit: 'lowest' }))
		).toBeCloseTo(-10, 6)
		expect(
			elevationOf(apexOf({ control: 'angle', limit: 'highest' }))
		).toBeCloseTo(60, 6)
		expect(azimuthOf(apexOf({ control: 'orbit', limit: 'left' }))).toBeCloseTo(
			-30,
			6
		)
		expect(azimuthOf(apexOf({ control: 'orbit', limit: 'right' }))).toBeCloseTo(
			45,
			6
		)
	})

	it('looks at the target', () => {
		const ghost = draw({ control: 'orbit', limit: 'right' }, constraints).ghost
		const apex = ghost[0][0]
		const baseCenter = ghost
			.slice(0, 4)
			.reduce((sum, edge) => sum.add(edge[1]), new Vector3())
			.divideScalar(4)
		const facing = baseCenter.sub(apex).normalize()
		const toTarget = target.clone().sub(apex).normalize()
		expect(facing.dot(toTarget)).toBeCloseTo(1, 6)
	})

	it('is not drawn at a limit that is not set', () => {
		expect(apexOf({ control: 'zoom', limit: 'farther' })).toBeUndefined()
		expect(
			draw({ control: 'orbit', limit: 'left' }, { tilt: constraints.tilt })
				.ghost
		).toEqual([])
	})
})

describe('a capture', () => {
	it('leaves the drawing out', () => {
		const live = new PerspectiveCamera()
		live.layers.enable(CAMERA_LIMITS_LAYER)
		const capture = buildCaptureCamera(
			live,
			{ position: new Vector3(0, 0, 5), lookAt: new Vector3(), fov: 50 },
			1
		)
		expect(capture.layers.isEnabled(CAMERA_LIMITS_LAYER)).toBe(false)
		expect(capture.layers.isEnabled(0)).toBe(true)
	})
})

describe('a camera shown in the scene', () => {
	const shown = cameraDrawing(pose)

	it('stands its body at the camera, a short way towards what it sees', () => {
		const tips = shown.body.flat()
		expect(tips.some((point) => point.equals(pose.position))).toBe(true)
		for (const point of tips) {
			expect(point.distanceTo(pose.position)).toBeLessThan(
				pose.position.distanceTo(target) * 0.3
			)
		}
	})

	it('reaches its view cone out to the point it looks at, as wide as its lens', () => {
		const far = shown.cone
			.flat()
			.filter((point) => Math.abs(point.z - target.z) < 1e-9)
		expect(far).not.toHaveLength(0)
		// 10 away at 50°: half the height is 10 · tan 25°.
		const halfHeight = 10 * Math.tan((25 * Math.PI) / 180)
		const heights = far.map((point) => Math.abs(point.y - target.y))
		expect(Math.max(...heights)).toBeCloseTo(halfHeight)
		const widths = far.map((point) => Math.abs(point.x - target.x))
		expect(Math.max(...widths)).toBeCloseTo(halfHeight * pose.aspect)
	})

	it('marks the point it looks at with a cross facing the camera', () => {
		expect(shown.lookAt).toHaveLength(2)
		for (const [a, b] of shown.lookAt) {
			expect(
				a.clone().add(b).multiplyScalar(0.5).distanceTo(target)
			).toBeLessThan(1e-9)
			// Square to the line of sight.
			expect(Math.abs(b.clone().sub(a).z)).toBeLessThan(1e-9)
		}
	})

	it('draws nothing for a camera standing on the point it looks at', () => {
		expect(
			drawingPoints({
				lines: cameraDrawing({ ...pose, position: target.clone() }).body,
				dashed: [],
				ghost: []
			})
		).toEqual([])
	})
})
