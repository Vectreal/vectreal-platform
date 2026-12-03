import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useMemo, useRef } from 'react'

import DistanceIcon from '../assets/distance-icon'
import {
	distanceAlongLine,
	distanceAtDrag,
	screenAngle
} from './camera-handles-geometry'
import {
	EditorHandle,
	handleTargetRadiusPx,
	pointerScreenY,
	type EditorHandleDrag
} from './editor-handle'

import type { Vector3 } from 'three'

/** Where a drag started, read from its first move. */
type DragStart =
	/** Along the knob's line to its center, from `along` there. */
	| { line: Vector3; along: number }
	/** The line points at the viewer: up the screen from `y`. */
	| { y: number }

/** How far under its knob the grip rides on screen, in px. */
export const DISTANCE_GRIP_OFFSET_PX = 26

/**
 * The grip's offset for this device's pointer: 26 px, or farther where the
 * knob's and the grip's targets would overlap (a finger's 44 px targets),
 * so a press always reaches the one it is on.
 */
export const distanceGripOffsetPx = () =>
	Math.max(
		DISTANCE_GRIP_OFFSET_PX,
		handleTargetRadiusPx() + handleTargetRadiusPx(true)
	)

/**
 * The Distance grip: a small handle riding under a knob on screen, at any
 * zoom and from any side. Drag it toward what the knob orbits to bring the
 * knob closer, away to move it farther, within `limits`: the knob follows
 * the pointer along its line to `center`. Where that line points at the
 * viewer, up the screen is farther instead. Shared by cameras and local
 * lights; the caller turns the distance into where the knob goes.
 */
export function DistanceGrip({
	knob,
	center,
	distance,
	limits,
	value,
	label = `Distance: ${value} · drag toward or away`,
	onDistance,
	onActiveChange,
	onDraggingChange
}: {
	/** The knob the grip rides under. */
	knob: Vector3
	/** What the knob orbits: the far end of its line. */
	center: Vector3
	/** How far the knob is from what it orbits now. */
	distance: number
	limits: { closest: number; farthest: number }
	/** The distance as the sidebar reads it ("1.2×"), for the label. */
	value: string
	/** What the grip says on hover and while dragged, naming what it sets. */
	label?: string
	onDistance: (distance: number) => void
	onActiveChange?: (active: boolean) => void
	onDraggingChange?: (dragging: boolean) => void
}) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const offsetPx = useMemo(distanceGripOffsetPx, [])
	// The arrows lie along the knob's line to its center as it shows on
	// screen, turned every frame the view or the knob moves; where the line
	// is a dot, they keep the way they last lay.
	const arrows = useRef<SVGSVGElement>(null)
	const Arrows = useCallback(
		({ className }: { className?: string }) => (
			<DistanceIcon ref={arrows} className={className} />
		),
		[]
	)
	useFrame((state) => {
		const angle = screenAngle(
			center,
			knob,
			state.camera,
			state.size.width,
			state.size.height
		)
		if (angle !== undefined && arrows.current)
			arrows.current.style.rotate = `${angle.toFixed(1)}deg`
	})
	// The distance the drag started at, and where the pointer was, from its
	// first move: along the line, unless it points at the viewer then.
	const start = useRef<{ distance: number; from: DragStart | null } | null>(
		null
	)
	const drag = ({ ray }: EditorHandleDrag) => {
		const current = start.current
		if (!current) return
		if (!current.from) {
			const line = knob.clone().sub(center)
			// A knob at its center has no line to follow.
			const along =
				line.lengthSq() > 0
					? distanceAlongLine(ray, center, line.normalize())
					: undefined
			current.from =
				along === undefined
					? { y: pointerScreenY(ray, camera, viewportHeight) }
					: { line, along }
		}
		const { from } = current
		if ('y' in from) {
			const y = pointerScreenY(ray, camera, viewportHeight)
			onDistance(distanceAtDrag(current.distance, from.y - y, limits))
			return
		}
		// End-on, or past the line's vanishing point: held where it was until
		// the pointer is back on the line.
		const along = distanceAlongLine(ray, center, from.line)
		if (along === undefined) return
		onDistance(
			Math.min(
				limits.farthest,
				Math.max(limits.closest, current.distance + along - from.along)
			)
		)
	}
	return (
		<EditorHandle
			position={knob}
			offsetPx={offsetPx}
			label={label}
			icon={Arrows}
			secondary
			onDragStart={() => {
				start.current = { distance, from: null }
			}}
			onDragEnd={() => {
				start.current = null
			}}
			onDrag={drag}
			onActiveChange={onActiveChange}
			onDraggingChange={onDraggingChange}
		/>
	)
}
