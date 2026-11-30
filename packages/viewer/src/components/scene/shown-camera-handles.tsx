import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import {
	formatDistance,
	formatHeight,
	formatTurn,
	orbitAnchor,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, Vector3, type Camera, type Object3D, type Ray } from 'three'

import {
	aimAtRay,
	BODY_HANDLE_SHARE,
	DISTANCE_HANDLE_SHARE,
	distanceAtRay,
	orbitAtRay
} from './camera-handles-geometry'
import {
	EditorHandle,
	handleTargetRadiusPx,
	hitHandle,
	type EditorHandleDrag
} from './editor-handle'

import type { nearestHit as NearestHit } from './occlusion-raycast'

/** The brand orange, which the canvas cannot read from the page's tokens. */
const COLOR = '#fc6c18'
const DEGREES = 180 / Math.PI

/**
 * The point among `points` the pointer's `ray` passes within a handle's
 * reach of (`radiusPx` on screen), if any: where the look-at point snaps to,
 * exactly, so a hotspot camera dragged onto its hotspot follows it again.
 */
export function snapToPoint(
	ray: Ray,
	points: readonly Vector3[],
	camera: Camera,
	viewportHeight: number,
	radiusPx: number
): Vector3 | undefined {
	return points.find((point) =>
		hitHandle(ray, camera, viewportHeight, point, { kind: 'dot' }, radiusPx)
	)
}

interface ShownCameraHandlesProps {
	/** Where the camera stands on this viewport, after the fit. */
	position: Vector3
	/** The point it looks at. */
	target: Vector3
	/** This viewport's fit: the drawn distance over the stored one. */
	scale: number
	/** The model's bounds on stage. */
	bounds: Box3
	/** Whether the camera stays outside the model's guard box. */
	guard: boolean
	/** The orbit ring's points (`orbitRingPoints`). */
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
	snapPoints?: readonly Vector3[]
}

/**
 * The shown camera's handles, on `EditorHandle`:
 *
 * - **Body**: drag to move the camera around the point it looks at, at the
 *   distance it stands at (turn and height).
 * - **Orbit ring**: the circle at its height; drag along it to turn only,
 *   with Shift in 15° steps. Pressable away from the body, which wins there.
 * - **Distance**: the dot in front of the body; drag closer or farther,
 *   kept outside the model's guard box unless the camera was saved inside.
 * - **Looks at**: the dot at the point it looks at; drag it over the model's
 *   surface, or off the model across the level plane through it. The host
 *   moves the camera with it, keeping its angles and distance.
 *
 * Every drag hands `onOrbit` an anchor in the camera's stored distance, as
 * the Publisher's Position controls write it, so the host applies both the
 * same way. The labels read as those controls do.
 */
export function ShownCameraHandles({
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
	const bodyRadius = anchor.distance * BODY_HANDLE_SHARE
	const modelSize = bounds.getSize(new Vector3()).length() || 1
	const fit = scale > 0 ? scale : 1

	const stored = (next: OrbitAnchor): OrbitAnchor => ({
		...next,
		distance: next.distance / fit
	})
	const turn = formatTurn(anchor.azimuth * DEGREES)
	const height = formatHeight(anchor.elevation)
	const distance = formatDistance(anchor.distance / fit / modelSize)

	const dragBody = ({ ray }: EditorHandleDrag) =>
		onOrbit(stored(orbitAtRay(ray, target, position)))
	const dragRing = ({ ray, shiftKey }: EditorHandleDrag) =>
		onOrbit(
			stored(
				orbitAtRay(ray, target, position, { turnOnly: true, snap: shiftKey })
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
		const point =
			snapToPoint(ray, snapPoints, camera, viewportHeight, radiusPx) ??
			aimAtRay(ray, {
				model,
				target,
				bounds,
				camera,
				findHit: findHit.current
			})
		if (point) onAim([point.x, point.y, point.z])
	}

	return (
		<group>
			<Line
				points={ring}
				color={COLOR}
				lineWidth={1}
				transparent
				opacity={0.35}
				depthWrite={false}
				toneMapped={false}
			/>
			<EditorHandle
				position={position}
				label={`Turn: ${turn}`}
				shape={{
					kind: 'path',
					points: ring,
					// The body wins where the two meet.
					clearOf: { position, minRadius: bodyRadius }
				}}
				showDot={false}
				onDrag={dragRing}
			/>
			<EditorHandle
				position={position}
				label={`Position: ${turn}, ${height}`}
				shape={{ kind: 'dot', minRadius: bodyRadius }}
				showDot={false}
				onDrag={dragBody}
			/>
			<EditorHandle
				position={distanceHandle}
				label={`Distance: ${distance}`}
				onDrag={dragDistance}
			/>
			{onAim && (
				<EditorHandle position={target} label="Looks at" onDrag={dragAim} />
			)}
		</group>
	)
}
