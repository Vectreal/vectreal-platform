import { Html } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState
} from 'react'
import {
	Box3,
	Camera,
	Group,
	Matrix4,
	Mesh,
	OrthographicCamera,
	PerspectiveCamera,
	Raycaster,
	Vector2,
	Vector3,
	type Intersection,
	type Object3D,
	type Ray
} from 'three'

import { cn } from '../class-names'
import { CAMERA_LIMITS_LAYER } from './camera-limits-layer'
import { occlusionRayFar } from './hotspot-occlusion'
import { worldBounds } from './model-measurement'

import type { isRayBlocked as IsRayBlocked } from './occlusion-raycast'
import type { ComponentType } from 'react'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'

/** Half the target a finger gets: 44 px across. */
export const TOUCH_TARGET_RADIUS_PX = 22
/** Half the target a mouse or pen gets: the 22 px disc a handle draws. */
export const POINTER_TARGET_RADIUS_PX = 11
/** The same for a secondary handle's 16 px disc. */
export const SECONDARY_POINTER_TARGET_RADIUS_PX = 8
/** How often the occlusion test runs while frames are drawn, in seconds. */
const OCCLUSION_RETEST_SECONDS = 1 / 15
/**
 * The band drei writes handles' and labels' z-index in: the hotspot
 * markers' band, under an open hotspot's card and the viewer's chrome.
 */
const HANDLE_Z_INDEX_RANGE = [40, 0]

/**
 * A dot of a fixed size on screen (`radiusPx`), on the editor layer, drawn
 * over the model: the ghost a drag leaves where it started.
 */
export function ScreenDot({
	position,
	radiusPx,
	opacity = 1,
	color = COLOR
}: {
	position: Vector3
	radiusPx: number
	opacity?: number
	color?: string
}) {
	const height = useThree((state) => state.size.height)
	const group = useRef<Group>(null)
	useFrame((state) => {
		const scale = radiusPx * worldPerPixel(state.camera, position, height)
		group.current?.scale.setScalar(scale)
	})
	return (
		<group ref={group} position={position}>
			<mesh renderOrder={1}>
				<sphereGeometry args={[1, 16, 12]} />
				<meshBasicMaterial
					color={color}
					depthTest={false}
					depthWrite={false}
					toneMapped={false}
					transparent
					opacity={opacity}
				/>
			</mesh>
		</group>
	)
}

/** What a handle answers a press on: a dot around its position. */
export interface EditorHandleShape {
	kind: 'dot'
	/**
	 * At least this big in world units, for a handle on a part the drawing
	 * already shows (a camera's body), which can be larger on screen than
	 * the target.
	 */
	minRadius?: number
}

export interface EditorHandleDrag {
	/** The pointer's ray, in world space. */
	ray: Ray
	shiftKey: boolean
	altKey: boolean
}

export interface EditorHandleProps {
	/** Where the handle sits: its dot, and its label. */
	position: Vector3
	/** Its name and value ("Turn: 30° left"), shown on hover and while dragged. */
	label: string
	/** Called on every move of a drag; the caller decides where it goes. */
	onDrag: (drag: EditorHandleDrag) => void
	onDragStart?: () => void
	onDragEnd?: () => void
	/** Told when the pointer comes onto the handle and leaves it. */
	onHoverChange?: (hovered: boolean) => void
	/** What it answers a press on: its disc's target, or a larger part. */
	shape?: EditorHandleShape
	/** The icon on its disc: what dragging it does (move, distance, aim). */
	icon?: ComponentType<{ className?: string }>
	/** A smaller disc, 16 px, for a handle beside a main one. */
	secondary?: boolean
	/**
	 * The model, for a knob that travels around it: where the model is in
	 * front of it, its disc goes faint and dashed, still there to grab.
	 */
	occluder?: Object3D | null
}

/** World units per CSS pixel at `point`, as `camera` sees it. */
export function worldPerPixel(
	camera: Camera,
	point: Vector3,
	viewportHeight: number
): number {
	if (viewportHeight <= 0) return 0
	if (camera instanceof OrthographicCamera) {
		return (camera.top - camera.bottom) / camera.zoom / viewportHeight
	}
	const fov = camera instanceof PerspectiveCamera ? camera.fov : 50
	const distance = camera.getWorldPosition(new Vector3()).distanceTo(point)
	return (2 * distance * Math.tan((fov * Math.PI) / 360)) / viewportHeight
}

