import { useThree } from '@react-three/fiber'
import {
	isInteriorPosition,
	resolveCameraConstraints,
	resolveCameraPose,
	type LegacyCameraControls,
	type OpeningPose,
	type OrbitAnchor,
	type ResolvedCameraConstraints
} from '@vctrl/core/scene-camera'
import {
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type RefObject
} from 'react'
import {
	Box3,
	Group,
	Object3D,
	PerspectiveCamera,
	Sphere,
	Vector3
} from 'three'

import { orbitRingPoints } from './camera-handles-geometry'
import {
	cameraDrawing,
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
import { FADE_LIT, FADE_REST, FadingLine } from './fading-line'
import { GuideLine } from './guide-line'
import { worldBounds } from './model-measurement'
import { OrbitHint } from './orbit-hint'
import { ShownCameraHandles } from './shown-camera-handles'
import { viewportAspectOf } from './viewport-aspect'

import type { CameraProps, HotspotDefinition } from '@vctrl/core'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/**
 * A drawing's lines (what a thing is, not where it can go): a neutral grey
 * that reads on either theme's stage, as `--muted-foreground` does.
 */
const NEUTRAL = '#8c8c8c'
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
		isInteriorPosition(
			new Vector3(...(position as [number, number, number])),
			bounds
		)
	)
}

/** How many drawings each camera is showing the layer for. */
const layerUsers = new WeakMap<PerspectiveCamera, number>()

/**
 * What every editor drawing in the scene shares: registered with the clip
 * planes, which have to contain its `points`; on its own layer, which the
 * editor's camera sees and captures leave out; and never an occluder for the
 * shadow bake.
 */
