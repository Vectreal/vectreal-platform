import { useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'

import DistanceIcon from '../assets/distance-icon'
import { distanceAtDrag } from './camera-handles-geometry'
import {
	EditorHandle,
	handleTargetRadiusPx,
	pointerScreenY,
	type EditorHandleDrag
} from './editor-handle'

import type { Vector3 } from 'three'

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
 * zoom and from any side. Drag it up to move the knob farther from what it
 * orbits, down to bring it closer, within `limits`. Shared by cameras and
 * local lights; the caller turns the distance into where the knob goes.
 */
export function DistanceGrip({
	knob,
	distance,
	limits,
	value,
	onDistance,
	onActiveChange
}: {
	/** The knob the grip rides under. */
	knob: Vector3
	/** How far the knob is from what it orbits now. */
	distance: number
	limits: { closest: number; farthest: number }
	/** The distance as the sidebar reads it ("1.2×"), for the label. */
	value: string
	onDistance: (distance: number) => void
	onActiveChange?: (active: boolean) => void
}) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const offsetPx = useMemo(distanceGripOffsetPx, [])
	// Where the drag started: the distance, and the pointer's height on
	// screen, read from its first move.
	const start = useRef<{ distance: number; y: number | null } | null>(null)
	const drag = ({ ray }: EditorHandleDrag) => {
		if (!start.current) return
		const y = pointerScreenY(ray, camera, viewportHeight)
		start.current.y ??= y
		onDistance(
			distanceAtDrag(start.current.distance, start.current.y - y, limits)
		)
	}
	return (
		<EditorHandle
			position={knob}
			offsetPx={offsetPx}
			label={`Distance: ${value} · drag up or down`}
			icon={DistanceIcon}
			secondary
			onDragStart={() => {
				start.current = { distance, y: null }
			}}
			onDragEnd={() => {
				start.current = null
			}}
			onDrag={drag}
			onActiveChange={onActiveChange}
		/>
	)
}