/** Whether the primary pointer is a finger. */
export const isCoarsePointer = () =>
	typeof window !== 'undefined' &&
	typeof window.matchMedia === 'function' &&
	window.matchMedia('(pointer: coarse)').matches

/**
 * How far a handle's target reaches for this device's pointer, in px: its
 * disc for a mouse or pen, 44 px across for a finger.
 */
export const handleTargetRadiusPx = (secondary = false) =>
	isCoarsePointer()
		? TOUCH_TARGET_RADIUS_PX
		: secondary
			? SECONDARY_POINTER_TARGET_RADIUS_PX
			: POINTER_TARGET_RADIUS_PX

/**
 * Where `ray` passes the handle within `radiusPx` on screen, or null: the hit
 * a press on the handle needs, measured in pixels so the target keeps its
 * size at any zoom.
 */
export function hitHandle(
	ray: Ray,
	camera: Camera,
	viewportHeight: number,
	position: Vector3,
	shape: EditorHandleShape,
	radiusPx: number
): Vector3 | null {
	const radius = Math.max(
		radiusPx * worldPerPixel(camera, position, viewportHeight),
		shape.minRadius ?? 0
	)
	return ray.distanceSqToPoint(position) <= radius * radius
		? ray.closestPointToPoint(position, new Vector3())
		: null
}

/** The model's bounds, read from its cached measurement once per test. */
const occluderBox = new Box3()
const occluderSize = new Vector3()
const handleOnScreen = new Vector3()
const ndc = new Vector2()

/** What the last occlusion test saw: the view, the handle, and when. */
export interface OcclusionTest {
	view: Matrix4
	at: Vector3
	elapsed: number
}

/**
 * Whether a handle's occlusion test is due on this frame: at once when the
 * view or the handle moved (or nothing was tested yet), and otherwise every
 * `OCCLUSION_RETEST_SECONDS` while frames are drawn, which catches what moves
 * the model itself (an animation, a new size, a new model). Never at rest,
 * where nothing is drawn.
 */
export function isOcclusionTestDue(
	last: OcclusionTest | null,
	view: Matrix4,
	at: Vector3
): boolean {
	return (
		!last ||
		!last.view.equals(view) ||
		!last.at.equals(at) ||
		last.elapsed >= OCCLUSION_RETEST_SECONDS
	)
}

/**
 * Whether `occluder` stands in front of `position` as the camera sees it,
 * with the bounds tree the hotspot markers use (loaded on demand, as it is
 * for them), tested when `isOcclusionTestDue` says so.
 */
function useBehind(position: Vector3, occluder: Object3D | null | undefined) {
	const invalidate = useThree((state) => state.invalidate)
	const [behind, setBehind] = useState(false)
	const isRayBlocked = useRef<typeof IsRayBlocked | null>(null)
	const tested = useRef<OcclusionTest | null>(null)
	const raycaster = useMemo(() => new Raycaster(), [])
	useEffect(() => {
		if (!occluder) return
		let live = true
		import('./occlusion-raycast').then((module) => {
			if (!live) return
			isRayBlocked.current = module.isRayBlocked
			tested.current = null
			invalidate()
		})
		return () => {
			live = false
		}
	}, [invalidate, occluder])
	useFrame(({ camera }, delta) => {
		const blocked = isRayBlocked.current
		if (!occluder || !blocked) return
		const last = tested.current
		if (last) last.elapsed += delta
		if (!isOcclusionTestDue(last, camera.matrixWorld, position)) return
		// r3f updates world matrices after every frame subscriber, and a new
		// model is placed in a layout effect: on the first test, as the
		// hotspots do, read where it stands now. Later tests read the last
		// frame's, at most a frame behind.
		if (!last) occluder.updateWorldMatrix(true, true)
		tested.current = {
			view: camera.matrixWorld.clone(),
			at: position.clone(),
			elapsed: 0
		}
		// Along the line of sight through the handle on screen, for an
		// orthographic view as much as a perspective one.
		handleOnScreen.copy(position).project(camera)
		raycaster.setFromCamera(ndc.set(handleOnScreen.x, handleOnScreen.y), camera)
		const diagonal = worldBounds(occluder, occluderBox)
			.getSize(occluderSize)
			.length()
		const far = occlusionRayFar(
			raycaster.ray.origin.distanceTo(position),
			diagonal
		)
		if (far === 0) return setBehind(false)
		raycaster.near = 0
		raycaster.far = far
		setBehind(blocked(occluder, raycaster))
	})
	return Boolean(occluder) && behind
}

