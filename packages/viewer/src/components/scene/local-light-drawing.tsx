import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Group, PerspectiveCamera, Vector3 } from 'three'

import { distanceAlongLine, orbitRingPoints } from './camera-handles-geometry'
import { useEditorOverlay } from './camera-limits-drawing'
import { EditorHandle, type EditorHandleDrag } from './editor-handle'
import {
	freeMove,
	hitModel,
	MIN_LIGHT_SHARE,
	reachAtRay,
	spotConeLines,
	standoffOf,
	stemOf,
	type LightStem
} from './local-light-handles-geometry'
import { worldBounds } from './model-measurement'

import type { ClipExtentRegistry } from './clip-extents'
import type { ResolvedLocalLight, SceneLocalLight } from '@vctrl/core'
import type { Object3D } from 'three'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
/** An overlay, not part of the scene, as the camera drawings are. */
const OVERLAY = { depthWrite: false, toneMapped: false } as const
/*
  How far off the surface a light stands when it is dragged onto one with no
  surface to keep its distance from, in model radii: where a click places
  it (`scene-local-light-placement.ts` in the app).
*/
const DEFAULT_STANDOFF = { glow: 0.15, spot: 0.5 } as const
/** The reach the ring sets, in model radii: the panel's Reach slider's range. */
const REACH_SHARE = { min: 0.05, max: 4 } as const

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
 * A local light's handles, on `EditorHandle`, with what they move drawn
 * faintly:
 *
 * - **Bulb**: drag to slide the light over the model, at the distance it
 *   stands off the surface; with Alt, or off the model, it moves freely on a
 *   plane facing the view.
 * - **Height**: the stem from the nearest surface to the bulb; drag along it
 *   to move the light off the surface or toward it.
 * - **Aim point** (Spot): drag over the model to aim the light there.
 * - **Reach ring**: the circle where the light fades out, at its height;
 *   drag to change how far it reaches.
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
	const radius = useMemo(
		() =>
			model ? worldBounds(model).getSize(new Vector3()).length() / 2 || 1 : 1,
		[model]
	)
	const minimum = MIN_LIGHT_SHARE * radius

	/*
	  The surface the light stands off, probed with six rays wherever the light
	  is, and again as each drag ends. While a drag runs it is held, so the
	  stem's line stays put, or carried by the bulb's drag, which knows the
	  surface it slides over without six more rays a move.
	*/
	const [stem, setStem] = useState<LightStem | null>(null)
	const dragging = useRef(false)
	const [probe, setProbe] = useState(0)
	useEffect(() => {
		if (!dragging.current) setStem(model ? stemOf(position, model) : null)
	}, [model, position, probe])
	const standoff = useRef(0)

	const share = (value: number) => `${(value / radius).toFixed(2)}× model`
	const height = stem ? stem.foot.distanceTo(position) : null

	const start = () => {
		dragging.current = true
		standoff.current = stem
			? Math.max(minimum, standoffOf(position, stem))
			: DEFAULT_STANDOFF[light.type] * radius
	}
	const end = () => {
		dragging.current = false
		setProbe((count) => count + 1)
	}

	const dragBulb = ({ ray, altKey }: EditorHandleDrag) => {
		const hit = !altKey && model ? hitModel(ray, model) : null
		if (!hit) {
			setStem(null)
			onMove({ position: tuple(freeMove(ray, position)) })
			return
		}
		setStem({ foot: hit.point, direction: hit.normal, normal: hit.normal })
		onMove({
			position: tuple(
				hit.point.clone().addScaledVector(hit.normal, standoff.current)
			)
		})
	}
	const dragStem = ({ ray }: EditorHandleDrag) => {
		if (!stem) return
		const distance = Math.max(
			minimum,
			distanceAlongLine(ray, stem.foot, stem.direction)
		)
		onMove({
			position: tuple(
				stem.foot.clone().addScaledVector(stem.direction, distance)
			)
		})
	}
	const dragAim = ({ ray }: EditorHandleDrag) => {
		const hit = model ? hitModel(ray, model) : null
		onMove({ target: tuple(hit ? hit.point : freeMove(ray, target)) })
	}
	const dragReach = ({ ray }: EditorHandleDrag) =>
		onMove({
			reach: Math.min(
				REACH_SHARE.max * radius,
				Math.max(REACH_SHARE.min * radius, reachAtRay(ray, position))
			)
		})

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
			light.type === 'spot'
				? spotConeLines(
						position,
						target,
						light.beam,
						Math.min(light.reach, position.distanceTo(target))
					)
				: [],
		[light.beam, light.reach, light.type, position, target]
	)
	const isSpot = light.type === 'spot'
	// The bulb wins over a path where the two meet, and so does a Spot's aim
	// point, which a click places at the stem's foot.
	const dots = isSpot ? [{ position }, { position: target }] : { position }

	const points = useMemo(
		() => [
			position,
			...ring,
			...cone.flat(),
			...(isSpot ? [target] : []),
			...(stem ? [stem.foot] : [])
		],
		[cone, isSpot, position, ring, stem, target]
	)
	useEditorOverlay(group, camera, points, clipExtents)

	return (
		<group ref={group}>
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
					color={COLOR}
					lineWidth={1}
					dashed
					dashSize={radius * 0.03}
					gapSize={radius * 0.02}
					{...OVERLAY}
				/>
			)}
			{stem && (
				<>
					<Line
						points={[stem.foot, position]}
						color={COLOR}
						lineWidth={2}
						{...OVERLAY}
					/>
					<EditorHandle
						position={position}
						label={`Height: ${share(height ?? 0)}`}
						shape={{
							kind: 'path',
							points: [stem.foot, position],
							clearOf: dots
						}}
						showDot={false}
						onDragStart={start}
						onDragEnd={end}
						onDrag={dragStem}
					/>
				</>
			)}
			<EditorHandle
				position={ring[0]}
				label={`Reach: ${share(light.reach)}`}
				shape={{ kind: 'path', points: ring, clearOf: dots }}
				showDot={false}
				onDragStart={start}
				onDragEnd={end}
				onDrag={dragReach}
			/>
			{isSpot && (
				<EditorHandle
					position={target}
					label="Aim: drag over the model"
					onDragStart={start}
					onDragEnd={end}
					onDrag={dragAim}
				/>
			)}
			<EditorHandle
				position={position}
				label="Move: Alt moves it freely"
				onDragStart={start}
				onDragEnd={end}
				onDrag={dragBulb}
			/>
		</group>
	)
}
