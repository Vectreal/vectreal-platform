import { useThree } from '@react-three/fiber'
import { formatDistance } from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, Group, PerspectiveCamera, Vector3 } from 'three'

import AimIcon from '../assets/aim-icon'
import LampIcon from '../assets/lamp-icon'
import { aimAtRay, orbitRingPoints } from './camera-handles-geometry'
import { useEditorOverlay } from './camera-limits-drawing'
import { DistanceGrip } from './distance-grip'
import { EditorHandle, type EditorHandleDrag } from './editor-handle'
import { FADE_LIT, FADE_REST, FadingLine, useLitHandles } from './fading-line'
import { GuideLine } from './guide-line'
import {
	floorPointAtRay,
	floorUnder,
	reachAtRay,
	slidOnFloor,
	spotConeLines
} from './local-light-handles-geometry'
import { worldBounds } from './model-measurement'

import type { ClipExtentRegistry } from './clip-extents'
import type { nearestHit as NearestHit } from './occlusion-raycast'
import type { ResolvedLocalLight, SceneLocalLight } from '@vctrl/core'
import type { Object3D } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/**
 * A drawing's lines (what a thing is, not where it can go): a neutral grey
 * that reads on either theme's stage, as `--muted-foreground` does.
 */
const NEUTRAL = '#8c8c8c'
/** An overlay, not part of the scene, as the camera drawings are. */
const OVERLAY = { depthWrite: false, toneMapped: false } as const
/** The reach the ring sets, in model radii: the panel's Reach slider's range. */
const REACH_SHARE = { min: 0.05, max: 4 } as const
/** How far from the model's center a lamp slides, in model radii. */
const MAX_FLOOR_SHARE = 4
/** The lowest and highest a lamp stands above the ground, in model radii. */
const HEIGHT_SHARE = { min: 0.02, max: 4 } as const
/** The ring where a lamp's drop line lands, in model radii. */
const LANDING_SHARE = 0.06

/** Where a drag moves a local light, in the terms the scene stores. */
export type LocalLightMove = Partial<
	Pick<SceneLocalLight, 'position' | 'target' | 'reach'>
>

/** The model's measure every lamp's handles share. */
interface Stage {
	center: Vector3
	radius: number
	/** The height of the ground the model stands on: its lowest point. */
	ground: number
}

interface SceneLightsDrawingProps {
	lights: ResolvedLocalLight[]
	/** The light whose view the host has open: it shows its aim and reach. */
	openId: string | null
	model: Object3D | null | undefined
	clipExtents: ClipExtentRegistry
	onMove: (lightId: string, move: LocalLightMove) => void
	/** A chip was pressed: the host opens that light. */
	onOpen?: (lightId: string) => void
}

const tuple = (point: Vector3): [number, number, number] => [
	point.x,
	point.y,
	point.z
]

const vector = ([x, y, z]: readonly [number, number, number]) =>
	new Vector3(x, y, z)

/** Where a light stands over its floor: the foot of its drop line. */
const landingOf = (position: Vector3, floor: number) =>
	new Vector3(position.x, floor, position.z)

/** The floor under a lamp at `y`: the ground, or just under a lamp below it. */
const floorOf = (y: number, stage: Stage) =>
	floorUnder(y, stage.ground, HEIGHT_SHARE.min * stage.radius)

/**
 * The lamps placed in the scene (`lighting.localLights`), each a square chip
 * where it stands, set apart from the round knobs of the lights that orbit
 * the model:
 *
 * - **Chip**: drag it to slide the lamp across the floor at its own height,
 *   as a lamp is slid around a room. Inside the model it is just a place:
 *   the chip goes faint and dashed where the model hides it. Pressing a chip
 *   opens its light (`onOpen`).
 * - **Drop line** down to the ground, and a small ring where it lands, so
 *   where a lamp stands reads from any side.
 *
 * The open light (`openId`) also shows:
 *
 * - **Height**: the grip under its chip (`DistanceGrip` along the drop
 *   line); drag it up or down.
 * - **Aims at** (one way): the dot where it points, dragged over the model
 *   or, off it, across the level plane through it, as a camera's Looks at.
 * - **Reach**: a dot on the level ring where its light fades out, on the
 *   side away from the model.
 *
 * Every drag hands `onMove` stored values: a light's points are in the space
 * the viewer draws it in, so nothing is converted. The viewer moves nothing
 * itself: the host stores the light back, and the drawing follows.
 */
