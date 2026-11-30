import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import {
	formatHeight,
	formatTurn,
	orbitAnchor,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'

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

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
const OVERLAY = { depthWrite: false, toneMapped: false } as const
const DEGREES = 180 / Math.PI
/** A detent catches within this of the knob on screen, and lets go past twice it. */
const DETENT_CATCH_PX = 8
const DETENT_RELEASE_PX = 16
/** How long the sphere stays once the pointer leaves the knob, circle or arc. */
const HOVER_LINGER_MS = 400
/** The height circle and turn arc at rest, and lit (hover, drag, touch). */
const GUIDE_REST_OPACITY = 0.35
const GUIDE_LIT_OPACITY = 0.6
/** The height circle's plane, by its normal. */
const UP = new Vector3(0, 1, 0)
const NONE: readonly Vector3[] = []
/** Level: what a knob's height catches on unless told otherwise. */
const LEVEL = [0] as const

/** The parts of an orbit, which reveal its sphere. */
type OrbitPart = 'knob' | 'circle' | 'arc'

export interface OrbitKnobHandlesProps {
	/** What the knob orbits: the center of its sphere. */
	center: Vector3
	/** Where the knob is; its distance from `center` is the sphere's radius. */
	position: Vector3
	/** The knob's label: "{label}: 30° left, 20° up{labelSuffix}". */
	label: string
	labelSuffix?: string
	/** The knob's least target, for a knob drawn larger than a dot. */
	knobMinRadius?: number
	/**
	 * The drawing's other dots, which the height circle and turn arc leave
	 * free where a press could mean either (a light's Distance dot, a Spot's
	 * aim point).
	 */
	alsoClear?: readonly Vector3[]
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
 * shares: the filled dot moves it; thin lines show where it can go.
 *
 * - **Knob**: drag to move it around `center` at its distance: turn and
 *   height. It hides behind the model, with a faint pass where it is hidden.
 * - **Height circle**: the level circle through the knob; drag along it to
 *   turn only. Always shown (the one orbit cue at rest).
 * - **Turn arc**: the vertical arc through the knob; drag along it to change
 *   the height only. Shown, and pressable, with the sphere.
 * - **Sphere**: revealed on hover over the knob, circle or arc (and at rest
 *   on touch, which has no hover), a little stronger while dragging, with a
 *   ghost where the drag started and its trail.
 *
 * The height catches on `heightDetents` (within 8 px, let go past 16), and
 * Shift puts turn and height on 15° steps instead.
 */
export function OrbitKnobHandles({
	center,
	position,
	label,
	labelSuffix = '',
	knobMinRadius,
	alsoClear = NONE,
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

	// Which part is under the pointer or being dragged, and where the drag
	// started: what reveals the sphere and leaves the ghost.
	const [hovered, setHovered] = useState<OrbitPart | null>(null)
	const [dragging, setDragging] = useState<OrbitPart | null>(null)
	const [dragStart, setDragStart] = useState<Vector3 | null>(null)
	// Leaving a part keeps the sphere a moment, long enough to cross from
	// the knob to the arc, which only takes presses while it shows.
	const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	useEffect(() => () => clearTimeout(leaving.current), [])
	const hoverOf = useCallback(
		(part: OrbitPart) => (isHovered: boolean) => {
			clearTimeout(leaving.current)
			if (isHovered) return setHovered(part)
			leaving.current = setTimeout(
				() => setHovered((current) => (current === part ? null : current)),
				HOVER_LINGER_MS
			)
		},
		[]
	)
	const coarse = useMemo(isCoarsePointer, [])
	const shown: OrbitSphereShown = dragging
		? 'dragging'
		: hovered || coarse
			? 'revealed'
			: 'off'
	const lit = shown !== 'off'

	// The detent a drag is caught on, held until it pulls clear.
	const heldHeight = useRef<number | null>(null)
	const startDrag = (part: OrbitPart) => () => {
		heldHeight.current = null
		setDragging(part)
		setDragStart(position.clone())
	}
	const endDrag = () => {
		setDragging(null)
		setDragStart(null)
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
	const dragCircle = ({ ray, shiftKey }: EditorHandleDrag) =>
		onAnchor(
			orbitAtRay(ray, center, position, {
				turnOnly: true,
				snap: shiftKey,
				range
			})
		)
	const dragArc = ({ ray, shiftKey }: EditorHandleDrag) =>
		onAnchor(
			withDetent(
				orbitAtRay(ray, center, position, {
					heightOnly: true,
					snap: shiftKey,
					range
				}),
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
	// The knob wins where a line meets it.
	const clearOf = [
		{ position, minRadius: knobMinRadius },
		...alsoClear.map((dot) => ({ position: dot }))
	]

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
					opacity={hovered || dragging ? GUIDE_LIT_OPACITY : GUIDE_REST_OPACITY}
					{...OVERLAY}
				/>
			)}
			{dragging &&
				dragging !== 'circle' &&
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
				label={`Turn: ${turn}`}
				shape={{ kind: 'path', points: ring, clearOf, planeNormal: UP }}
				showDot={false}
				onDrag={dragCircle}
				onDragStart={startDrag('circle')}
				onDragEnd={endDrag}
				onHoverChange={hoverOf('circle')}
			/>
			{/*
			  Pressable only while it shows: unseen, it would be a grab target
			  across the model, taking presses meant to orbit your view.
			*/}
			{lit && (
				<EditorHandle
					position={position}
					label={`Height: ${height}`}
					shape={{ kind: 'path', points: arc, clearOf }}
					showDot={false}
					onDrag={dragArc}
					onDragStart={startDrag('arc')}
					onDragEnd={endDrag}
					onHoverChange={hoverOf('arc')}
				/>
			)}
			<EditorHandle
				position={position}
				label={`${label}: ${turn}, ${height}${labelSuffix}`}
				shape={{ kind: 'dot', minRadius: knobMinRadius }}
				hideBehindModel
				onDrag={dragKnob}
				onDragStart={startDrag('knob')}
				onDragEnd={endDrag}
				onHoverChange={hoverOf('knob')}
			/>
		</group>
	)
}
