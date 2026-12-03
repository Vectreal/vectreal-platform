import { useFrame, useThree } from '@react-three/fiber'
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
	type ElevationRange
} from './camera-handles-geometry'
import {
	EditorHandle,
	worldPerPixel,
	type EditorHandleDrag
} from './editor-handle'
import { FADE_LIT, FADE_REST, FadingLine } from './fading-line'
import { GuideLine } from './guide-line'
import {
	caughtDetent,
	orbitArcPaths,
	orbitGuidePaths,
	pointOnSphere
} from './orbit-sphere-geometry'

import type { Object3D, Vector3 } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
const OVERLAY = { depthWrite: false, toneMapped: false } as const
const DEGREES = 180 / Math.PI
/** A detent catches within this of the knob on screen, and lets go past twice it. */
const DETENT_CATCH_PX = 8
const DETENT_RELEASE_PX = 16
/**
 * How long each orbit arc is on screen, in px, before its fade: drawn to a
 * quarter of it at rest (about 70 px each way), more while lit.
 */
const ARC_PX = 280
/** The arc's length is measured again once the view's scale moves this much. */
const ARC_RESCALE = 0.1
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
	/** Whether another of the item's handles is active, which lights the arcs too. */
	lit?: boolean
	/** Told when the knob becomes active (hovered or dragged) and stops. */
	onActiveChange?: (active: boolean) => void
	/** Told when a drag of the knob starts and ends. */
	onDraggingChange?: (dragging: boolean) => void
}

/**
 * A knob on the orbit sphere, in the language every knob in the scene
 * shares: the disc moves it; thin orange lines show where it can go, and
 * never take a press.
 *
 * - **Knob**: drag to move it around `center` at its distance: turn and
 *   height. Behind the model, its disc shows faintly through it.
 * - **Orbit arcs**: short arcs from the knob along its turn and its height,
 *   fading out (`FadingLine`): a quarter of `ARC_PX` on screen at rest, more
 *   while the knob or another of the item's handles is active (`lit`).
 * - **Drag**: the whole orbit it changes, unfaded, in place of the arcs:
 *   the level circle it turns on and the arc it climbs (`orbitGuidePaths`),
 *   with ticks where the height catches. The handle leaves its ghost where
 *   the drag started.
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
	occluder,
	range = FULL_SPHERE,
	heightDetents = LEVEL,
	onAnchor,
	lit: otherLit = false,
	onActiveChange,
	onDraggingChange
}: OrbitKnobHandlesProps) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const anchor = useMemo(
		() => orbitAnchor(position, center),
		[center, position]
	)
	// The view's scale at the knob, kept while it holds within
	// `ARC_RESCALE`, so the arcs keep their size on screen without being
	// rebuilt on every frame of an orbit.
	const [scale, setScale] = useState(() =>
		worldPerPixel(camera, position, viewportHeight)
	)
	useFrame((state) => {
		const now = worldPerPixel(state.camera, position, viewportHeight)
		if (Math.abs(now - scale) > scale * ARC_RESCALE) setScale(now)
	})
	const arcs = useMemo(
		() =>
			anchor.distance > 0
				? orbitArcPaths(
						center,
						anchor.distance,
						anchor.azimuth,
						anchor.elevation,
						Math.min(180, ((ARC_PX * scale) / anchor.distance) * DEGREES),
						range
					)
				: [],
		[anchor, center, range, scale]
	)

	// Whether the knob is active, which lengthens the arcs, and dragged,
	// which draws its whole orbit instead.
	const [active, setActive] = useState(false)
	const [dragging, setDragging] = useState(false)
	const lit = active || otherLit
	const whole = useMemo(
		() =>
			dragging && anchor.distance > 0
				? orbitGuidePaths(
						center,
						anchor.distance,
						anchor.azimuth,
						anchor.elevation,
						range
					)
				: null,
		[anchor, center, dragging, range]
	)

	// The detent a drag is caught on, held until it pulls clear.
	const heldHeight = useRef<number | null>(null)
	const startDrag = () => {
		heldHeight.current = null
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
			{whole
				? [whole.turn, whole.height].map((path, index) => (
						<FadingLine key={index} path={path} reach={1} color={COLOR} whole />
					))
				: arcs.map((path, index) => (
						<FadingLine
							key={index}
							path={path}
							reach={lit ? FADE_LIT : FADE_REST}
							color={COLOR}
						/>
					))}
			{dragging &&
				ticks.map((tick, index) => (
					<GuideLine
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
				icon={MoveIcon}
				occluder={occluder}
				onDrag={dragKnob}
				onDragStart={startDrag}
				onDraggingChange={(next) => {
					setDragging(next)
					onDraggingChange?.(next)
				}}
				onActiveChange={(next) => {
					setActive(next)
					onActiveChange?.(next)
				}}
			/>
		</group>
	)
}