export function SceneLightsDrawing({
	lights,
	openId,
	model,
	clipExtents,
	onMove,
	onOpen
}: SceneLightsDrawingProps) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const group = useRef<Group>(null)
	const bounds = useMemo(
		() => (model ? worldBounds(model) : new Box3()),
		[model]
	)
	const stage = useMemo<Stage>(
		() => ({
			center: bounds.getCenter(new Vector3()),
			radius: bounds.getSize(new Vector3()).length() / 2 || 1,
			ground: bounds.isEmpty() ? 0 : bounds.min.y
		}),
		[bounds]
	)
	const open = lights.find((light) => light.id === openId)
	// The open lamp's guides lengthen while any of its handles is active,
	// its chip included.
	const { lit, report, dragged, reportDrag } = useLitHandles()

	const points = useMemo(() => {
		const landingRing = (LANDING_SHARE + 0.01) * stage.radius
		const all = lights.flatMap((light) => {
			const position = vector(light.position)
			const landing = landingOf(position, floorOf(position.y, stage))
			return [
				position,
				landing.clone().add(new Vector3(landingRing, 0, landingRing)),
				landing.clone().sub(new Vector3(landingRing, 0, landingRing))
			]
		})
		if (!open) return all
		const position = vector(open.position)
		const target = vector(open.target)
		return [
			...all,
			...orbitRingPoints(
				position,
				position.clone().add(new Vector3(open.reach, 0, 0))
			),
			...(open.type === 'spot'
				? [
						target,
						...spotConeLines(
							position,
							target,
							open.beam,
							Math.min(open.reach, position.distanceTo(target))
						).flat()
					]
				: [])
		]
	}, [lights, open, stage])
	useEditorOverlay(group, camera, points, clipExtents)

	return (
		<group ref={group}>
			{lights.map((light) => (
				<SceneLightChip
					key={light.id}
					light={light}
					isOpen={light.id === openId}
					stage={stage}
					model={model}
					onMove={(move) => onMove(light.id, move)}
					onOpen={() => onOpen?.(light.id)}
					onActiveChange={light.id === openId ? report('chip') : undefined}
				/>
			))}
			{open && (
				<OpenSceneLight
					light={open}
					stage={stage}
					model={model}
					bounds={bounds}
					lit={lit}
					report={report}
					dragged={dragged}
					reportDrag={reportDrag}
					onMove={(move) => onMove(open.id, move)}
				/>
			)}
		</group>
	)
}

