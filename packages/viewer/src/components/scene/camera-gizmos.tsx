import { Html } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type RefObject
} from 'react'
import {
	Group,
	Mesh,
	Vector3,
	type Object3D,
	type PerspectiveCamera
} from 'three'

import { posedOnViewport, useEditorOverlay } from './camera-limits-drawing'
import {
	hitHandle,
	isHandleDragging,
	useBehind,
	useEditorLayerEvents,
	worldPerPixel
} from './editor-handle'
import { GuideLine } from './guide-line'
import { viewportAspectOf } from './viewport-aspect'

import type { ClipExtentRegistry } from './clip-extents'
import type { CameraProps } from '@vctrl/core'
import type { OpeningPose } from '@vctrl/core/scene-camera'
import type { Intersection, Raycaster } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/** A drawing's lines: a neutral grey that reads on either theme's stage. */
const NEUTRAL = '#8c8c8c'
const OVERLAY = { depthWrite: false, toneMapped: false } as const
/** How long a camera's drawing's edges are on screen, and the selected one's. */
const GIZMO_PX = 22
const SELECTED_GIZMO_PX = 34
/** Half the click target round a camera's drawing: 30 px across. */
const PICK_RADIUS_PX = 15
/** A press that moved past this, in px, orbited the view: not a click. */
const CLICK_SLOP_PX = 2
/** How soon after a pick a double-click is the pick's own second click. */
const DOUBLE_CLICK_MS = 500

/**
 * A camera drawn as a small pyramid, its tip (the eye) at the origin and
 * looking down +z, its base the camera's view: shaped by its vertical field
 * of view (`fov`, degrees) and `aspect`, so a wider lens draws a wider,
 * flatter pyramid and a narrower one a longer, thinner one. Scaled so each
 * edge from the tip to a corner is one unit long: the same size on screen
 * at any lens. A tick over the base's top edge says which way is up. As line
 * segments, in pairs.
 */
export function pyramidLines(fov: number, aspect: number): Vector3[] {
	const halfHeight = Math.tan((fov * Math.PI) / 360)
	const halfWidth = halfHeight * aspect
	const edge = Math.hypot(halfWidth, halfHeight, 1)
	const height = halfHeight / edge
	const width = halfWidth / edge
	const depth = 1 / edge
	const corners = [
		new Vector3(-width, -height, depth),
		new Vector3(width, -height, depth),
		new Vector3(width, height, depth),
		new Vector3(-width, height, depth)
	]
	const eye = new Vector3()
	// The up tick, a share of the base's width, legible on a narrow lens too.
	const tick = Math.max(width * 0.35, 0.12)
	return [
		...corners.flatMap((corner) => [eye, corner]),
		...corners.flatMap((corner, index) => [
			corner,
			corners[(index + 1) % corners.length]
		]),
		new Vector3(-tick, height + tick * 0.15, depth),
		new Vector3(0, height + tick * 0.75, depth),
		new Vector3(0, height + tick * 0.75, depth),
		new Vector3(tick, height + tick * 0.15, depth)
	]
}

/** The cameras a host draws small in the scene, and which one is selected. */
export interface CameraGizmos {
	cameraIds: readonly string[]
	selectedId: string | null
}

/**
 * Every camera a host lists, drawn small where the viewer would put it on
 * this viewport, at a size the screen keeps (22 px; the selected one 34 px
 * and in orange). A click on one that is not selected selects it, and the
 * pointer over one names it. A drawing, not a handle: it never moves the
 * camera, so it carries no disc. On the editor layer and inside the clip
 * planes, as the other camera drawings are. A camera the model hides takes
 * no click, as its drawing is hidden too.
 */
export function CameraGizmoDrawing({
	gizmos,
	cameras,
	model,
	openingPose,
	clipExtents,
	onSelect
}: {
	gizmos: CameraGizmos
	cameras: CameraProps['cameras']
	model: Object3D | null | undefined
	openingPose: RefObject<OpeningPose | null>
	clipExtents: ClipExtentRegistry
	onSelect: (cameraId: string) => void
}) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const controls = useThree(
		(state) => state.controls as { target?: Vector3 } | null
	)
	// Read for the fit: a pose follows the viewport's shape.
	const size = useThree((state) => state.size)
	const group = useRef<Group>(null)

	// What a pose falls back on and is filled from, which change without a
	// render: the opening pose once it is recorded, and the orbit point.
	const [poseInputs, setPoseInputs] = useState(0)
	const seen = useRef({ opening: openingPose.current, target: new Vector3() })
	useFrame(() => {
		const opening = openingPose.current
		const target = controls?.target
		if (
			opening === seen.current.opening &&
			(!target || seen.current.target.equals(target))
		) {
			return
		}
		seen.current.opening = opening
		if (target) seen.current.target.copy(target)
		setPoseInputs((count) => count + 1)
	})

	const posed = useMemo(
		() =>
			gizmos.cameraIds.flatMap((cameraId) => {
				const pose = posedOnViewport(
					cameras,
					cameraId,
					camera,
					controls,
					openingPose.current,
					model
				)
				const entry = cameras?.find((item) => item.cameraId === cameraId)
				return pose && entry
					? [
							{
								cameraId,
								name: entry.name || 'Camera',
								position: pose.position,
								target: pose.target,
								fov: pose.fov,
								aspect: viewportAspectOf(camera) ?? camera.aspect
							}
						]
					: []
			}),
		// `size` changes with the camera's aspect, and `poseInputs` with the
		// opening pose and the orbit point, all read in place.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[
			camera,
			cameras,
			controls,
			gizmos.cameraIds,
			model,
			openingPose,
			size,
			poseInputs
		]
	)
	const points = useMemo(() => posed.map((entry) => entry.position), [posed])
	useEditorOverlay(group, camera, points, clipExtents)

	// A double-click on a camera is two clicks on it, not a request to focus
	// the view on what lies behind it. The first click already selected it,
	// which takes its click target away, so the drawing keeps the guard.
	const gl = useThree((state) => state.gl)
	const pickedAt = useRef(Number.NEGATIVE_INFINITY)
	const select = useCallback(
		(cameraId: string) => {
			pickedAt.current = performance.now()
			onSelect(cameraId)
		},
		[onSelect]
	)
	useEffect(() => {
		const canvas = gl.domElement
		const keep = (event: MouseEvent) => {
			if (performance.now() - pickedAt.current < DOUBLE_CLICK_MS) {
				event.stopImmediatePropagation()
			}
		}
		canvas.addEventListener('dblclick', keep, { capture: true })
		return () => canvas.removeEventListener('dblclick', keep, { capture: true })
	}, [gl])

	return (
		<group ref={group}>
			{posed.map((entry) => (
				<CameraGizmo
					key={entry.cameraId}
					{...entry}
					selected={entry.cameraId === gizmos.selectedId}
					model={model}
					onSelect={select}
				/>
			))}
		</group>
	)
}

