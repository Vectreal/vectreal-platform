import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'

import { ScreenDot } from './editor-handle'
import { orbitSphereLines, orbitTrailPoints } from './orbit-sphere-geometry'
import { prefersReducedMotion } from './reduced-motion'

import type { Vector3 } from 'three'

/** The part of drei's `Line` this fades. */
type FadedLine = { material: { opacity: number } }

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/**
 * An overlay, not part of the scene: it leaves the depth that ambient
 * occlusion reads alone and keeps its color through tone mapping. Depth is
 * still tested, so the model hides the sphere's far side.
 */
const OVERLAY = { depthWrite: false, toneMapped: false } as const

/**
 * How the orbit sphere shows: not at all, revealed (a knob is under the
 * pointer, or on touch, where there is no hover, while its item is open), or
 * under a drag, a little stronger.
 */
export type OrbitSphereShown = 'off' | 'revealed' | 'dragging'

const SPHERE_OPACITY: Record<OrbitSphereShown, number> = {
	off: 0,
	revealed: 0.15,
	dragging: 0.25
}
/** How long the sphere takes to fade in or out. */
const SPHERE_FADE_MS = 120
/** How long a drag's ghost and trail take to fade once it lets go. */
const GHOST_FADE_MS = 200
const GHOST_OPACITY = 0.4
const TRAIL_OPACITY = 0.6
const GHOST_RADIUS_PX = 5

/**
 * An opacity easing linearly to `target` over `durationMs`, at once with
 * reduced motion. `apply` is handed each value on the frames that change
 * it; the viewer draws nothing once it has arrived.
 */
function useFade(
	target: number,
	durationMs: number,
	apply: (opacity: number) => void
) {
	const invalidate = useThree((state) => state.invalidate)
	const fade = useRef({ from: target, to: target, progress: 1, value: target })
	const latest = useRef(apply)
	latest.current = apply
	useEffect(() => {
		const current = fade.current
		if (current.to === target) return
		fade.current = {
			from: current.value,
			to: target,
			progress: 0,
			value: current.value
		}
		invalidate()
	}, [invalidate, target])
	useFrame((state, delta) => {
		const current = fade.current
		if (current.progress >= 1) return
		current.progress =
			prefersReducedMotion() || durationMs <= 0
				? 1
				: Math.min(1, current.progress + (delta * 1000) / durationMs)
		current.value =
			current.from + (current.to - current.from) * current.progress
		latest.current(current.value)
		if (current.progress < 1) state.invalidate()
	})
	return fade
}

/**
 * The sphere a knob travels on, around `center` at `radius`: the equator
 * and two meridians, faint, on the editor layer of the drawing it sits in.
 * With `dome`, the upper half only, for lights that never go below level.
 * Shared by every orbit drawing: cameras, studio lights, local lights.
 */
export function OrbitSphereGuide({
	center,
	radius,
	shown,
	dome = false
}: {
	center: Vector3
	radius: number
	shown: OrbitSphereShown
	dome?: boolean
}) {
	const lines = useMemo(
		() => orbitSphereLines(center, radius, { dome }),
		[center, dome, radius]
	)
	const refs = useRef<(FadedLine | null)[]>([])
	const [visible, setVisible] = useState(shown !== 'off')
	const fade = useFade(SPHERE_OPACITY[shown], SPHERE_FADE_MS, (opacity) => {
		for (const line of refs.current) {
			if (line) line.material.opacity = opacity
		}
		if (opacity === 0) setVisible(false)
	})
	useEffect(() => {
		if (shown !== 'off') setVisible(true)
	}, [shown])

	if (!visible) return null
	return (
		<group>
			{lines.map((points, index) => (
				<Line
					key={index}
					ref={(line) => {
						refs.current[index] = line
					}}
					points={points}
					color={COLOR}
					lineWidth={1}
					transparent
					opacity={fade.current.value}
					{...OVERLAY}
				/>
			))}
		</group>
	)
}

/**
 * What a drag leaves while it runs: a ghost knob where it started and the
 * trail over the sphere around `center` to where the knob is now. Fades
 * once it lets go (`from` null). Information, not decoration, so it stays
 * with reduced motion, only without the fade.
 */
export function OrbitDragGhost({
	center,
	from,
	to
}: {
	center: Vector3
	from: Vector3 | null
	to: Vector3
}) {
	// The last drag's ends, kept while it fades out.
	const [last, setLast] = useState<{ from: Vector3; to: Vector3 } | null>(null)
	useEffect(() => {
		if (from) setLast({ from, to })
	}, [from, to])
	const trail = useMemo(
		() => (last ? orbitTrailPoints(center, last.from, last.to) : null),
		[center, last]
	)
	const [fading, setFading] = useState(0)
	// At once when a drag starts, so letting go always fades from whole.
	useFade(from ? 1 : 0, from ? 0 : GHOST_FADE_MS, (value) => {
		setFading(value)
		if (value === 0) setLast(null)
	})
	// Whole while the drag runs; only letting go fades.
	const strength = from ? 1 : fading

	if (!last || !trail) return null
	return (
		<group>
			<ScreenDot
				position={last.from}
				radiusPx={GHOST_RADIUS_PX}
				opacity={GHOST_OPACITY * strength}
			/>
			<Line
				points={trail}
				color={COLOR}
				lineWidth={1.5}
				transparent
				opacity={TRAIL_OPACITY * strength}
				{...OVERLAY}
			/>
		</group>
	)
}