/**
 * The pointer dragging a handle on each canvas: one drag at a time, so a
 * second finger neither starts another nor ends this one.
 */
const draggingPointer = new WeakMap<HTMLCanvasElement, number>()

/** How many handles each raycaster is reaching the editor layer for. */
const raycasterUsers = new WeakMap<Raycaster, number>()

/**
 * A handle on an editor drawing: something a host drags in the scene, such
 * as a camera's body or a light's bulb. Shared by every in-scene editing aid,
 * so they all answer the same way:
 *
 * - A press on it drags it and wins over orbiting your view: the controls
 *   pause until it lets go (or the press is cancelled), and the pointer stays
 *   captured, so the drag goes on past the handle's edge. A press anywhere
 *   else orbits as before, and a double-click on it focuses nothing.
 * - It looks like a control, not like the drawing: a disc in the surface a
 *   button uses, with an icon for what it does, an orange ring and a little
 *   growth under the pointer or a drag. Lines in the scene are never
 *   handles. The disc ignores the pointer; the press is the canvas's, found
 *   by `hitHandle`, so the target is the disc for a mouse or pen and 44 px
 *   across for a finger, at any zoom.
 * - Hover and a drag show its `label` beside it.
 *
 * It does not move itself. Each drag move hands the caller the pointer's ray,
 * and the caller decides where that puts what it moves, which then comes
 * back as `position`. On the editor layer, so captures leave it out.
 */
