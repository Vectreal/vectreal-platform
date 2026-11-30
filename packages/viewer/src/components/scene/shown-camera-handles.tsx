import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import {
	formatDistance,
	formatHeight,
	formatTurn,
	orbitAnchor,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box3, Vector3, type Camera, type Object3D, type Ray } from 'three'

import {
	aimAtRay,
	BODY_HANDLE_SHARE,
	DISTANCE_HANDLE_SHARE,
	distanceAtRay,
	FULL_SPHERE,
	orbitAtRay
} from './camera-handles-geometry'
import {
	EditorHandle,
	handleTargetRadiusPx,
	hitHandle,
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

import type { nearestHit as NearestHit } from './occlusion-raycast'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
const DEGREES = 180 / Math.PI

/**
 * The point among `points` the pointer's `ray` passes nearest, within a
 * handle's reach (`radiusPx` on screen), and no farther along it than
 * `farthest`: where the look-at point snaps to, exactly, so a hotspot camera
 * dragged onto its hotspot follows it again. `farthest` keeps out a point
 * the model hides: one behind the surface the pointer is on.
 */
export function snapToPoint(
	ray: Ray,
	points: readonly Vector3[],
	camera: Camera,
	viewportHeight: number,
	radiusPx: number,
	farthest = Infinity
): Vector3 | undefined {
	let nearest: Vector3 | undefined
	let nearestOff = Infinity
	for (const point of points) {
		if (ray.origin.distanceTo(point) > farthest) continue
		if (!hitHandle(ray, camera, viewportHeight, point, DOT, radiusPx)) continue
		const off = ray.distanceSqToPoint(point)
		if (off < nearestOff) {
			nearestOff = off
			nearest = point
		}
	}
	return nearest
}

const DOT = { kind: 'dot' } as const
/**
 * How far behind the surface the pointer is on a hotspot may sit and still
 * count as seen, as a share of the model's size: it sits on the surface, but
 * not always exactly where the pointer's ray meets it.
 */
const SURFACE_TOLERANCE = 0.05
/** A detent catches within this of the knob on screen, and lets go past twice it. */
const DETENT_CATCH_PX = 8
const DETENT_RELEASE_PX = 16
/** The heights a camera's knob catches on: level. */
const HEIGHT_DETENTS = [0]
/** How long the sphere stays once the pointer leaves the knob, circle or arc. */
const HOVER_LINGER_MS = 400
/** The height circle and turn arc at rest, and lit (hover, drag, touch). */
const GUIDE_REST_OPACITY = 0.35
const GUIDE_LIT_OPACITY = 0.6

/** A point the look-at point snaps to, and what the label calls it. */
export interface SnapPoint {
	position: Vector3
	name: string
}

/** The parts of the camera's orbit, which reveal its sphere. */
type OrbitPart = 'knob' | 'circle' | 'arc'

interface ShownCameraHandlesProps {
	/** What the camera is called, which its knob's label reads. */
	name: string
	/** Where the camera stands on this viewport, after the fit. */
	position: Vector3
	/** The point it looks at, the center of its sphere. */
	target: Vector3
	/** This viewport's fit: the drawn distance over the stored one. */
	scale: number
	/** The model's bounds on stage. */
	bounds: Box3
	/** Whether the camera stays outside the model's guard box. */
	guard: boolean
	/** The height circle's points (`orbitRingPoints`). */
	ring: Vector3[]
	/** Where a drag puts the camera, in its stored distance. */
	onOrbit: (anchor: OrbitAnchor) => void
	/** The model, which the look-at point slides over. */
	model: Object3D
	/**
	 * Where a drag of the look-at point puts it, in world space. Without it,
	 * no look-at handle.
	 */
	onAim?: (target: [number, number, number]) => void
	/**
	 * Points the look-at point snaps to when dragged within a handle's reach
	 * of one: the hotspots, so a camera dragged onto its own hotspot follows
	 * it again, as choosing it in the host's list does.
	 */
	snapPoints?: readonly SnapPoint[]
}

/**
 * The shown camera in the orbit language every knob in the scene shares:
 * the filled dot moves it; thin lines show where it can go.
 *
 * - **Knob**: a dot at the camera's eye, its frustum hanging off it (both
 *   grabbable). Drag to move the camera around the point it looks at, at
 *   its distance: turn and height. The label is the camera's name.
 * - **Height circle**: the level circle through the knob; drag along it to
 *   turn only. Always shown while the camera is (the one orbit cue at rest).
 * - **Turn arc**: the vertical arc through the knob; drag along it to change
 *   the height only. Shown with the sphere.
 * - **Sphere**: what the knob travels on, revealed on hover over the knob,
 *   circle or arc (and at rest on touch, which has no hover), a little
 *   stronger while dragging, with a ghost where the drag started and its
 *   trail (`OrbitSphereGuide`, `OrbitDragGhost`).
 * - **Distance**: the dot in front of the body; drag closer or farther,
 *   kept outside the model's guard box unless the camera was saved inside.
 * - **Looks at**: the dot at the point it looks at; drag it over the model's
 *   surface, or off the model across the level plane through it, catching
 *   on hotspots, which its label then names.
 *
 * The height catches on level (within 8 px, let go past 16), and Shift puts
 * turn and height on 15° steps instead. Every drag hands `onOrbit` an
 * anchor in the camera's stored distance, as the Publisher's Position
 * controls write it, so the host applies both the same way.
 */
export function ShownCameraHandles({
	name,
	position,
	target,
	scale,
	bounds,
	guard,
	ring,
	onOrbit,
	model,
	onAim,
	snapPoints = []
}: ShownCameraHandlesProps) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const anchor = useMemo(
		() => orbitAnchor(position, target),
		[position, target]
	)
	const direction = useMemo(
		() => position.clone().sub(target).normalize(),
		[position, target]
	)
	const distanceHandle = useMemo(
		() =>
			target
				.clone()
				.addScaledVector(direction, anchor.distance * DISTANCE_HANDLE_SHARE),
		[anchor.distance, direction, target]
	)
	const arc = useMemo(
		() => turnArcPoints(target, anchor.distance, anchor.azimuth, FULL_SPHERE),
		[anchor.azimuth, anchor.distance, target]
	)
	const bodyRadius = anchor.distance * BODY_HANDLE_SHARE
	const modelSize = bounds.getSize(new Vector3()).length() || 1
	const fit = scale > 0 ? scale : 1

	// Which orbit part is under the pointer or being dragged, and where the
	// drag started: what reveals the sphere and leaves the ghost.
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

	// The level detent a drag is caught on, held until it pulls clear.
	const heldHeight = useRef<number | null>(null)
	const [caughtHotspot, setCaughtHotspot] = useState<string | null>(null)
	const startDrag = (part: OrbitPart) => () => {
		heldHeight.current = null
		setDragging(part)
		setDragStart(position.clone())
	}
	const endDrag = () => {
		setDragging(null)
		setDragStart(null)
	}

	const stored = (next: OrbitAnchor): OrbitAnchor => ({
		...next,
		distance: next.distance / fit
	})
	/** The height after the level detent: caught within 8 px, held to 16. */
	const withDetent = (next: OrbitAnchor, snap: boolean): OrbitAnchor => {
		if (snap) return next
		const degreesPerPx =
			(worldPerPixel(camera, position, viewportHeight) / anchor.distance) *
			DEGREES
		heldHeight.current = caughtDetent(
			next.elevation,
			HEIGHT_DETENTS,
			DETENT_CATCH_PX * degreesPerPx,
			DETENT_RELEASE_PX * degreesPerPx,
			heldHeight.current
		)
		return heldHeight.current === null
			? next
			: { ...next, elevation: heldHeight.current }
	}

	const turn = formatTurn(anchor.azimuth * DEGREES)
	const height = formatHeight(anchor.elevation)
	const distance = formatDistance(anchor.distance / fit / modelSize)

	const dragKnob = ({ ray, shiftKey }: EditorHandleDrag) =>
		onOrbit(
			stored(
				withDetent(
					orbitAtRay(ray, target, position, { snap: shiftKey }),
					shiftKey
				)
			)
		)
	const dragCircle = ({ ray, shiftKey }: EditorHandleDrag) =>
		onOrbit(
			stored(
				orbitAtRay(ray, target, position, { turnOnly: true, snap: shiftKey })
			)
		)
	const dragArc = ({ ray, shiftKey }: EditorHandleDrag) =>
		onOrbit(
			stored(
				withDetent(
					orbitAtRay(ray, target, position, {
						heightOnly: true,
						snap: shiftKey
					}),
					shiftKey
				)
			)
		)
	const dragDistance = ({ ray }: EditorHandleDrag) =>
		onOrbit(
			stored({
				...anchor,
				distance: distanceAtRay(ray, target, position, { bounds, guard, fit })
			})
		)

	// The surface query brings three-mesh-bvh, so it loads on demand, as the
	// hotspots' occlusion pass does: only once there is a point to drag.
	const findHit = useRef<typeof NearestHit | null>(null)
	const canAim = onAim !== undefined
	useEffect(() => {
		if (!canAim || findHit.current) return
		import('./occlusion-raycast').then(
			({ nearestHit }) => {
				findHit.current = nearestHit
			},
			() => {}
		)
	}, [canAim])

	const dragAim = ({ ray }: EditorHandleDrag) => {
		if (!onAim) return
		const radiusPx = handleTargetRadiusPx()
		const aimed = aimAtRay(ray, {
			model,
			target,
			bounds,
			camera,
			findHit: findHit.current
		})
		// A hotspot the model hides from here is not one to snap to.
		const farthest = aimed?.onSurface
			? ray.origin.distanceTo(aimed.point) + modelSize * SURFACE_TOLERANCE
			: Infinity
		const snapped = snapToPoint(
			ray,
			snapPoints.map((snap) => snap.position),
			camera,
			viewportHeight,
			radiusPx,
			farthest
		)
		setCaughtHotspot(
			snapPoints.find((snap) => snap.position === snapped)?.name ?? null
		)
		const point = snapped ?? aimed?.point
		if (point) onAim([point.x, point.y, point.z])
	}

	// A short mark across the turn arc at level, the detent, while dragging.
	const levelTick = useMemo(
		() => [
			pointOnSphere(target, anchor.distance * 0.96, anchor.azimuth, 0),
			pointOnSphere(target, anchor.distance * 1.04, anchor.azimuth, 0)
		],
		[anchor.azimuth, anchor.distance, target]
	)

	return (
		<group>
			<OrbitSphereGuide
				center={target}
				radius={anchor.distance}
				shown={shown}
			/>
			{/* Mounted throughout, so it can fade once a drag lets go. */}
			<OrbitDragGhost center={target} from={dragStart} to={position} />
			<Line
				points={ring}
				color={COLOR}
				lineWidth={1}
				transparent
				opacity={lit ? GUIDE_LIT_OPACITY : GUIDE_REST_OPACITY}
				depthWrite={false}
				toneMapped={false}
			/>
			{lit && (
				<Line
					points={arc}
					color={COLOR}
					lineWidth={1}
					transparent
					opacity={hovered || dragging ? GUIDE_LIT_OPACITY : GUIDE_REST_OPACITY}
					depthWrite={false}
					toneMapped={false}
				/>
			)}
			{dragging && dragging !== 'circle' && (
				<Line
					points={levelTick}
					color={COLOR}
					lineWidth={2}
					depthWrite={false}
					toneMapped={false}
				/>
			)}
			<EditorHandle
				position={position}
				label={`Turn: ${turn}`}
				shape={{
					kind: 'path',
					points: ring,
					// The knob wins where the two meet.
					clearOf: { position, minRadius: bodyRadius }
				}}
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
					shape={{
						kind: 'path',
						points: arc,
						clearOf: { position, minRadius: bodyRadius }
					}}
					showDot={false}
					onDrag={dragArc}
					onDragStart={startDrag('arc')}
					onDragEnd={endDrag}
					onHoverChange={hoverOf('arc')}
				/>
			)}
			<EditorHandle
				position={position}
				label={`${name}: ${turn}, ${height}`}
				shape={{ kind: 'dot', minRadius: bodyRadius }}
				hideBehindModel
				onDrag={dragKnob}
				onDragStart={startDrag('knob')}
				onDragEnd={endDrag}
				onHoverChange={hoverOf('knob')}
			/>
			<EditorHandle
				position={distanceHandle}
				label={`Distance: ${distance}`}
				onDrag={dragDistance}
			/>
			{onAim && (
				<EditorHandle
					position={target}
					label={caughtHotspot ? `Looks at · ${caughtHotspot}` : 'Looks at'}
					onDrag={dragAim}
					onDragEnd={() => setCaughtHotspot(null)}
				/>
			)}
		</group>
	)
}
