import { Html, Line } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type RefObject
} from 'react'
import { Group, Mesh, Vector3, type PerspectiveCamera } from 'three'

import { posedOnViewport, useEditorOverlay } from './camera-limits-drawing'
import { hitHandle, useEditorLayerEvents, worldPerPixel } from './editor-handle'

import type { ClipExtentRegistry } from './clip-extents'
import type { CameraProps } from '@vctrl/core'
import type { OpeningPose } from '@vctrl/core/scene-camera'
import type { Intersection, Raycaster } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/** A drawing's lines: a neutral grey that reads on either theme's stage. */
const NEUTRAL = '#8c8c8c'
const OVERLAY = { depthWrite: false, toneMapped: false } as const
/** How long a camera's drawing is on screen, and the selected one's. */
const GIZMO_PX = 22
const SELECTED_GIZMO_PX = 34
/** Half the click target round a camera's drawing: 30 px across. */
const PICK_RADIUS_PX = 15
/** A press that moved past this, in px, orbited the view: not a click. */
const CLICK_SLOP_PX = 2

/**
 * A camera drawn as a small frustum one unit deep, its eye at the origin and
 * looking down +z, with a tick over its top edge saying which way is up.
 */
const FRUSTUM: Vector3[] = (() => {
	const width = 0.55
	const height = 0.38
	const corners = [
		new Vector3(-width, -height, 1),
		new Vector3(width, -height, 1),
		new Vector3(width, height, 1),
		new Vector3(-width, height, 1)
	]
	const eye = new Vector3()
	return [
		...corners.flatMap((corner) => [eye, corner]),
		...corners.flatMap((corner, index) => [
			corner,
			corners[(index + 1) % corners.length]
		]),
		new Vector3(-0.2, height + 0.06, 1),
		new Vector3(0, height + 0.26, 1),
		new Vector3(0, height + 0.26, 1),
		new Vector3(0.2, height + 0.06, 1)
	]
})()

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
 * planes, as the other camera drawings are.
 */
export function CameraGizmoDrawing({
	gizmos,
	cameras,
	openingPose,
	clipExtents,
	onSelect
}: {
	gizmos: CameraGizmos
	cameras: CameraProps['cameras']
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

	const posed = useMemo(
		() =>
			gizmos.cameraIds.flatMap((cameraId) => {
				const pose = posedOnViewport(
					cameras,
					cameraId,
					camera,
					controls,
					openingPose.current
				)
				const entry = cameras?.find((item) => item.cameraId === cameraId)
				return pose && entry
					? [
							{
								cameraId,
								name: entry.name || 'Camera',
								position: pose.position,
								target: pose.target
							}
						]
					: []
			}),
		// `size` changes with the camera's aspect, which is read in place.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[camera, cameras, controls, gizmos.cameraIds, openingPose, size]
	)
	const points = useMemo(() => posed.map((entry) => entry.position), [posed])
	useEditorOverlay(group, camera, points, clipExtents)

	return (
		<group ref={group}>
			{posed.map((entry) => (
				<CameraGizmo
					key={entry.cameraId}
					{...entry}
					selected={entry.cameraId === gizmos.selectedId}
					onSelect={onSelect}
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
	selected,
	onSelect
}: {
	cameraId: string
	name: string
	position: Vector3
	target: Vector3
	selected: boolean
	onSelect: (cameraId: string) => void
}) {
	const viewportHeight = useThree((state) => state.size.height)
	const gl = useThree((state) => state.gl)
	const drawing = useRef<Group>(null)
	const pick = useRef<Mesh>(null)
	const [hovered, setHovered] = useState(false)
	useEditorLayerEvents()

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

	const pickable = !selected && hovered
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
				<Line
					points={FRUSTUM}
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
						setHovered(true)
					}}
					onPointerOut={() => setHovered(false)}
					onClick={(event: ThreeEvent<MouseEvent>) => {
						// A press that orbited the view is not a pick.
						if (event.delta > CLICK_SLOP_PX) return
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
