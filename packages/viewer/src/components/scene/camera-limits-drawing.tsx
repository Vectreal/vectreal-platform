import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import {
	resolveCameraConstraints,
	resolveCameraPose,
	type LegacyCameraControls,
	type OpeningPose,
	type ResolvedCameraConstraints
} from '@vctrl/core/scene-camera'
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import {
	Box3,
	Group,
	Object3D,
	PerspectiveCamera,
	Sphere,
	Vector3
} from 'three'

import { isInsideGuard } from './camera-guard'
import {
	cameraLimitsDrawing,
	drawingPoints,
	type CameraLimitsFocus
} from './camera-limits-geometry'
import { CAMERA_LIMITS_LAYER } from './camera-limits-layer'
import {
	type ClipExtent,
	type ClipExtentRegistry,
	useClipExtents
} from './clip-extents'
import { worldBounds } from './model-measurement'
import { viewportAspectOf } from './viewport-aspect'

import type { CameraProps } from '@vctrl/core'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/**
 * An overlay, not part of the scene: it leaves the depth that ambient
 * occlusion reads alone and keeps its color through tone mapping.
 */
const OVERLAY = { depthWrite: false, toneMapped: false } as const
/** A dash of the guard box, as a share of the model's diagonal. */
const DASH = 0.015

interface CameraLimitsDrawingProps {
	focus: CameraLimitsFocus
	cameras: CameraProps['cameras']
	/**
	 * What a camera without limits of its own holds a visitor to: the
	 * visitor's controls, not the host's editing ones.
	 */
	visitorLimits: LegacyCameraControls
	model: Object3D | null | undefined
	openingPose: RefObject<OpeningPose | null>
	clipExtents: ClipExtentRegistry
}

/**
 * Absolute distance limits (a camera held to scene-wide controls) scaled
 * with the fit on screen, as the viewer scales them; relative ones already
 * follow the camera's distance.
 */
function withFitDistances(
	resolved: ResolvedCameraConstraints,
	scale: number
): ResolvedCameraConstraints {
	const { distance } = resolved
	return distance.relative
		? resolved
		: {
				...resolved,
				distance: {
					relative: false,
					min: distance.min * scale,
					max: distance.max * scale
				}
			}
}

/** Whether a camera was saved inside the model, where the guard stays off. */
function isStoredInside(position: unknown, bounds: Box3): boolean {
	return (
		Array.isArray(position) &&
		position.length >= 3 &&
		isInsideGuard(
			new Vector3(...(position as [number, number, number])),
			bounds
		)
	)
}

/**
 * Draws what the control a host is setting governs, around the camera it sets
 * (`cameraLimitsDrawing`), with a ghost camera at a limit being dragged. On its
 * own layer, so captures leave it out, and registered with the clip planes,
 * which have to contain it.
 */
export function CameraLimitsDrawing({
	focus,
	cameras,
	visitorLimits,
	model,
	openingPose,
	clipExtents
}: CameraLimitsDrawingProps) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const controls = useThree(
		(state) => state.controls as { target?: Vector3 } | null
	)
	// Read for the fit: the pose and its distances follow the viewport's shape.
	const size = useThree((state) => state.size)
	const group = useRef<Group>(null)

	const { drawing, dash } = useMemo(() => {
		const entry = cameras?.find((item) => item.cameraId === focus.cameraId)
		if (!entry || !model) return { drawing: null, dash: 0 }
		const bounds = worldBounds(model)
		const pose = resolveCameraPose(
			cameras,
			focus.cameraId,
			{
				position: camera.position,
				target: controls?.target ?? new Vector3(),
				fov: camera.fov,
				viewportAspect: viewportAspectOf(camera)
			},
			openingPose.current
		)
		const drawing = cameraLimitsDrawing(
			focus,
			{
				position: pose.position,
				target: pose.target,
				up: camera.up,
				fov: pose.fov,
				aspect: viewportAspectOf(camera) ?? camera.aspect
			},
			withFitDistances(
				resolveCameraConstraints(entry.constraints, visitorLimits),
				pose.framing?.scale ?? 1
			),
			bounds,
			{
				pan: entry.constraints !== undefined,
				guard: !isStoredInside(entry.position, bounds)
			}
		)
		// Dashes scaled to the model, so a box reads as dashed at any size.
		return { drawing, dash: bounds.getSize(new Vector3()).length() * DASH }
		// `size` changes with the camera's aspect, which is read in place.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		camera,
		cameras,
		controls,
		focus,
		model,
		openingPose,
		visitorLimits,
		size
	])

	const extents = useMemo<readonly ClipExtent[] | null>(() => {
		if (!drawing) return null
		const points = drawingPoints(drawing)
		if (points.length === 0) return null
		const sphere = new Sphere().setFromPoints(points)
		return [{ kind: 'sphere', center: sphere.center, radius: sphere.radius }]
	}, [drawing])
	useClipExtents(clipExtents, extents)

	// The editor's camera sees the layer for as long as there is a drawing.
	useLayoutEffect(() => {
		camera.layers.enable(CAMERA_LIMITS_LAYER)
		return () => camera.layers.disable(CAMERA_LIMITS_LAYER)
	}, [camera])

	// Every line, including drei's inner meshes, on the layer only, and never
	// an occluder for the shadow bake.
	useLayoutEffect(() => {
		group.current?.traverse((object) => {
			object.layers.set(CAMERA_LIMITS_LAYER)
			object.castShadow = false
		})
	})

	if (!drawing) return null
	return (
		<group ref={group}>
			{drawing.lines.map((points, index) => (
				<Line
					key={`line-${index}`}
					points={points}
					color={COLOR}
					lineWidth={1.5}
					transparent
					opacity={0.7}
					{...OVERLAY}
				/>
			))}
			{drawing.dashed.map((points, index) => (
				<Line
					key={`dashed-${index}`}
					points={points}
					color={COLOR}
					lineWidth={1}
					dashed
					dashSize={dash}
					gapSize={dash}
					transparent
					opacity={0.5}
					{...OVERLAY}
				/>
			))}
			{drawing.ghost.map((points, index) => (
				<Line
					key={`ghost-${index}`}
					points={points}
					color={COLOR}
					lineWidth={2}
					{...OVERLAY}
				/>
			))}
		</group>
	)
}