export function useEditorOverlay(
	group: RefObject<Group | null>,
	camera: PerspectiveCamera,
	points: Vector3[],
	clipExtents: ClipExtentRegistry
) {
	const extents = useMemo<readonly ClipExtent[] | null>(() => {
		if (points.length === 0) return null
		const sphere = new Sphere().setFromPoints(points)
		return [{ kind: 'sphere', center: sphere.center, radius: sphere.radius }]
	}, [points])
	useClipExtents(clipExtents, extents)

	// The editor's camera sees the layer for as long as there is a drawing:
	// counted, since both drawings share it and either can unmount first.
	useLayoutEffect(() => {
		layerUsers.set(camera, (layerUsers.get(camera) ?? 0) + 1)
		camera.layers.enable(CAMERA_LIMITS_LAYER)
		return () => {
			const users = (layerUsers.get(camera) ?? 1) - 1
			layerUsers.set(camera, users)
			if (users === 0) camera.layers.disable(CAMERA_LIMITS_LAYER)
		}
	}, [camera])

	// Every line, including drei's inner meshes, on the layer only.
	useLayoutEffect(() => {
		group.current?.traverse((object) => {
			object.layers.set(CAMERA_LIMITS_LAYER)
			object.castShadow = false
		})
	})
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
				viewportAspect: viewportAspectOf(camera),
				modelBounds: bounds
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

	const points = useMemo(
		() => (drawing ? drawingPoints(drawing) : []),
		[drawing]
	)
	useEditorOverlay(group, camera, points, clipExtents)

	if (!drawing) return null
	return (
		<group ref={group}>
			{drawing.lines.map((points, index) => (
				<GuideLine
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
				<GuideLine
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
				<GuideLine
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

/**
 * Where the viewer would put a saved camera on this viewport, or null for a
 * camera with no pose of its own, which would stand at your eye. Inside
 * `model` a camera widens its lens to fit, as the viewer does.
 */
export function posedOnViewport(
	cameras: CameraProps['cameras'],
	cameraId: string,
	camera: PerspectiveCamera,
	controls: { target?: Vector3 } | null,
	openingPose: OpeningPose | null,
	model: Object3D | null | undefined
) {
	const pose = resolveCameraPose(
		cameras,
		cameraId,
		{
			position: camera.position,
			target: controls?.target ?? new Vector3(),
			fov: camera.fov,
			viewportAspect: viewportAspectOf(camera) ?? camera.aspect,
			modelBounds: model ? worldBounds(model) : undefined
		},
		openingPose
	)
	return pose.framing ? pose : null
}

interface ShownCameraDrawingProps {
	cameraId: string
	cameras: CameraProps['cameras']
	model: Object3D | null | undefined
	openingPose: RefObject<OpeningPose | null>
	clipExtents: ClipExtentRegistry
	/**
	 * Where a drag of the camera's handles puts it, in the distance it is
	 * stored at (before this viewport's fit). Without it, no handles.
	 */
	onOrbit?: (anchor: OrbitAnchor) => void
	/**
	 * Where a drag of its look-at point puts that point, in world space.
	 * Without it, no look-at handle.
	 */
	onAim?: (target: [number, number, number]) => void
	/** The scene's hotspots, which the look-at point snaps to. */
	hotspots?: readonly HotspotDefinition[]
	/** Whether to show the one-time hint beside the knob (`OrbitHint`). */
	showHint?: boolean
	/** Told once the hint has gone, by a drag or by time. */
	onHintDone?: () => void
	/**
	 * Whether the host is changing the camera's field of view right now:
	 * its view is drawn whole, out to the point it looks at, until it stops.
	 */
	fovActive?: boolean
}

/**
 * Draws a camera a host shows in the scene (`cameraDrawing`), as the viewer
 * would pose it on this viewport: the line to the point it looks at,
 * starting at the camera and fading out within a quarter of its length,
 * and the point it looks at. Its field of view is its small drawing's own
 * shape (`CameraGizmos`); while the host changes it (`fovActive`), the
 * edges of its view are drawn whole, out to the point it looks at. An
 * editing aid, on the limits drawing's layer.
 *
 * With `onOrbit`, a camera with an aim of its own also gets handles
 * (`ShownCameraHandles`).
 */
export function ShownCameraDrawing({
	cameraId,
	cameras,
	model,
	openingPose,
	clipExtents,
	onOrbit,
	onAim,
	hotspots,
	showHint = false,
	onHintDone,
	fovActive = false
}: ShownCameraDrawingProps) {
	// A drag ends the hint: the camera moved, so it was understood.
	const [moved, setMoved] = useState(false)
	// Whether one of its handles is active, which lengthens its guides, and
	// which one is dragged: Distance and Looks at draw the line to the
	// look-at point whole until they let go.
	const [lit, setLit] = useState(false)
	const [dragged, setDragged] = useState<string | null>(null)
	const lookWhole = dragged === 'distance' || dragged === 'aim'
	const orbit = useMemo(
		() =>
			onOrbit &&
			((anchor: OrbitAnchor) => {
				setMoved(true)
				onOrbit(anchor)
			}),
		[onOrbit]
	)
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const controls = useThree(
		(state) => state.controls as { target?: Vector3 } | null
	)
	// Read for the fit: the pose follows the viewport's shape.
	const size = useThree((state) => state.size)
	const group = useRef<Group>(null)

	const shown = useMemo(() => {
		const entry = cameras?.find((item) => item.cameraId === cameraId)
		if (!entry) return null
		const aspect = viewportAspectOf(camera) ?? camera.aspect
		const pose = posedOnViewport(
			cameras,
			cameraId,
			camera,
			controls,
			openingPose.current,
			model
		)
		if (!pose?.framing) return null
		return {
			drawing: cameraDrawing({
				position: pose.position,
				target: pose.target,
				up: camera.up,
				fov: pose.fov,
				aspect
			}),
			pose: {
				position: pose.position,
				target: pose.target,
				scale: pose.framing.scale
			},
			// A target of its own, or its hotspot's: a camera aimed only by a
			// rotation has no fixed point to move around.
			hasAim:
				(entry.target ?? (entry as { lookAt?: unknown }).lookAt) !== undefined,
			storedPosition: entry.position,
			name: entry.name || 'Camera'
		}
		// `size` changes with the camera's aspect, which is read in place.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [camera, cameraId, cameras, controls, model, openingPose, size])
	const drawing = shown?.drawing ?? null

	const snapPoints = useMemo(
		() =>
			(hotspots ?? []).flatMap((hotspot) =>
				Array.isArray(hotspot.worldPosition) &&
				hotspot.worldPosition.length === 3
					? [
							{
								position: new Vector3(...hotspot.worldPosition),
								name: hotspot.name || 'Hotspot'
							}
						]
					: []
			),
		[hotspots]
	)
	const handles = useMemo(() => {
		if (!onOrbit || !shown?.hasAim || !model) return null
		const bounds = worldBounds(model)
		return {
			bounds,
			// The guard stays off for a camera saved inside the model.
			guard: !isStoredInside(shown.storedPosition, bounds),
			ring: orbitRingPoints(shown.pose.target, shown.pose.position),
			// The orbit sphere's extremes, which its guide may draw out to.
			sphere: [
				[1, 0, 0],
				[-1, 0, 0],
				[0, 1, 0],
				[0, -1, 0],
				[0, 0, 1],
				[0, 0, -1]
			].map((axis) =>
				new Vector3(...axis)
					.multiplyScalar(shown.pose.position.distanceTo(shown.pose.target))
					.add(shown.pose.target)
			)
		}
	}, [model, onOrbit, shown])

	const points = useMemo(
		() =>
			drawing
				? [
						...(shown ? [shown.pose.position, shown.pose.target] : []),
						...drawing.lookAt.flat(),
						...(handles?.ring ?? []),
						...(handles?.sphere ?? [])
					]
				: [],
		[drawing, handles, shown]
	)
	useEditorOverlay(group, camera, points, clipExtents)
	const reach = lit ? FADE_LIT : FADE_REST

	if (!drawing) return null
	return (
		<group ref={group}>
			{/*
			  Its body is its small drawing among every camera's (`CameraGizmos`),
			  at a size the screen keeps: a body and cone at the camera's real
			  size filled the view for a camera far from the model.
			*/}
			{shown && (
				<FadingLine
					path={[shown.pose.position, shown.pose.target]}
					reach={reach}
					color={NEUTRAL}
					whole={lookWhole}
				/>
			)}
			{/* Its view's four edges, whole while Field of view is changing. */}
			{fovActive &&
				drawing.cone
					.slice(0, 4)
					.map((edge, index) => (
						<FadingLine
							key={`edge-${index}`}
							path={edge}
							reach={1}
							color={NEUTRAL}
							opacity={0.7}
							whole
						/>
					))}
			{/* With handles, the look-at point is its own dot. */}
			{!(handles && onAim) &&
				drawing.lookAt.map((points, index) => (
					<GuideLine
						key={`look-at-${index}`}
						points={points}
						color={NEUTRAL}
						lineWidth={1}
						{...OVERLAY}
					/>
				))}
			{shown && handles && orbit && model && showHint && onHintDone && (
				<OrbitHint
					center={shown.pose.target}
					knob={shown.pose.position}
					moved={moved}
					onDone={onHintDone}
				/>
			)}
			{shown && handles && orbit && model && (
				<ShownCameraHandles
					{...shown.pose}
					{...handles}
					onOrbit={orbit}
					model={model}
					name={shown.name}
					onAim={onAim}
					snapPoints={snapPoints}
					onActiveChange={setLit}
					onDraggedChange={setDragged}
				/>
			)}
		</group>
	)
}
