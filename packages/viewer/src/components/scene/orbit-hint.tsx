import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { orbitAnchor } from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '../class-names'
import { GuideLine } from './guide-line'
import { pointOnSphere } from './orbit-sphere-geometry'
import { prefersReducedMotion } from './reduced-motion'

import type { Vector3 } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/** What the hint says, beside the first knob a browser sees. */
export const ORBIT_HINT_TEXT = 'Drag the dot to move it around the model'
/** How long the hint stays when nobody drags. */
export const ORBIT_HINT_MS = 6000
/** The arrow's sweep along the height circle: once, `--duration-cinematic`. */
const SWEEP_MS = 700
/** How far round the circle the arrow sweeps, in degrees. */
const SWEEP_DEGREES = 40
/** The arrowhead's barbs, in degrees back along the circle and out from it. */
const HEAD_DEGREES = 5
const SEGMENTS = 24
/** The interaction hint's tag (`interaction-hint.tsx`), set beside the knob. */
const TAG_CLASSES = cn(
	'shell-panel vv:mt-3 vv:ml-3 vv:rounded-full vv:px-3 vv:py-1.5 vv:text-xs vv:whitespace-nowrap vv:text-muted-foreground',
	'vv:transition-opacity vv:duration-300 vv:ease-out vv:starting:opacity-0 vv:motion-reduce:transition-none'
)

/** `--ease-out`, `cubic-bezier(0.16, 1, 0.3, 1)`, near enough for a sweep. */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4)

/**
 * The arrow along the level circle through `knob` around `center`, swept
 * `share` of the way round: the arc, and a head at its tip.
 */
export function orbitHintArrow(
	center: Vector3,
	knob: Vector3,
	share: number
): { arc: Vector3[]; head: Vector3[][] } {
	const { distance, azimuth, elevation } = orbitAnchor(knob, center)
	const radians = Math.PI / 180
	const end = azimuth + SWEEP_DEGREES * share * radians
	const arc: Vector3[] = []
	for (let index = 0; index <= SEGMENTS; index++) {
		const turn = azimuth + ((end - azimuth) * index) / SEGMENTS
		arc.push(pointOnSphere(center, distance, turn, elevation))
	}
	const tip = arc[arc.length - 1]
	const back = end - HEAD_DEGREES * radians
	const head = [
		[pointOnSphere(center, distance, back, elevation + HEAD_DEGREES), tip],
		[pointOnSphere(center, distance, back, elevation - HEAD_DEGREES), tip]
	]
	return { arc, head }
}

/**
 * The one-time hint beside a knob: a tag reading "Drag the dot to move it
 * around the model", and an arrow that sweeps once along the height circle
 * the knob travels on (drawn at once with reduced motion). It goes when the
 * host says the knob moved (`moved`) or after six seconds, and tells the
 * host with `onDone`, which keeps the browser from seeing it again.
 *
 * Shared: a camera's knob shows it today, the light knobs after them, and a
 * browser sees it once for all three.
 */
export function OrbitHint({
	center,
	knob,
	moved,
	onDone
}: {
	center: Vector3
	knob: Vector3
	moved: boolean
	onDone: () => void
}) {
	const invalidate = useThree((state) => state.invalidate)
	const [done, setDone] = useState(false)
	const latestDone = useRef(onDone)
	latestDone.current = onDone

	useEffect(() => {
		if (done) return
		if (moved) {
			setDone(true)
			return
		}
		// Six seconds in view: a hidden page restarts the count when it is
		// back, so a hint nobody saw is never remembered as seen.
		let timer: ReturnType<typeof setTimeout> | undefined
		const count = () => {
			clearTimeout(timer)
			timer = document.hidden
				? undefined
				: setTimeout(() => setDone(true), ORBIT_HINT_MS)
		}
		count()
		document.addEventListener('visibilitychange', count)
		return () => {
			clearTimeout(timer)
			document.removeEventListener('visibilitychange', count)
		}
	}, [done, moved])
	useEffect(() => {
		if (done) latestDone.current()
	}, [done])

	// The sweep, from where the knob was when the hint first showed.
	const [share, setShare] = useState(() => (prefersReducedMotion() ? 1 : 0))
	const started = useRef<number | null>(null)
	useEffect(() => invalidate(), [invalidate])
	useFrame((state) => {
		if (share >= 1) return
		started.current ??= state.clock.elapsedTime
		const t = Math.min(
			1,
			((state.clock.elapsedTime - started.current) * 1000) / SWEEP_MS
		)
		setShare(easeOut(t))
		if (t < 1) state.invalidate()
	})
	const arrow = useMemo(
		() => orbitHintArrow(center, knob, share),
		[center, knob, share]
	)

	if (done) return null
	return (
		<group>
			<GuideLine
				points={arrow.arc}
				color={COLOR}
				lineWidth={2}
				depthWrite={false}
				toneMapped={false}
			/>
			{arrow.head.map((points, index) => (
				<GuideLine
					key={index}
					points={points}
					color={COLOR}
					lineWidth={2}
					depthWrite={false}
					toneMapped={false}
				/>
			))}
			<Html position={knob} style={{ pointerEvents: 'none' }}>
				<div aria-hidden="true" className={TAG_CLASSES}>
					{ORBIT_HINT_TEXT}
				</div>
			</Html>
		</group>
	)
}
