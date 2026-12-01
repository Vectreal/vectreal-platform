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
	Camera,
	GreaterDepth,
	Group,
	Mesh,
	OrthographicCamera,
	PerspectiveCamera,
	Vector3,
	type Intersection,
	type Ray,
	type Raycaster
} from 'three'

import { MIN_PLANE_ANGLE_SIN } from './camera-handles-geometry'
import { CAMERA_LIMITS_LAYER } from './camera-limits-layer'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'

/** Half the target a finger gets: 44 px across. */
export const TOUCH_TARGET_RADIUS_PX = 22
/** Half the target a mouse or pen gets: 20 px across. */
export const POINTER_TARGET_RADIUS_PX = 10
/** Half the dot drawn for a handle, smaller than what it answers to. */
const DOT_RADIUS_PX = 5
/** The dot under the pointer or being dragged: 12 px across. */
const ACTIVE_DOT_RADIUS_PX = 6
/** How strongly a dot shows through the model when it is behind it. */
const HIDDEN_OPACITY = 0.4

/**
 * A dot of a fixed size on screen (`radiusPx`), on the editor layer: a
 * handle's dot, or the ghost a drag leaves where it started. Drawn over the
 * model by default, as a point the model sits around (a look-at point) must
 * be. With `hideBehindModel`, the model hides it as it hides the scene, and
 * a fainter pass shows it only where it is hidden, so a knob behind the
 * model stays findable without doubling where it is not.
 */
export function ScreenDot({
	position,
	radiusPx,
	opacity = 1,
	color = COLOR,
	hideBehindModel = false
}: {
	position: Vector3
	radiusPx: number
	opacity?: number
	color?: string
	hideBehindModel?: boolean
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
					depthTest={hideBehindModel}
					depthWrite={false}
					toneMapped={false}
					transparent
					opacity={opacity}
				/>
			</mesh>
			{hideBehindModel && (
				<mesh renderOrder={1}>
					<sphereGeometry args={[1, 16, 12]} />
					<meshBasicMaterial
						color={color}
						// Only where something nearer hides it.
						depthFunc={GreaterDepth}
						depthWrite={false}
						toneMapped={false}
						transparent
						opacity={opacity * HIDDEN_OPACITY}
					/>
				</mesh>
			)}
		</group>
	)
}

/** A dot handle a path leaves free: where it is, and its least target. */
interface ClearOf {
	position: Vector3
	minRadius?: number
}

/** What a handle answers a press on. */
export type EditorHandleShape =
	| {
			kind: 'dot'
			/**
			 * At least this big in world units, for a handle on a part the
			 * drawing already shows (a camera's body), which can be larger on
			 * screen than the target.
			 */
			minRadius?: number
	  }
	| {
			kind: 'path'
			/** Points in order, pressed anywhere along the lines between them. */
			points: readonly Vector3[]
			/**
			 * Dot handles on the path that win where both answer: the path
			 * leaves each dot's whole target free (a ring through a camera's
			 * body, which moves it more freely).
			 */
			clearOf?: ClearOf | readonly ClearOf[]
			/**
			 * The plane a flat path lies in, by its normal (a level ring's is
			 * up). Seen nearly edge-on, under 5° (`MIN_PLANE_ANGLE_SIN`), the
			 * path is a line across the view that a drag along could not
			 * read, so it takes no presses and they orbit your view instead.
			 */
			planeNormal?: Vector3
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
	/** A dot at `position` (the default) or a path, such as a ring. */
	shape?: EditorHandleShape
	/** Whether to draw the dot; off where the drawing already shows the part. */
	showDot?: boolean
	/**
	 * Whether the model hides the dot where it is behind it, with a faint
	 * pass there (`ScreenDot`): for a knob that travels around the model.
	 */
	hideBehindModel?: boolean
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

/** How far a handle's target reaches for this device's pointer, in px. */
export const handleTargetRadiusPx = () =>
	isCoarsePointer() ? TOUCH_TARGET_RADIUS_PX : POINTER_TARGET_RADIUS_PX

const ringClosest = new Vector3()
const rayClosest = new Vector3()

/**
 * Where `ray` passes `shape` within `radiusPx` on screen, or null: the hit a
 * press on the handle needs, measured in pixels so the target keeps its size
 * at any zoom.
 */
export function hitHandle(
	ray: Ray,
	camera: Camera,
	viewportHeight: number,
	position: Vector3,
	shape: EditorHandleShape,
	radiusPx: number
): Vector3 | null {
	if (shape.kind === 'dot') {
		const radius = Math.max(
			radiusPx * worldPerPixel(camera, position, viewportHeight),
			shape.minRadius ?? 0
		)
		return ray.distanceSqToPoint(position) <= radius * radius
			? ray.closestPointToPoint(position, new Vector3())
			: null
	}
	const { points, planeNormal } = shape
	if (
		planeNormal &&
		Math.abs(ray.direction.dot(planeNormal)) < MIN_PLANE_ANGLE_SIN
	) {
		return null
	}
	const clear = [shape.clearOf ?? []].flat().map((dot) => ({
		position: dot.position,
		radius: Math.max(
			radiusPx * worldPerPixel(camera, dot.position, viewportHeight),
			dot.minRadius ?? 0
		)
	}))
	let best: Vector3 | null = null
	let bestDistance = Infinity
	for (let index = 0; index + 1 < points.length; index++) {
		const start = points[index]
		const end = points[index + 1]
		const distanceSq = ray.distanceSqToSegment(
			start,
			end,
			rayClosest,
			ringClosest
		)
		const radius = radiusPx * worldPerPixel(camera, ringClosest, viewportHeight)
		if (distanceSq > radius * radius) continue
		// Measured as each dot measures its own target, from the ray, so the
		// two meet with no gap a pointer could fall through between them.
		if (
			clear.some(
				(dot) => ray.distanceSqToPoint(dot.position) <= dot.radius * dot.radius
			)
		) {
			continue
		}
		const along = ray.origin.distanceTo(rayClosest)
		if (along < bestDistance) {
			bestDistance = along
			best = rayClosest.clone()
		}
	}
	return best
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
 * - It answers within 22 px of a finger and 10 px of a mouse or pen, and is
 *   drawn smaller, at a size that does not change with zoom.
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
	showDot = true,
	hideBehindModel = false,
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
	const radiusPx = useMemo(handleTargetRadiusPx, [])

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
			{showDot && (
				<ScreenDot
					position={position}
					radiusPx={active ? ACTIVE_DOT_RADIUS_PX : DOT_RADIUS_PX}
					hideBehindModel={hideBehindModel}
				/>
			)}
			{active && (
				<Html position={position} style={{ pointerEvents: 'none' }}>
					<div className="vv:bg-shell-surface vv:text-foreground vv:ml-3 vv:-translate-y-1/2 vv:rounded-full vv:px-2 vv:py-0.5 vv:text-xs vv:whitespace-nowrap vv:tabular-nums">
						{label}
					</div>
				</Html>
			)}
		</group>
	)
}