/** One lamp's chip, its drop line and where it lands. */
function SceneLightChip({
	light,
	isOpen,
	stage,
	model,
	onMove,
	onOpen,
	onActiveChange
}: {
	light: ResolvedLocalLight
	isOpen: boolean
	stage: Stage
	model: Object3D | null | undefined
	onMove: (move: LocalLightMove) => void
	onOpen: () => void
	onActiveChange?: (active: boolean) => void
}) {
	// A chip pressed while closed opens under the pointer: told it is active
	// then, as the handle reports only a change.
	const active = useRef(false)
	const reportActive = useRef(onActiveChange)
	reportActive.current = onActiveChange
	useEffect(() => {
		if (isOpen && active.current) reportActive.current?.(true)
	}, [isOpen])
	const [px, py, pz] = light.position
	const position = useMemo(() => new Vector3(px, py, pz), [px, py, pz])
	const landing = useMemo(
		() => landingOf(position, floorOf(position.y, stage)),
		[position, stage]
	)
	const ring = useMemo(
		() =>
			orbitRingPoints(
				landing,
				landing.clone().add(new Vector3(LANDING_SHARE * stage.radius, 0, 0))
			),
		[landing, stage.radius]
	)

	// Where the pointer first crossed the lamp's level, against where the
	// lamp stood: the lamp keeps that offset, so it does not jump to the
	// pointer on the first move.
	const grab = useRef<Vector3 | null>(null)
	// How far out it may go, set as the drag starts: a lamp already farther
	// out may stay as far, not snap in, nor push the limit out as it goes.
	const farthest = useRef(MAX_FLOOR_SHARE * stage.radius)
	const slide = ({ ray }: EditorHandleDrag) => {
		const crossing = floorPointAtRay(ray, position.y)
		if (!crossing) return
		grab.current ??= position.clone().sub(crossing)
		onMove({
			position: tuple(
				slidOnFloor(
					crossing,
					grab.current,
					stage.center,
					farthest.current,
					position.y
				)
			)
		})
	}

	return (
		<>
			{position.y > landing.y && (
				<GuideLine
					points={[position, landing]}
					color={NEUTRAL}
					lineWidth={1}
					dashed
					dashSize={0.04 * stage.radius}
					gapSize={0.03 * stage.radius}
					transparent
					opacity={isOpen ? 0.8 : 0.5}
					{...OVERLAY}
				/>
			)}
			<GuideLine
				points={ring}
				color={NEUTRAL}
				lineWidth={1}
				transparent
				opacity={isOpen ? 0.8 : 0.5}
				{...OVERLAY}
			/>
			<EditorHandle
				position={position}
				label={`${light.name ?? 'Lamp'} · drag across the floor`}
				icon={LampIcon}
				square
				occluder={model}
				onDragStart={() => {
					grab.current = null
					farthest.current = Math.max(
						MAX_FLOOR_SHARE * stage.radius,
						position.clone().sub(stage.center).setY(0).length()
					)
					if (!isOpen) onOpen()
				}}
				onDrag={slide}
				onActiveChange={(next) => {
					active.current = next
					onActiveChange?.(next)
				}}
			/>
		</>
	)
}

