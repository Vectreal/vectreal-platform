import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Raycaster, Vector2 } from 'three'

import { isDoubleTap } from './double-tap'
import { isPick, pickedNode } from './pick'

import type { NodePickedInteractionEvent } from '../../types/viewer-interactions'
import type { Tap } from './double-tap'
import type {
	buildTrees as BuildTrees,
	nearestIntersection as NearestIntersection
} from './occlusion-raycast'
import type { EventDispatcher, Object3D, Ray } from 'three'

interface Query {
	buildTrees: typeof BuildTrees
	nearestIntersection: typeof NearestIntersection
}

interface ScenePickProps {
	/** The model drawn, the only thing a click can pick. */
	model: Object3D
	/** A drawn part of the model was clicked. */
	onPick: (event: NodePickedInteractionEvent) => void
	/**
	 * A double-click focuses the view here, so the second press of one is
	 * that gesture, not a second pick.
	 */
	doubleClickFocuses: boolean
}

/** One press, from the main button going down to it coming up. */
interface Gesture {
	down: null | Tap
	/** The pointer left the spot it went down on. */
	moved: boolean
	/** The controls moved the camera while the press was held. */
	turned: boolean
	/** Fingers on the canvas. */
	touches: Set<number>
	/** A second finger joined; nothing picks until every finger is off. */
	multiTouch: boolean
	/** Where and when the last finger pick was, for telling a double-tap. */
	lastPick: null | Tap
	/**
	 * A mouse or pen release that may pick, held for the `click` after it,
	 * which carries the system's own click count.
	 */
	pendingClick: null | Tap
}

const pointer = new Vector2()

/**
 * Click, or tap, a part of the model to pick it: the viewer names the mesh
 * under the pointer, its path from the model's root and the point hit.
 *
 * Heard on the canvas only, so a hotspot marker, drawn as HTML over it, keeps
 * its own clicks. A press picks nothing when it moved and the controls turned
 * the view while it was held, when it moved as far as a drag (`isPick`), with
 * a second finger, or with a button other than the main one. Hidden parts are
 * passed through, as a visitor sees through them.
 *
 * The query, and three-mesh-bvh with it, loads on the first press rather than
 * with the viewer, and each model's bounds trees are then built once, a slice
 * a frame. A click before they are done is still answered, by three's own
 * raycast for the meshes still without one, so it never waits on, or stalls
 * for, the rest of the build.
 */
