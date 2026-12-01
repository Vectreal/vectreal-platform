import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { formatDistance, type OrbitAnchor } from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, Group, PerspectiveCamera, Vector3 } from 'three'

import AimIcon from '../assets/aim-icon'
import DistanceIcon from '../assets/distance-icon'
import {
	aimAtRay,
	DISTANCE_HANDLE_SHARE,
	distanceAlongLine,
	orbitRingPoints
} from './camera-handles-geometry'
import { useEditorOverlay } from './camera-limits-drawing'
import { EditorHandle, type EditorHandleDrag } from './editor-handle'
import {
	MIN_LIGHT_SHARE,
	reachAtRay,
	spotConeLines
} from './local-light-handles-geometry'
import { worldBounds } from './model-measurement'
import { OrbitKnobHandles } from './orbit-knob-handles'
import { pointOnSphere } from './orbit-sphere-geometry'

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
/** The farthest the Distance dot takes a light from the center, in model radii. */
const MAX_DISTANCE_SHARE = 4

/** Where a drag moves a local light, in the terms the scene stores. */
export type LocalLightMove = Partial<
	Pick<SceneLocalLight, 'position' | 'target' | 'reach'>
>

interface LocalLightDrawingProps {
	light: ResolvedLocalLight
	model: Object3D | null | undefined
	clipExtents: ClipExtentRegistry
	onMove: (move: LocalLightMove) => void
}

const tuple = (point: Vector3): [number, number, number] => [
	point.x,
	point.y,
	point.z
]

/**
 * A local light's handles, in the orbit language every knob in the scene
 * shares (`OrbitKnobHandles`), around the model's bounds center:
 *
 * - **Knob**, height circle, turn arc and sphere: turn and height around
 *   the center, at the light's distance from it.
 * - **Distance**: the dot on the line from the center to the knob; drag it
 *   in to bring the light closer, through the model's shell to inside it.
 * - **Aims at** (Spot): the dot where it points, dragged over the model or,
 *   off it, across the level plane through it, as a camera's Looks at.
 * - **Reach**: a dot on the level ring where the light fades out, on the
 *   side away from the model; drag it out or in to change how far the
 *   light reaches. The ring itself only shows where.
 *
 * Every drag hands `onMove` stored values: a light's points are in the space
 * the viewer draws it in, so nothing is converted. The viewer moves nothing
 * itself: the host stores the light back, and the drawing follows.
 */
export function LocalLightDrawing({
	light,
	model,
	clipExtents,
	onMove
}: LocalLightDrawingProps) {
	const camera = useThree((state) => state.camera) as PerspectiveCamera
	const group = useRef<Group>(null)
	const [px, py, pz] = light.position
	const [tx, ty, tz] = light.target
	const position = useMemo(() => new Vector3(px, py, pz), [px, py, pz])
	const target = useMemo(() => new Vector3(tx, ty, tz), [tx, ty, tz])
	const bounds = useMemo(
		() => (model ? worldBounds(model) : new Box3()),
		[model]
	)
	const center = useMemo(() => bounds.getCenter(new Vector3()), [bounds])
	const radius = useMemo(
		() => bounds.getSize(new Vector3()).length() / 2 || 1,
		[bounds]
	)
	const isSpot = light.type === 'spot'

	const share = (value: number) => `${(value / radius).toFixed(2)}× model`
	const distance = position.distanceTo(center)
	const direction = useMemo(() => {
		const away = position.clone().sub(center)
		// A light at the center itself has no way out; up is as good as any.
		return away.lengthSq() > 0 ? away.normalize() : new Vector3(0, 1, 0)
	}, [center, position])
	const distanceHandle = useMemo(
		() =>
			center
				.clone()
				.addScaledVector(direction, distance * DISTANCE_HANDLE_SHARE),
		[center, direction, distance]
	)

	const placeAt = (anchor: OrbitAnchor) =>
		onMove({
			position: tuple(
				pointOnSphere(center, anchor.distance, anchor.azimuth, anchor.elevation)
			)
		})
	const dragDistance = ({ ray }: EditorHandleDrag) => {
		const reached =
			distanceAlongLine(ray, center, direction) / DISTANCE_HANDLE_SHARE
		const next = Math.min(
			MAX_DISTANCE_SHARE * radius,
			Math.max(MIN_LIGHT_SHARE * radius, reached)
		)
		onMove({
			position: tuple(center.clone().addScaledVector(direction, next))
		})
	}
	const dragReach = ({ ray }: EditorHandleDrag) =>
		onMove({
			reach: Math.min(
				REACH_SHARE.max * radius,
				Math.max(REACH_SHARE.min * radius, reachAtRay(ray, position))
			)
		})

	// The surface query brings three-mesh-bvh, so it loads on demand, as the
	// camera's look-at point's does: only for a Spot, which has one to drag.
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

	const points = useMemo(
		() => [
			// The corners of the cube round the orbit sphere and its detent
			// ticks, so no side of it is ever clipped.
			...[-1, 1].flatMap((x) =>
				[-1, 1].flatMap((y) =>
					[-1, 1].map((z) =>
						center
							.clone()
							.add(new Vector3(x, y, z).multiplyScalar(distance * 1.04))
					)
				)
			),
			position,
			...ring,
			...cone.flat(),
			...(isSpot ? [target] : [])
		],
		[center, cone, distance, isSpot, position, ring, target]
	)
	useEditorOverlay(group, camera, points, clipExtents)

	/*
	  The Reach dot: on the ring, on the side away from the model's center
	  (a light straight above it takes +x), so it stays clear of the model
	  and its label is where you hold it.
	*/
	const reachHandle = useMemo(() => {
		const outward = position.clone().sub(center).setY(0)
		if (outward.lengthSq() === 0) outward.set(1, 0, 0)
		return position.clone().addScaledVector(outward.normalize(), light.reach)
	}, [center, light.reach, position])

	return (
		<group ref={group}>
			<OrbitKnobHandles
				center={center}
				position={position}
				label={light.name ?? (isSpot ? 'Spot' : 'Glow')}
				labelSuffix={`, ${formatDistance(distance / radius)}`}
				occluder={model}
				onAnchor={placeAt}
			/>
			<Line
				points={[center, position]}
				color={NEUTRAL}
				lineWidth={1}
				dashed
				dashSize={radius * 0.03}
				gapSize={radius * 0.02}
				transparent
				opacity={0.6}
				{...OVERLAY}
			/>
			<Line
				points={ring}
				color={COLOR}
				lineWidth={1}
				transparent
				opacity={0.35}
				{...OVERLAY}
			/>
			{cone.map((line, index) => (
				<Line
					key={`cone-${index}`}
					points={line}
					color={COLOR}
					lineWidth={1}
					transparent
					opacity={0.25}
					{...OVERLAY}
				/>
			))}
			{isSpot && (
				<Line
					points={[position, target]}
					color={NEUTRAL}
					lineWidth={1}
					dashed
					dashSize={radius * 0.03}
					gapSize={radius * 0.02}
					{...OVERLAY}
				/>
			)}
			<EditorHandle
				position={reachHandle}
				label={`Reach: ${share(light.reach)}`}
				secondary
				onDrag={dragReach}
			/>
			<EditorHandle
				position={distanceHandle}
				label={`Distance: ${formatDistance(distance / radius)}`}
				icon={DistanceIcon}
				secondary
				onDrag={dragDistance}
			/>
			{isSpot && (
				<EditorHandle
					position={target}
					label="Aims at"
					icon={AimIcon}
					secondary
					onDrag={dragAim}
				/>
			)}
		</group>
	)
}
