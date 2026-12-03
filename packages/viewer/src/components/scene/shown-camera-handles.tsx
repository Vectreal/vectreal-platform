import { useThree } from '@react-three/fiber'
import {
	formatDistance,
	orbitAnchor,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Box3, Vector3, type Camera, type Object3D, type Ray } from 'three'

import AimIcon from '../assets/aim-icon'
import { aimAtRay, distanceLimits } from './camera-handles-geometry'
import { DistanceGrip } from './distance-grip'
import {
	EditorHandle,
	handleTargetRadiusPx,
	hitHandle,
	type EditorHandleDrag
} from './editor-handle'
import { useLitHandles } from './fading-line'
import { OrbitKnobHandles } from './orbit-knob-handles'

import type { nearestHit as NearestHit } from './occlusion-raycast'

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
		if (!hitHandle(ray, camera, viewportHeight, point, radiusPx)) continue
		const off = ray.distanceSqToPoint(point)
		if (off < nearestOff) {
			nearestOff = off
			nearest = point
		}
	}
	return nearest
}

/**
 * How far behind the surface the pointer is on a hotspot may sit and still
 * count as seen, as a share of the model's size: it sits on the surface, but
 * not always exactly where the pointer's ray meets it.
 */
const SURFACE_TOLERANCE = 0.05
/** A point the look-at point snaps to, and what the label calls it. */
export interface SnapPoint {
	position: Vector3
	name: string
}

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
	/**
	 * Told when any of its handles becomes active (hovered or dragged) and
	 * when none is: what lengthens the camera's guides.
	 */
	onActiveChange?: (active: boolean) => void
	/**
	 * Told which handle a drag is on (`'knob'`, `'distance'`, `'aim'`) and
	 * null once it lets go: whose guide is drawn whole meanwhile.
	 */
	onDraggedChange?: (dragged: string | null) => void
}

/**
 * The shown camera in the orbit language every knob in the scene shares:
 *
 * - **Knob** and its orbit arcs: `OrbitKnobHandles`, around the point the
 *   camera looks at.
 * - **Distance**: the grip under the knob (`DistanceGrip`); drag toward
 *   the point it looks at for closer, away for farther, kept outside the
 *   model's guard box unless the camera was saved inside.
 * - **Looks at**: the dot at the point it looks at; drag it over the model's
 *   surface, or off the model across the level plane through it, catching
 *   on hotspots, which its label then names.
 *
 * Every drag hands `onOrbit` an anchor in the camera's stored distance, as
 * the Publisher's Position controls write it, so the host applies both the
 * same way.
 */
export function ShownCameraHandles({
	name,
	position,
	target,
	scale,
	bounds,
	guard,
	onOrbit,
	model,
	onAim,
	snapPoints = [],
	onActiveChange,
	onDraggedChange
}: ShownCameraHandlesProps) {
	const camera = useThree((state) => state.camera)
	const viewportHeight = useThree((state) => state.size.height)
	const anchor = useMemo(
		() => orbitAnchor(position, target),
		[position, target]
	)
	const modelSize = bounds.getSize(new Vector3()).length() || 1
	const fit = scale > 0 ? scale : 1

	const [caughtHotspot, setCaughtHotspot] = useState<string | null>(null)
	const stored = (next: OrbitAnchor): OrbitAnchor => ({
		...next,
		distance: next.distance / fit
	})
	const distance = formatDistance(anchor.distance / fit / modelSize)

	const limits = useMemo(
		() => distanceLimits(target, position, { bounds, guard, fit }),
		[bounds, fit, guard, position, target]
	)

	const { lit, report, dragged, reportDrag } = useLitHandles()
	const onActive = useRef(onActiveChange)
	onActive.current = onActiveChange
	useEffect(() => {
		onActive.current?.(lit)
	}, [lit])
	const onDragged = useRef(onDraggedChange)
	onDragged.current = onDraggedChange
	useEffect(() => {
		onDragged.current?.(dragged)
	}, [dragged])
	// Gone while a handle was active or dragged, it tells the drawing none is.
	useEffect(
		() => () => {
			onActive.current?.(false)
			onDragged.current?.(null)
		},
		[]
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

	return (
		<group>
			<OrbitKnobHandles
				center={target}
				position={position}
				label={name}
				occluder={model}
				onAnchor={(next) => onOrbit(stored(next))}
				lit={lit}
				onActiveChange={report('knob')}
				onDraggingChange={reportDrag('knob')}
			/>
			<DistanceGrip
				knob={position}
				center={target}
				distance={anchor.distance}
				limits={limits}
				value={distance}
				onDistance={(next) => onOrbit(stored({ ...anchor, distance: next }))}
				onActiveChange={report('distance')}
				onDraggingChange={reportDrag('distance')}
			/>
			{onAim && (
				<EditorHandle
					position={target}
					label={caughtHotspot ? `Looks at · ${caughtHotspot}` : 'Looks at'}
					icon={AimIcon}
					secondary
					onDrag={dragAim}
					onDragEnd={() => setCaughtHotspot(null)}
					onActiveChange={report('aim')}
					onDraggingChange={reportDrag('aim')}
				/>
			)}
		</group>
	)
}