const ScenePick = ({ model, onPick, doubleClickFocuses }: ScenePickProps) => {
	const canvas = useThree((state) => state.gl.domElement)
	const camera = useThree((state) => state.camera)
	const invalidate = useThree((state) => state.invalidate)
	const controls = useThree((state) => state.controls) as EventDispatcher<{
		change: object
	}> | null

	const raycaster = useMemo(() => {
		const instance = new Raycaster()
		// Both default to a 1-unit radius around the ray, which would let a
		// point cloud or a line pick from well off the pointer.
		instance.params.Points.threshold = 0
		instance.params.Line.threshold = 0
		return instance
	}, [])

	/*
	  The latest props, read when a pick lands, and the press in progress,
	  both held outside the effect that listens: a host re-rendering mid-press
	  re-subscribes nothing and forgets nothing.
	*/
	const latest = useRef({ model, onPick, doubleClickFocuses })
	latest.current = { model, onPick, doubleClickFocuses }
	const gesture = useRef<Gesture>({
		down: null,
		moved: false,
		turned: false,
		touches: new Set(),
		multiTouch: false,
		lastPick: null,
		pendingClick: null
	})

	const loading = useRef<Promise<Query> | null>(null)
	const query = useRef<Query | null>(null)
	const builtFor = useRef<Object3D | null>(null)

	useFrame(() => {
		const loaded = query.current
		if (!loaded || builtFor.current === model) return
		if (loaded.buildTrees(model)) builtFor.current = model
		// Under `frameloop="demand"` nothing else asks for the next slice.
		else invalidate()
	})

	// Auto-rotate and damping change the view with the pointer still, so a
	// change turns a press only once the pointer has moved too (`moved`).
	useEffect(() => {
		if (!controls) return
		const handleChange = () => {
			if (gesture.current.down) gesture.current.turned = true
		}
		controls.addEventListener('change', handleChange)
		return () => controls.removeEventListener('change', handleChange)
	}, [controls])

	useEffect(() => {
		// Off once picking is, so a pick still waiting on the query is dropped.
		let alive = true
		const load = () =>
			(loading.current ??= import('./occlusion-raycast').then((module) => {
				query.current = module
				invalidate()
				return module
			}))

		const pickAlong = (ray: Ray) => {
			const pressedOn = latest.current.model
			return load().then(
				({ nearestIntersection }) => {
					const { model: root, onPick: report } = latest.current
					// The model it was pressed on is no longer the one shown.
					if (!alive || root !== pressedOn) return
					raycaster.ray.copy(ray)
					raycaster.near = 0
					raycaster.far = Infinity
					// `Sprite.raycast` reads it.
					raycaster.camera = camera
					const hit = nearestIntersection(root, raycaster, {
						visibleOnly: true,
						buildMissing: false
					})
					if (hit) report(pickedNode(root, hit.object, hit.point))
				},
				() => {}
			)
		}

		const pickAt = (at: Tap) => {
			const rect = canvas.getBoundingClientRect()
			pointer.set(
				((at.x - rect.left) / rect.width) * 2 - 1,
				-((at.y - rect.top) / rect.height) * 2 + 1
			)
			raycaster.setFromCamera(pointer, camera)
			pickAlong(raycaster.ray.clone())
		}

		const handlePointerDown = (event: PointerEvent) => {
			const press = gesture.current
			if (event.pointerType === 'touch') {
				press.touches.add(event.pointerId)
				if (press.touches.size > 1) press.multiTouch = true
			}
			press.down =
				event.button === 0
					? { time: event.timeStamp, x: event.clientX, y: event.clientY }
					: null
			press.moved = false
			press.turned = false
			press.pendingClick = null
			load()
		}
		const handlePointerMove = (event: PointerEvent) => {
			const { down } = gesture.current
			if (down && (event.clientX !== down.x || event.clientY !== down.y))
				gesture.current.moved = true
		}
		const handlePointerUp = (event: PointerEvent) => {
			const press = gesture.current
			const down = press.down
			press.down = null
			if (event.pointerType === 'touch') {
				press.touches.delete(event.pointerId)
				if (press.multiTouch) {
					if (press.touches.size === 0) press.multiTouch = false
					return
				}
			}
			const up = { time: event.timeStamp, x: event.clientX, y: event.clientY }
			if (!down || !isPick(down, up, event.pointerType)) return
			const moved = press.moved || up.x !== down.x || up.y !== down.y
			if (press.turned && moved) return

			/*
			  A double-click focuses on the browser's `dblclick` for a mouse or
			  a pen, and on `isDoubleTap` for a finger, as
			  `SceneDoubleClickFocus` hears them: the second press of either is
			  that gesture, not a second pick.
			*/
			if (event.pointerType !== 'touch') {
				press.pendingClick = up
				return
			}
			if (
				latest.current.doubleClickFocuses &&
				isDoubleTap(press.lastPick, up)
			) {
				press.lastPick = null
				return
			}
			press.lastPick = up
			pickAt(up)
		}
		const handleClick = (event: MouseEvent) => {
			const up = gesture.current.pendingClick
			gesture.current.pendingClick = null
			if (!up) return
			if (latest.current.doubleClickFocuses && event.detail >= 2) return
			pickAt(up)
		}
		const handlePointerCancel = (event: PointerEvent) => {
			const press = gesture.current
			press.down = null
			press.touches.delete(event.pointerId)
			if (press.touches.size === 0) press.multiTouch = false
		}

		canvas.addEventListener('pointerdown', handlePointerDown)
		canvas.addEventListener('pointermove', handlePointerMove)
		canvas.addEventListener('pointerup', handlePointerUp)
		canvas.addEventListener('pointercancel', handlePointerCancel)
		canvas.addEventListener('click', handleClick)
		return () => {
			alive = false
			canvas.removeEventListener('pointerdown', handlePointerDown)
			canvas.removeEventListener('pointermove', handlePointerMove)
			canvas.removeEventListener('pointerup', handlePointerUp)
			canvas.removeEventListener('pointercancel', handlePointerCancel)
			canvas.removeEventListener('click', handleClick)
		}
	}, [camera, canvas, invalidate, raycaster])

	return null
}

export default ScenePick
