import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, Raycaster, Vector3 } from 'three'

import {
	OCCLUSION_INTERVAL_SECONDS,
	occlusionRayFar
} from './hotspot-occlusion'
import { worldBounds } from './model-measurement'
import { hidesNode, projectToViewer } from './screen-anchor'

import type {
	ScreenAnchor,
	ScreenAnchorTarget,
	ScreenAnchorTracker
} from '../../types/viewer-types'
import type {
	buildTrees as BuildTrees,
	isRayBlocked as IsRayBlocked,
	nearestIntersection as NearestIntersection
} from './occlusion-raycast'
import type { Object3D } from 'three'

interface Query {
	buildTrees: typeof BuildTrees
	isRayBlocked: typeof IsRayBlocked
	nearestIntersection: typeof NearestIntersection
}

interface Tracked {
	target: ScreenAnchorTarget
	listener: (anchor: null | ScreenAnchor) => void
	/** The model `node` was looked up in, so a swapped model looks again. */
	model: null | Object3D
	node: null | Object3D
	occluded: boolean
	/** What the listener last heard; undefined before it heard anything. */
	last: null | ScreenAnchor | undefined
}

interface SceneScreenAnchorsProps {
	/** The model drawn, the one anchors are named and placed in. */
	model: null | Object3D | undefined
	onTrackerReady: (tracker: null | ScreenAnchorTracker) => void
}

const same = (a: null | ScreenAnchor | undefined, b: ScreenAnchor) =>
	!!a &&
	a.x === b.x &&
	a.y === b.y &&
	a.onScreen === b.onScreen &&
	a.occluded === b.occluded

const VISIBLE_ONLY = { visibleOnly: true }

/**
 * Hands the host a `ScreenAnchorTracker`, and moves what it tracks from the
 * frame loop: a projection each frame, and an occlusion test at the hotspot
 * markers' cadence, through the same bounds trees.
 *
 * Nothing here renders: a listener hears each change directly, so a host
 * moving a DOM overlay costs no React render per frame.
 *
 * The query, and three-mesh-bvh with it, loads on the first `track`, and the
 * model's trees are then built a slice a frame. Until they are, anchors move
 * but read as not occluded, the reading the hotspot markers give too.
 */
const SceneScreenAnchors = ({
	model,
	onTrackerReady
}: SceneScreenAnchorsProps) => {
	const invalidate = useThree((state) => state.invalidate)

	const tracked = useRef(new Set<Tracked>())
	const loading = useRef<Promise<void> | null>(null)
	const query = useRef<null | Query>(null)
	const elapsed = useRef(0)
	// Tests occlusion on the next frame rather than waiting out the interval.
	const stale = useRef(true)

	const raycaster = useMemo(() => {
		const instance = new Raycaster()
		// As for the hotspot markers: a 1-unit radius around the ray would let
		// a point cloud or a line hide everything near it.
		instance.params.Points.threshold = 0
		instance.params.Line.threshold = 0
		return instance
	}, [])
	const world = useRef(new Vector3())
	const direction = useRef(new Vector3())
	const box = useRef(new Box3())
	const boxSize = useRef(new Vector3())

	useEffect(() => {
		const entries = tracked.current
		const tracker: ScreenAnchorTracker = {
			track: (target, listener) => {
				const entry: Tracked = {
					target,
					listener,
					model: null,
					node: null,
					occluded: false,
					last: undefined
				}
				entries.add(entry)
				loading.current ??= import('./occlusion-raycast').then(
					(module) => {
						query.current = module
						invalidate()
					},
					() => {}
				)
				stale.current = true
				invalidate()
				return () => {
					entries.delete(entry)
				}
			}
		}
		onTrackerReady(tracker)
		return () => {
			entries.clear()
			onTrackerReady(null)
		}
	}, [invalidate, onTrackerReady])

	useFrame(({ camera, size }, delta) => {
		const entries = tracked.current
		if (!model || entries.size === 0) return

		// r3f updates world matrices after every frame subscriber, and the
		// controls moved the camera in one before this: read both as they
		// will be drawn, or every anchor trails the frame it sits on.
		model.updateWorldMatrix(true, true)
		camera.updateMatrixWorld()

		const loaded = query.current
		const treesBuilt = loaded ? loaded.buildTrees(model) : false
		// Under `frameloop="demand"` nothing else asks for the next slice.
		if (loaded && !treesBuilt) invalidate()

		elapsed.current += delta
		const testOcclusion =
			treesBuilt &&
			(stale.current || elapsed.current >= OCCLUSION_INTERVAL_SECONDS)
		if (testOcclusion) {
			elapsed.current = 0
			stale.current = false
		}
		const diagonal = testOcclusion
			? worldBounds(model, box.current).getSize(boxSize.current).length()
			: 0

		for (const entry of entries) {
			const { target } = entry
			if (entry.model !== model) {
				entry.model = model
				entry.node =
					'node' in target ? (model.getObjectByName(target.node) ?? null) : null
			}

			if ('node' in target) {
				if (!entry.node) {
					if (entry.last !== null) entry.listener((entry.last = null))
					continue
				}
				// The live pose, walked here, because an animation moves a part
				// its rest bounds would leave behind.
				box.current.setFromObject(entry.node).getCenter(world.current)
			} else {
				world.current.set(...target.point).applyMatrix4(model.matrixWorld)
			}

			if (testOcclusion && loaded) {
				direction.current.subVectors(world.current, camera.position)
				const distance = direction.current.length()
				raycaster.set(camera.position, direction.current.normalize())
				raycaster.near = 0
				// `set` leaves it null, and `Sprite.raycast` reads it.
				raycaster.camera = camera
				if (entry.node) {
					raycaster.far = distance
					const hit = loaded.nearestIntersection(model, raycaster, VISIBLE_ONLY)
					entry.occluded = hidesNode(hit?.object ?? null, entry.node)
				} else {
					// A point is usually on a surface, as a hotspot is, and the
					// tolerance keeps that surface from hiding it.
					raycaster.far = occlusionRayFar(distance, diagonal)
					entry.occluded =
						raycaster.far > 0 &&
						loaded.isRayBlocked(model, raycaster, VISIBLE_ONLY)
				}
			}

			const anchor: ScreenAnchor = {
				...projectToViewer(world.current, camera, size.width, size.height),
				occluded: entry.occluded
			}
			if (!same(entry.last, anchor)) entry.listener((entry.last = anchor))
		}
	})

	return null
}

export default SceneScreenAnchors