/** The open lamp's own handles: its height, its aim and its reach. */
function OpenSceneLight({
	light,
	stage,
	model,
	bounds,
	lit,
	report,
	dragged,
	reportDrag,
	onMove
}: {
	light: ResolvedLocalLight
	stage: Stage
	model: Object3D | null | undefined
	bounds: Box3
	lit: boolean
	report: (key: string) => (active: boolean) => void
	/** The handle being dragged, whose guide is drawn whole. */
	dragged: string | null
	reportDrag: (key: string) => (dragging: boolean) => void
	onMove: (move: LocalLightMove) => void
}) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const [px, py, pz] = light.position
	const [tx, ty, tz] = light.target
	const position = useMemo(() => new Vector3(px, py, pz), [px, py, pz])
	const target = useMemo(() => new Vector3(tx, ty, tz), [tx, ty, tz])
	// Measured from the floor the grip was picked up over, so a lamp under
	// the model's base, whose floor follows it, rises as the pointer does.
	const raising = useRef(false)
	const held = useRef({ floor: 0, farthest: 0 })
	if (!raising.current) {
		const floor = floorOf(position.y, stage)
		// A lamp already higher may stay as high, not snap down.
		held.current = {
			floor,
			farthest: Math.max(HEIGHT_SHARE.max * stage.radius, position.y - floor)
		}
	}
	const { floor } = held.current
	const landing = useMemo(() => landingOf(position, floor), [position, floor])
	const isSpot = light.type === 'spot'
	const { radius } = stage
	const share = (value: number) => `${(value / radius).toFixed(2)}× model`
	const reach = lit ? FADE_LIT : FADE_REST

	const height = position.y - floor
	const heightLimits = {
		closest: HEIGHT_SHARE.min * radius,
		farthest: held.current.farthest
	}
	const raiseTo = (next: number) =>
		onMove({ position: [position.x, floor + next, position.z] })
	const reportHeight = report('height')

	const dragReach = ({ ray }: EditorHandleDrag) =>
		onMove({
			reach: Math.min(
				REACH_SHARE.max * radius,
				Math.max(REACH_SHARE.min * radius, reachAtRay(ray, position))
			)
		})

	// The surface query brings three-mesh-bvh, so it loads on demand, as the
	// camera's look-at point's does: only for a lamp shining one way, which
	// has an aim to drag.
	const findHit = useRef<typeof NearestHit | null>(null)
	useEffect(() => {
		if (!isSpot || findHit.current) return
		import('./occlusion-raycast').then(
			({ nearestHit }) => {
				findHit.current = nearestHit
			},
			() => {}
		)
	}, [isSpot])
	const dragAim = ({ ray }: EditorHandleDrag) => {
		if (!model) return
		const aimed = aimAtRay(ray, {
			model,
			target,
			bounds,
			camera,
			findHit: findHit.current
		})
		if (aimed) onMove({ target: tuple(aimed.point) })
	}

	// The level circle at the light's reach: a cut through the sphere it
	// lights, which reads the same from any side.
	const ring = useMemo(
		() =>
			orbitRingPoints(
				position,
				position.clone().add(new Vector3(light.reach, 0, 0))
			),
		[light.reach, position]
	)
	const cone = useMemo(
		() =>
			isSpot
				? spotConeLines(
						position,
						target,
						light.beam,
						Math.min(light.reach, position.distanceTo(target))
					)
				: [],
		[isSpot, light.beam, light.reach, position, target]
	)

	/*
	  The Reach dot: on the ring, on the side away from the model's center
	  (a light straight above it takes +x), so it stays clear of the model
	  and its label is where you hold it.
	*/
	const reachHandle = useMemo(() => {
		const outward = position.clone().sub(stage.center).setY(0)
		if (outward.lengthSq() === 0) outward.set(1, 0, 0)
		return position.clone().addScaledVector(outward.normalize(), light.reach)
	}, [light.reach, position, stage.center])

	return (
		<>
			<GuideLine
				points={ring}
				color={COLOR}
				lineWidth={1}
				transparent
				opacity={0.35}
				{...OVERLAY}
			/>
			{/* The cone's edges from the light, without its far rim. */}
			{cone.slice(1).map((edge, index) => (
				<FadingLine
					key={`cone-${index}`}
					path={edge}
					reach={reach}
					color={COLOR}
					opacity={0.6}
				/>
			))}
			{/* Whole while Aims at moves its end. */}
			{isSpot && (
				<FadingLine
					path={[position, target]}
					reach={reach}
					color={NEUTRAL}
					whole={dragged === 'aim'}
				/>
			)}
			<EditorHandle
				position={reachHandle}
				label={`Reach: ${share(light.reach)}`}
				secondary
				onDrag={dragReach}
				onActiveChange={report('reach')}
				onDraggingChange={reportDrag('reach')}
			/>
			<DistanceGrip
				knob={position}
				center={landing}
				distance={height}
				limits={heightLimits}
				value={formatDistance(height / radius)}
				label={`Height: ${formatDistance(height / radius)} · drag up or down`}
				onDistance={raiseTo}
				onActiveChange={(active) => {
					raising.current = active
					reportHeight(active)
				}}
				onDraggingChange={reportDrag('height')}
			/>
			{isSpot && (
				<EditorHandle
					position={target}
					label="Aims at"
					icon={AimIcon}
					secondary
					onDrag={dragAim}
					onActiveChange={report('aim')}
					onDraggingChange={reportDrag('aim')}
				/>
			)}
		</>
	)
}