function CameraGizmo({
	cameraId,
	name,
	position,
	target,
	fov,
	aspect,
	selected,
	model,
	onSelect
}: {
	cameraId: string
	name: string
	position: Vector3
	target: Vector3
	/** Its vertical field of view, degrees, and this viewport's aspect. */
	fov: number
	aspect: number
	selected: boolean
	model: Object3D | null | undefined
	onSelect: (cameraId: string) => void
}) {
	const viewportHeight = useThree((state) => state.size.height)
	const gl = useThree((state) => state.gl)
	const drawing = useRef<Group>(null)
	const pick = useRef<Mesh>(null)
	const [hovered, setHovered] = useState(false)
	const lines = useMemo(() => pyramidLines(fov, aspect), [aspect, fov])
	useEditorLayerEvents()
	const behind = useBehind(position, model)
	// Selected, its click target goes, and no pointer-out will follow.
	useEffect(() => {
		if (selected) setHovered(false)
	}, [selected])

	// Facing what it looks at, at the size the screen keeps.
	useFrame((state) => {
		const group = drawing.current
		if (!group) return
		group.position.copy(position)
		group.lookAt(target)
		group.scale.setScalar(
			worldPerPixel(state.camera, position, viewportHeight) *
				(selected ? SELECTED_GIZMO_PX : GIZMO_PX)
		)
	})

	// Read by the raycast through a ref, so it answers what is on screen now.
	const live = useRef({ position, viewportHeight })
	live.current = { position, viewportHeight }
	const raycast = useCallback(
		(caster: Raycaster, intersects: Intersection[]) => {
			if (!caster.camera || !pick.current) return
			const point = hitHandle(
				caster.ray,
				caster.camera,
				live.current.viewportHeight,
				live.current.position,
				PICK_RADIUS_PX
			)
			if (!point) return
			intersects.push({
				distance: caster.ray.origin.distanceTo(point),
				point,
				object: pick.current
			})
		},
		[]
	)

	const pickable = !selected && !behind && hovered
	useEffect(() => {
		if (!pickable) return
		const canvas = gl.domElement
		canvas.style.cursor = 'pointer'
		return () => {
			canvas.style.cursor = ''
		}
	}, [gl, pickable])

	return (
		<group>
			<group ref={drawing}>
				<GuideLine
					points={lines}
					segments
					color={selected ? COLOR : NEUTRAL}
					lineWidth={1}
					transparent
					opacity={selected ? 1 : 0.85}
					{...OVERLAY}
				/>
			</group>
			{/* The selected camera is moved by its knob, not picked again. */}
			{!selected && (
				<mesh
					ref={pick}
					raycast={raycast}
					onPointerOver={(event) => {
						event.stopPropagation()
						// Not while a handle is being dragged across it.
						if (isHandleDragging(gl.domElement)) return
						setHovered(true)
					}}
					// A pointer resting on it when a drag ends gets no new
					// pointer-over: the first move after it hovers it.
					onPointerMove={() => {
						if (!hovered && !isHandleDragging(gl.domElement)) {
							setHovered(true)
						}
					}}
					onPointerOut={() => setHovered(false)}
					onClick={(event: ThreeEvent<MouseEvent>) => {
						// A press that orbited the view is not a pick.
						if (event.delta > CLICK_SLOP_PX) return
						// r3f hands the click to everything under the pointer: only
						// the nearest takes it, and not through the model.
						if (event.intersections[0]?.object !== pick.current) return
						if (behind) return
						event.stopPropagation()
						onSelect(cameraId)
					}}
				/>
			)}
			{pickable && (
				<Html position={position} style={{ pointerEvents: 'none' }}>
					<div className="vv:bg-shell-surface vv:text-foreground vv:ml-4 vv:-translate-y-1/2 vv:rounded-full vv:px-2 vv:py-0.5 vv:text-xs vv:whitespace-nowrap">
						{name}
					</div>
				</Html>
			)}
		</group>
	)
}
