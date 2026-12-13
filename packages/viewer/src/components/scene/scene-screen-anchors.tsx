import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, Raycaster, Vector3 } from 'three'

import {
	OCCLUSION_INTERVAL_SECONDS,
	occlusionRayFar
} from './hotspot-occlusion'
import { worldBounds } from './model-measurement'
import { hidesNode, projectToViewer, type ViewerPoint } from './screen-anchor'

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

const same = (
	a: null | ScreenAnchor | undefined,
	b: ViewerPoint,
	occluded: boolean
) =>
	!!a &&
	a.x === b.x &&
	a.y === b.y &&
	a.onScreen === b.onScreen &&
	a.occluded === occluded

const VISIBLE_ONLY = { visibleOnly: true }

/**
 * Hands the host a `ScreenAnchorTracker`, and moves what it tracks from the
 * frame loop: a projection each frame, and an occlusion test at the hotspot
 * markers' cadence, through the same bounds trees.
 *
 * Nothing here renders: a listener hears each change directly, so a host
 * moving a DOM overlay costs no React render per frame.
 *
 * The query, and three-mesh-bvh with it, loads on the first `track`, and each
 * model's trees are then built once, a slice a frame. Until they are, anchors
 * move but read as not occluded, the reading the hotspot markers give too.
 * An anchor off screen is not cast for: whether it is hidden shows nowhere.
 */
const SceneScreenAnchors = ({
	model,
	onTrackerReady
}: SceneScreenAnchorsProps) => {
	const invalidate = useThree((state) => state.invalidate)

	/*
	  The host's callback, read when the tracker is handed over and taken
	  back, rather than a dependency of that: a host passing an inline
	  function would otherwise end every track on each of its renders, and
	  one that stores the tracker in state would render again forever.
	*/
	const latest = useRef(onTrackerReady)
	latest.current = onTrackerReady

	const tracked = useRef(new Set<Tracked>())
	const loading = useRef<Promise<void> | null>(null)
	const query = useRef<null | Query>(null)
	const builtFor = useRef<null | Object3D>(null)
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
	const projected = useRef(new Vector3())
	const point = useRef<ViewerPoint>({ x: 0, y: 0, onScreen: false })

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
		latest.current(tracker)
		return () => {
			entries.clear()
			latest.current(null)
		}
	}, [invalidate])

	useFrame(({ camera, size }, delta) => {
		const entries = tracked.current
		if (entries.size === 0) return

		// Gone, so nothing it held is anywhere: each listener hears it once.
		if (!model) {
			for (const entry of entries) {
				entry.model = null
				if (entry.last !== null) entry.listener((entry.last = null))
			}
			return
		}

		const loaded = query.current
		if (loaded && builtFor.current !== model) {
			if (loaded.buildTrees(model)) {
				builtFor.current = model
				// The first reading of this model, now rather than an interval on.
				stale.current = true
			}
			// Under `frameloop="demand"` nothing else asks for the next slice.
			else invalidate()
		}
		const treesBuilt = !!loaded && builtFor.current === model

		elapsed.current += delta
		const testOcclusion =
			treesBuilt &&
			(stale.current || elapsed.current >= OCCLUSION_INTERVAL_SECONDS)
		if (testOcclusion) {
			elapsed.current = 0
			stale.current = false
		}

		/*
		  r3f updates world matrices after every frame subscriber, and the
		  controls moved the camera in one before this: read what is followed
		  as it will be drawn, or every anchor trails the frame it sits on.
		  The whole model only for a pass that casts through it; otherwise
		  just the model's own matrix, and each followed node's subtree.
		*/
		camera.updateMatrixWorld()
		model.updateWorldMatrix(true, testOcclusion)
		const diagonal = testOcclusion
			? worldBounds(model, box.current).getSize(boxSize.current).length()
			: 0

		for (const entry of entries) {
			const { target } = entry
			if (entry.model !== model) {
				// Nothing read from another model holds for this one.
				entry.model = model
				entry.node =
					'node' in target ? (model.getObjectByName(target.node) ?? null) : null
				entry.occluded = false
				entry.last = undefined
			}

			if ('node' in target) {
				if (!entry.node) {
					if (entry.last !== null) entry.listener((entry.last = null))
					continue
				}
				if (!testOcclusion) entry.node.updateWorldMatrix(true, true)
				// The live pose, walked here, because an animation moves a part
				// its rest bounds would leave behind.
				box.current.setFromObject(entry.node).getCenter(world.current)
			} else {
				world.current.set(...target.point).applyMatrix4(model.matrixWorld)
			}

			const at = projectToViewer(
				projected.current.copy(world.current),
				camera,
				size.width,
				size.height,
				point.current
			)

			if (testOcclusion && loaded && at.onScreen) {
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

			if (same(entry.last, at, entry.occluded)) continue
			entry.last = {
				x: at.x,
				y: at.y,
				onScreen: at.onScreen,
				occluded: entry.occluded
			}
			entry.listener(entry.last)
		}
	})

	return null
}

export default SceneScreenAnchors
