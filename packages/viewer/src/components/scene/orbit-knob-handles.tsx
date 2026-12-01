import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import {
	formatHeight,
	formatTurn,
	orbitAnchor,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
import { useMemo, useRef, useState } from 'react'

import MoveIcon from '../assets/move-icon'
import {
	FULL_SPHERE,
	orbitAtRay,
	orbitRingPoints,
	type ElevationRange
} from './camera-handles-geometry'
import {
	EditorHandle,
	isCoarsePointer,
	worldPerPixel,
	type EditorHandleDrag
} from './editor-handle'
import {
	caughtDetent,
	pointOnSphere,
	turnArcPoints
} from './orbit-sphere-geometry'
import {
	OrbitDragGhost,
	OrbitSphereGuide,
	type OrbitSphereShown
} from './orbit-sphere-guide'

import type { Object3D, Vector3 } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
const OVERLAY = { depthWrite: false, toneMapped: false } as const
const DEGREES = 180 / Math.PI
/** A detent catches within this of the knob on screen, and lets go past twice it. */
const DETENT_CATCH_PX = 8
const DETENT_RELEASE_PX = 16
/** The height circle and turn arc at rest, and lit (hover, drag, touch). */
const GUIDE_REST_OPACITY = 0.35
const GUIDE_LIT_OPACITY = 0.6
/** Level: what a knob's height catches on unless told otherwise. */
const LEVEL = [0] as const

export interface OrbitKnobHandlesProps {
	/** What the knob orbits: the center of its sphere. */
	center: Vector3
	/** Where the knob is; its distance from `center` is the sphere's radius. */
	position: Vector3
	/** The knob's label: "{label}: 30° left, 20° up{labelSuffix}". */
	label: string
	labelSuffix?: string
	/** The knob's least target, for a knob drawn larger than its disc. */
	knobMinRadius?: number
	/** The model, which the knob's disc shows faintly through. */
	occluder?: Object3D | null
	/** The heights the knob may reach. */
	range?: ElevationRange
	/** The heights it catches on, in degrees: level, by default. */
	heightDetents?: readonly number[]
	/**
	 * Every drag's place around `center`, at the knob's drawn distance: the
	 * caller stores it back, and the knob follows.
	 */
	onAnchor: (anchor: OrbitAnchor) => void
}

/**
 * A knob on the orbit sphere, in the language every knob in the scene
 * shares: the disc moves it; thin orange lines show where it can go, and
 * never take a press.
 *
 * - **Knob**: drag to move it around `center` at its distance: turn and
 *   height. Behind the model, its disc shows faintly through it.
 * - **Height circle**: the level circle through the knob. Always shown (the
 *   one orbit cue at rest).
 * - **Turn arc**: the vertical arc through the knob, shown with the sphere.
 * - **Sphere**: revealed on hover over the knob (and at rest on touch, which
 *   has no hover), a little stronger while dragging, with a ghost where the
 *   drag started and its trail.
 *
 * The height catches on `heightDetents` (within 8 px, let go past 16), and
 * Shift puts turn and height on 15° steps instead: the ways to move along
 * one of the lines, with the sidebar's Turn and Height sliders.
 */
export function OrbitKnobHandles({
	center,
	position,
	label,
	labelSuffix = '',
	knobMinRadius,
	occluder,
	range = FULL_SPHERE,
	heightDetents = LEVEL,
	onAnchor
}: OrbitKnobHandlesProps) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const anchor = useMemo(
		() => orbitAnchor(position, center),
		[center, position]
	)
	const ring = useMemo(
		() => orbitRingPoints(center, position),
		[center, position]
	)
	const arc = useMemo(
		() => turnArcPoints(center, anchor.distance, anchor.azimuth, range),
		[anchor.azimuth, anchor.distance, center, range]
	)

	// Whether the knob is under the pointer or being dragged, and where the
	// drag started: what reveals the sphere and leaves the ghost.
	const [hovered, setHovered] = useState(false)
	const [dragStart, setDragStart] = useState<Vector3 | null>(null)
	const dragging = dragStart !== null
	const coarse = useMemo(isCoarsePointer, [])
	const shown: OrbitSphereShown = dragging
		? 'dragging'
		: hovered || coarse
			? 'revealed'
			: 'off'
	const lit = shown !== 'off'

	// The detent a drag is caught on, held until it pulls clear.
	const heldHeight = useRef<number | null>(null)
	const startDrag = () => {
		heldHeight.current = null
		setDragStart(position.clone())
	}
	const withDetent = (next: OrbitAnchor, snap: boolean): OrbitAnchor => {
		if (snap) return next
		const degreesPerPx =
			(worldPerPixel(camera, position, viewportHeight) / anchor.distance) *
			DEGREES
		heldHeight.current = caughtDetent(
			next.elevation,
			heightDetents,
			DETENT_CATCH_PX * degreesPerPx,
			DETENT_RELEASE_PX * degreesPerPx,
			heldHeight.current
		)
		return heldHeight.current === null
			? next
			: { ...next, elevation: heldHeight.current }
	}
	const dragKnob = ({ ray, shiftKey }: EditorHandleDrag) =>
		onAnchor(
			withDetent(
				orbitAtRay(ray, center, position, { snap: shiftKey, range }),
				shiftKey
			)
		)

	// A short mark across the turn arc at each detent, while dragging.
	const ticks = useMemo(
		() =>
			heightDetents.map((height) => [
				pointOnSphere(center, anchor.distance * 0.96, anchor.azimuth, height),
				pointOnSphere(center, anchor.distance * 1.04, anchor.azimuth, height)
			]),
		[anchor.azimuth, anchor.distance, center, heightDetents]
	)

	const turn = formatTurn(anchor.azimuth * DEGREES)
	const height = formatHeight(anchor.elevation)

	return (
		<group>
			<OrbitSphereGuide
				center={center}
				radius={anchor.distance}
				shown={shown}
				dome={range.lowest >= 0}
			/>
			{/* Mounted throughout, so it can fade once a drag lets go. */}
			<OrbitDragGhost center={center} from={dragStart} to={position} />
			<Line
				points={ring}
				color={COLOR}
				lineWidth={1}
				transparent
				opacity={lit ? GUIDE_LIT_OPACITY : GUIDE_REST_OPACITY}
				{...OVERLAY}
			/>
			{lit && (
				<Line
					points={arc}
					color={COLOR}
					lineWidth={1}
					transparent
					opacity={GUIDE_LIT_OPACITY}
					{...OVERLAY}
				/>
			)}
			{dragging &&
				ticks.map((tick, index) => (
					<Line
						key={index}
						points={tick}
						color={COLOR}
						lineWidth={2}
						{...OVERLAY}
					/>
				))}
			<EditorHandle
				position={position}
				label={`${label}: ${turn}, ${height}${labelSuffix}`}
				shape={{ kind: 'dot', minRadius: knobMinRadius }}
				icon={MoveIcon}
				occluder={occluder}
				onDrag={dragKnob}
				onDragStart={startDrag}
				onDragEnd={() => setDragStart(null)}
				onHoverChange={setHovered}
			/>
		</group>
	)
}
