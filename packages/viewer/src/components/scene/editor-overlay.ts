import { useLayoutEffect, useMemo, type RefObject } from 'react'
import { Sphere } from 'three'

import { CAMERA_LIMITS_LAYER } from './camera-limits-layer'
import {
	type ClipExtent,
	type ClipExtentRegistry,
	useClipExtents
} from './clip-extents'

import type { Group, PerspectiveCamera, Vector3 } from 'three'

/** How many drawings each camera is showing the layer for. */
const layerUsers = new WeakMap<PerspectiveCamera, number>()

/**
 * What every editor drawing in the scene shares: registered with the clip
 * planes, which have to contain its `points`; on its own layer, which the
 * editor's camera sees and captures leave out; and never an occluder for the
 * shadow bake.
 */
export function useEditorOverlay(
	group: RefObject<Group | null>,
	camera: PerspectiveCamera,
	points: Vector3[],
	clipExtents: ClipExtentRegistry
) {
	const extents = useMemo<readonly ClipExtent[] | null>(() => {
		if (points.length === 0) return null
		const sphere = new Sphere().setFromPoints(points)
		return [{ kind: 'sphere', center: sphere.center, radius: sphere.radius }]
	}, [points])
	useClipExtents(clipExtents, extents)

	// The editor's camera sees the layer for as long as there is a drawing:
	// counted, since both drawings share it and either can unmount first.
	useLayoutEffect(() => {
		layerUsers.set(camera, (layerUsers.get(camera) ?? 0) + 1)
		camera.layers.enable(CAMERA_LIMITS_LAYER)
		return () => {
			const users = (layerUsers.get(camera) ?? 1) - 1
			layerUsers.set(camera, users)
			if (users === 0) camera.layers.disable(CAMERA_LIMITS_LAYER)
		}
	}, [camera])

	// Every line, including drei's inner meshes, on the layer only.
	useLayoutEffect(() => {
		group.current?.traverse((object) => {
			object.layers.set(CAMERA_LIMITS_LAYER)
			object.castShadow = false
		})
	})
}