export function EditorHandle({
	position,
	label,
	onDrag,
	onDragStart,
	onDragEnd,
	shape = { kind: 'dot' },
	icon: Icon,
	secondary = false,
	occluder,
	onHoverChange
}: EditorHandleProps) {
	const camera = useThree((state) => state.camera)
	const raycaster = useThree((state) => state.raycaster)
	const gl = useThree((state) => state.gl)
	const controls = useThree(
		(state) => state.controls as { enabled?: boolean } | null
	)
	const height = useThree((state) => state.size.height)
	const [hovered, setHovered] = useState(false)
	const [dragging, setDragging] = useState(false)
	const hitMesh = useRef<Mesh>(null)
	const isDragging = useRef(false)
	const radiusPx = useMemo(() => handleTargetRadiusPx(secondary), [secondary])

	// Events reach the handle on the editor layer, which the raycaster leaves
	// out by default. Counted, since several handles share the raycaster.
	useLayoutEffect(() => {
		raycasterUsers.set(raycaster, (raycasterUsers.get(raycaster) ?? 0) + 1)
		raycaster.layers.enable(CAMERA_LIMITS_LAYER)
		return () => {
			const users = (raycasterUsers.get(raycaster) ?? 1) - 1
			raycasterUsers.set(raycaster, users)
			if (users === 0) raycaster.layers.disable(CAMERA_LIMITS_LAYER)
		}
	}, [raycaster])

	// Read by the raycast through a ref, so it answers what is on screen now.
	const live = useRef({ position, shape, height, radiusPx })
	live.current = { position, shape, height, radiusPx }
	const raycast = useCallback(
		(caster: Raycaster, intersects: Intersection[]) => {
			const { position, shape, height, radiusPx } = live.current
			const point = hitHandle(
				caster.ray,
				caster.camera ?? camera,
				height,
				position,
				shape,
				radiusPx
			)
			if (!point || !hitMesh.current) return
			intersects.push({
				distance: caster.ray.origin.distanceTo(point),
				point,
				object: hitMesh.current
			})
		},
		[camera]
	)

	// Whether the controls were on before the press: given back as they were,
	// so a handle never turns on controls something else had off.
	const controlsWereEnabled = useRef<boolean | undefined>(undefined)
	const stopListening = useRef<(() => void) | null>(null)
	const pointerId = useRef<number | null>(null)
	const end = useCallback(() => {
		if (!isDragging.current) return
		stopListening.current?.()
		stopListening.current = null
		if (draggingPointer.get(gl.domElement) === pointerId.current) {
			draggingPointer.delete(gl.domElement)
		}
		pointerId.current = null
		isDragging.current = false
		setDragging(false)
		if (controls && controlsWereEnabled.current !== undefined) {
			controls.enabled = controlsWereEnabled.current
		}
		onDragEnd?.()
	}, [controls, gl, onDragEnd])
	// The latest `end`, for the page's listeners and for a drag the
	// drawing's removal cuts short, which still ends and gives the controls
	// back.
	const endOnUnmount = useRef(end)
	endOnUnmount.current = end
	useEffect(() => () => endOnUnmount.current(), [])

	const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
		if (event.button !== 0) return
		// One drag at a time on the canvas, whichever handle has it.
		if (draggingPointer.has(gl.domElement)) return
		event.stopPropagation()
		;(event.target as unknown as Element).setPointerCapture(event.pointerId)
		isDragging.current = true
		pointerId.current = event.pointerId
		draggingPointer.set(gl.domElement, event.pointerId)
		setDragging(true)
		// Ended by the page's own pointerup or pointercancel, listened for from
		// the press itself: R3F hands no object a lost capture.
		const finish = (up: PointerEvent) => {
			if (up.pointerId === pointerId.current) endOnUnmount.current()
		}
		window.addEventListener('pointerup', finish)
		window.addEventListener('pointercancel', finish)
		stopListening.current = () => {
			window.removeEventListener('pointerup', finish)
			window.removeEventListener('pointercancel', finish)
		}
		controlsWereEnabled.current = controls?.enabled
		if (controls) controls.enabled = false
		onDragStart?.()
	}
	const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
		if (!isDragging.current || event.pointerId !== pointerId.current) return
		event.stopPropagation()
		onDrag({ ray: event.ray, shiftKey: event.shiftKey, altKey: event.altKey })
	}

	const active = hovered || dragging
	const behind = useBehind(position, occluder)
	useEffect(() => {
		if (!active) return
		const canvas = gl.domElement
		canvas.style.cursor = dragging ? 'grabbing' : 'grab'
		return () => {
			canvas.style.cursor = ''
		}
	}, [active, dragging, gl])

	// A double-click on a handle is two presses on it, not a request to focus
	// the view on what lies behind it.
	useEffect(() => {
		if (!active) return
		const canvas = gl.domElement
		const keep = (event: MouseEvent) => event.stopImmediatePropagation()
		canvas.addEventListener('dblclick', keep, { capture: true })
		return () => canvas.removeEventListener('dblclick', keep, { capture: true })
	}, [active, gl])

	// Told on a change only, so a drawing revealing its guide on hover
	// re-renders once per change, not per move.
	const onHover = useRef(onHoverChange)
	onHover.current = onHoverChange
	useEffect(() => {
		onHover.current?.(hovered)
	}, [hovered])
	useEffect(() => () => onHover.current?.(false), [])

	return (
		<group>
			<mesh
				ref={hitMesh}
				raycast={raycast}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerOver={(event) => {
					event.stopPropagation()
					// Not while another handle is being dragged across it.
					if (draggingPointer.has(gl.domElement)) return
					setHovered(true)
				}}
				onPointerOut={() => setHovered(false)}
			/>
			<Html
				position={position}
				center
				zIndexRange={HANDLE_Z_INDEX_RANGE}
				style={{ pointerEvents: 'none' }}
			>
				<div
					aria-hidden="true"
					className={cn(
						'vv:bg-primary vv:text-primary-foreground vv:border-background/60 vv:grid vv:place-items-center vv:rounded-full vv:border vv:shadow-md',
						'vv:transition-[scale,box-shadow,opacity] vv:duration-150 vv:ease-out vv:motion-reduce:transition-none',
						secondary ? 'vv:size-4' : 'vv:size-[22px]',
						active && 'vv:ring-orange vv:scale-[1.12] vv:ring-2',
						behind && 'vv:border-dashed vv:opacity-45 vv:shadow-none'
					)}
				>
					{Icon && (
						<Icon className={secondary ? 'vv:size-2.5' : 'vv:size-3.5'} />
					)}
				</div>
			</Html>
			{active && (
				<Html
					position={position}
					zIndexRange={HANDLE_Z_INDEX_RANGE}
					style={{ pointerEvents: 'none' }}
				>
					<div className="vv:bg-shell-surface vv:text-foreground vv:ml-4 vv:-translate-y-1/2 vv:rounded-full vv:px-2 vv:py-0.5 vv:text-xs vv:whitespace-nowrap vv:tabular-nums">
						{label}
					</div>
				</Html>
			)}
		</group>
	)
}
