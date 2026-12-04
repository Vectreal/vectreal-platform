import { useFrame, useThree } from '@react-three/fiber'
import {
	formatHeight,
	formatTurn,
	orbitAnchor,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef, useState } from 'react'

import OrbitHeightIcon from '../assets/orbit-height-icon'
import OrbitTurnIcon from '../assets/orbit-turn-icon'
import {
	FULL_SPHERE,
	axisHandlePlacement,
	heightAtRay,
	sphereAnchor,
	steppedOrbit,
	turnAtRay,
	type AxisHandlePlacement,
	type ElevationRange
} from './camera-handles-geometry'
import { distanceGripOffsetPx } from './distance-grip'
import {
	EditorHandle,
	handleTargetRadiusPx,
	isCoarsePointer,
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

import type { Camera, Object3D, Ray, Vector3 } from 'three'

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
/**
 * How far along its line the Turn and Height handles sit from the knob on
 * screen, in px: clear of the knob, farther for a finger.
 */
const AXIS_HANDLE_PX = 40
const COARSE_AXIS_HANDLE_PX = 52

/** Which handle moves: one axis, or both at once (the free move). */
type Axis = 'turn' | 'height' | 'free'
/** A turn (radians) and height (degrees) a drag reads or leaves. */
type Reading = { azimuth: number; elevation: number }

/**
 * Where the Turn and Height handles sit (`axisHandlePlacement`) and the
 * view's scale at the knob, each kept while it holds within `ARC_RESCALE`.
 * Held while a drag is on, so a handle never jumps from under the pointer.
 */
interface Placement extends AxisHandlePlacement {
	scale: number
}

/** Whether `now` has moved off `was` by more than `ARC_RESCALE` of it. */
const rescaled = (now: number, was: number) =>
	Math.abs(now - was) > Math.abs(was) * ARC_RESCALE

export interface OrbitKnobHandlesProps {
	/** What the knob orbits: the center of its sphere. */
	center: Vector3
	/** Where the knob is; its distance from `center` is the sphere's radius. */
	position: Vector3
	/** The model, which the Turn and Height discs show faintly through. */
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
	/**
	 * Whether any of the item's handles is active, which lights both axes'
	 * arcs while none of the knob's own is (the item counts the knob too).
	 */
	lit?: boolean
	/** Told when any of its handles becomes active (hovered or dragged) and stops. */
	onActiveChange?: (active: boolean) => void
	/** Told when a drag of any of its handles starts and ends. */
	onDraggingChange?: (dragging: boolean) => void
}

/**
 * A knob on the orbit sphere, in the language every knob in the scene
 * shares: discs move it; thin orange lines show where it can go, and never
 * take a press. Each handle moves one thing and sits on the line it moves
 * along:
 *
 * - **Turn**: a disc on the level circle beside the knob, screen right
 *   unless that crowds the Distance grip (`axisHandlePlacement`). Drag it
 *   around `center` at the knob's height (`turnAtRay`).
 * - **Height**: a disc on the arc over the knob, under it where that
 *   crowds the grip or the pole. Drag it up or down at the knob's turn
 *   (`heightAtRay`), within `range`.
 * - **Free move**: the knob itself, with no disc (`bare`): pressed on the
 *   camera's own body, it moves turn and height at once on the sphere
 *   (`sphereAnchor`).
 * - **Orbit arcs**: short arcs from the knob along its turn and its height,
 *   fading out (`FadingLine`): a quarter of `ARC_PX` on screen at rest; a
 *   handle under the pointer lights only its own axis's arcs (the free move
 *   both), and another of the item's handles (`lit`) lights both.
 * - **Drag**: the whole line the drag changes, unfaded, in place of the
 *   arcs (`orbitGuidePaths`), with ticks where the height catches when the
 *   height moves.
 *
 * Every drag is relative: the value moves by as much as the pointer does
 * from where it was pressed, so pressing a handle never moves the knob. The
 * height catches on `heightDetents` (within 8 px, let go past 16), and
 * Shift puts the moving values on 15° steps instead, as the sidebar's Turn
 * and Height sliders step.
 */
export function OrbitKnobHandles({
	center,
	position,
	occluder,
	range = FULL_SPHERE,
	heightDetents = LEVEL,
	onAnchor,
	lit: otherLit = false,
	onActiveChange,
	onDraggingChange
}: OrbitKnobHandlesProps) {
	const camera = useThree((state) => state.camera)
	const size = useThree((state) => state.size)
	const viewportHeight = size.height
	const anchor = useMemo(
		() => orbitAnchor(position, center),
		[center, position]
	)

	// Which handle is active (hovered or dragged), and which is dragged.
	const [active, setActive] = useState<Axis | null>(null)
	const [dragged, setDragged] = useState<Axis | null>(null)
	const report = (set: typeof setActive) => (axis: Axis) => (on: boolean) =>
		set((current) => (on ? axis : current === axis ? null : current))

	// The Turn and Height discs sit a set distance along their lines on
	// screen, clear of the Distance grip.
	const handlePx = useMemo(
		() => (isCoarsePointer() ? COARSE_AXIS_HANDLE_PX : AXIS_HANDLE_PX),
		[]
	)
	const measure = (view: Camera, viewport: typeof size): Placement => ({
		scale: worldPerPixel(view, position, viewport.height),
		...axisHandlePlacement(center, anchor, view, viewport, {
			handlePx,
			gripPx: distanceGripOffsetPx(),
			clearPx: handleTargetRadiusPx() + handleTargetRadiusPx(true)
		})
	})
	const [placement, setPlacement] = useState(() => measure(camera, size))
	useFrame((state) => {
		if (dragged || anchor.distance <= 0) return
		const next = measure(state.camera, state.size)
		if (
			next.turnSide !== placement.turnSide ||
			next.heightSide !== placement.heightSide ||
			rescaled(next.scale, placement.scale) ||
			rescaled(next.turnSpread, placement.turnSpread) ||
			rescaled(next.heightSpread, placement.heightSpread)
		) {
			setPlacement(next)
		}
	})

	const arcs = useMemo(
		() =>
			anchor.distance > 0
				? orbitArcPaths(
						center,
						anchor.distance,
						anchor.azimuth,
						anchor.elevation,
						Math.min(
							180,
							((ARC_PX * placement.scale) / anchor.distance) * DEGREES
						),
						range
					)
				: { turn: [], height: [] },
		[anchor, center, placement.scale, range]
	)
	const whole = useMemo(
		() =>
			dragged && anchor.distance > 0
				? orbitGuidePaths(
						center,
						anchor.distance,
						anchor.azimuth,
						anchor.elevation,
						range
					)
				: null,
		[anchor, center, dragged, range]
	)

	const turnAt = useMemo(
		() =>
			pointOnSphere(
				center,
				anchor.distance,
				anchor.azimuth + placement.turnSide * placement.turnSpread,
				anchor.elevation
			),
		[anchor, center, placement]
	)
	const heightAt = useMemo(
		() =>
			pointOnSphere(
				center,
				anchor.distance,
				anchor.azimuth,
				anchor.elevation + placement.heightSide * placement.heightSpread
			),
		[anchor, center, placement]
	)

	// The value less what the pointer read on the press, and whether the
	// drag reads the sphere: the drag moves the value by the pointer's
	// change, read one way throughout.
	const grab = useRef({ azimuth: 0, elevation: 0, onSphere: true })
	// The detent a drag is caught on, held until it pulls clear.
	const heldHeight = useRef<number | null>(null)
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
	const sphere = (ray: Ray) => sphereAnchor(ray, center, position)
	/**
	 * A handle's drag. `read` is its plane's reading, null where the plane is
	 * seen edge-on, which reads the sphere for the whole drag instead (as the
	 * free move always does); `take` keeps what the handle moves, stepped and
	 * kept in range as every handle is (`steppedOrbit`).
	 */
	const dragOf = (
		read: (ray: Ray) => Reading | null,
		take: (next: Reading, snap: boolean) => OrbitAnchor
	) => ({
		onDragStart: ({ ray }: EditorHandleDrag) => {
			const plane = read(ray)
			const at = plane ?? sphere(ray)
			grab.current = {
				azimuth: anchor.azimuth - at.azimuth,
				elevation: anchor.elevation - at.elevation,
				onSphere: !plane
			}
			heldHeight.current = null
		},
		onDrag: ({ ray, shiftKey }: EditorHandleDrag) => {
			const { azimuth, elevation, onSphere } = grab.current
			// A plane seen edge-on mid-drag holds the handle where it was.
			const at = onSphere ? sphere(ray) : read(ray)
			if (!at) return
			onAnchor(
				take(
					steppedOrbit(
						at.azimuth + azimuth,
						at.elevation + elevation,
						shiftKey,
						range
					),
					shiftKey
				)
			)
		}
	})
	const freeDrag = dragOf(
		() => null,
		(next, snap) => withDetent({ ...anchor, ...next }, snap)
	)
	const turnDrag = dragOf(
		(ray) => {
			const azimuth = turnAtRay(ray, center, position)
			return azimuth === null ? null : { azimuth, elevation: anchor.elevation }
		},
		({ azimuth }) => ({ ...anchor, azimuth })
	)
	const heightDrag = dragOf(
		(ray) => {
			const elevation = heightAtRay(ray, center, position)
			return elevation === null ? null : { azimuth: anchor.azimuth, elevation }
		},
		({ elevation }, snap) => withDetent({ ...anchor, elevation }, snap)
	)

	// The item hears whether any of the handles is active or dragged.
	const isActive = active !== null
	const isDragged = dragged !== null
	const onActive = useRef(onActiveChange)
	onActive.current = onActiveChange
	useEffect(() => {
		onActive.current?.(isActive)
	}, [isActive])
	const onDragging = useRef(onDraggingChange)
	onDragging.current = onDraggingChange
	useEffect(() => {
		onDragging.current?.(isDragged)
	}, [isDragged])

	// A short mark across the turn arc at each detent, while the height moves.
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
	const moves = (axis: 'turn' | 'height', of: Axis | null) =>
		of === axis || of === 'free'
	const lines = (axis: 'turn' | 'height') =>
		whole
			? moves(axis, dragged) && (
					<FadingLine path={whole[axis]} reach={1} color={COLOR} whole />
				)
			: arcs[axis].map((path, index) => (
					<FadingLine
						key={index}
						path={path}
						reach={
							(active ? moves(axis, active) : otherLit) ? FADE_LIT : FADE_REST
						}
						color={COLOR}
					/>
				))

	return (
		<group>
			{lines('turn')}
			{lines('height')}
			{moves('height', dragged) &&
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
				label={`Move freely: ${turn}, ${height}`}
				bare
				{...freeDrag}
				onActiveChange={report(setActive)('free')}
				onDraggingChange={report(setDragged)('free')}
			/>
			<EditorHandle
				position={turnAt}
				label={`Turn: ${turn}`}
				icon={OrbitTurnIcon}
				occluder={occluder}
				{...turnDrag}
				onActiveChange={report(setActive)('turn')}
				onDraggingChange={report(setDragged)('turn')}
			/>
			<EditorHandle
				position={heightAt}
				label={`Height: ${height}`}
				icon={OrbitHeightIcon}
				occluder={occluder}
				{...heightDrag}
				onActiveChange={report(setActive)('height')}
				onDraggingChange={report(setDragged)('height')}
			/>
		</group>
	)
}
