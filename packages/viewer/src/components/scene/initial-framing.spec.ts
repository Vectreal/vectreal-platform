/**
 * The first view of a model is final by the time `initializeCamera` returns.
 *
 * It used to go through drei's `bounds.reset()`, which only records a goal and
 * moves the camera on a later frame. Everything that reads the pose sooner saw
 * the default camera at [0, 0, 5] instead. That includes the stability check
 * that reports `initial_framing_completed` and the publisher's automatic
 * opening view, which writes the pose it reads into the default camera, where
 * SceneCamera applies it on top of the fit. A 14 cm model ended up a few
 * pixels across and the rocket was viewed from inside its own hull.
 *
 * The fake bounds keep two parts of drei's contract a test can be fooled by:
 * `reset()` records and does not move, and `getSize()` reports whatever the
 * last `refresh()` measured. The controls are three's real OrbitControls, so
 * their polar clamp and their final `lookAt(target)` act on the pose as they
 * do in the viewer.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
	Box3,
	BoxGeometry,
	Group,
	Matrix4,
	Mesh,
	PerspectiveCamera,
	PlaneGeometry,
	Vector3
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { describe, expect, it, vi } from 'vitest'

import { applyInitialFraming } from './initial-framing'

import type { BoundsApi } from '@react-three/drei'

/**
 * Until `refresh()` runs, drei still holds its previous measurement. On a
 * fresh mount that is its empty-group fallback: a cube 5 units across around
 * the origin.
 */
const STALE_BOX = new Box3().setFromCenterAndSize(
	new Vector3(),
	new Vector3(5, 5, 5)
)
const STALE_DISTANCE = 7.5

function fakeBounds(box: Box3, distance: number) {
	const calls: string[] = []
	let measured = { box: STALE_BOX, distance: STALE_DISTANCE }
	const api = {
		calls,
		refresh: vi.fn(() => {
			calls.push('refresh')
			measured = { box, distance }
			return api
		}),
		getSize: () => {
			calls.push('getSize')
			return {
				box: measured.box,
				size: measured.box.getSize(new Vector3()),
				center: measured.box.getCenter(new Vector3()),
				distance: measured.distance
			}
		},
		// drei's reset(): sets a goal for a later frame and leaves the camera alone.
		reset: vi.fn(() => api),
		fit: vi.fn(() => api),
		clip: vi.fn(() => {
			calls.push('clip')
			return api
		})
	}
	return api as typeof api & BoundsApi
}

/** The viewer's orbit controls: `maxPolarAngle` from SceneControls' defaults. */
function viewerControls(camera: PerspectiveCamera) {
	const controls = new OrbitControls(camera)
	controls.maxPolarAngle = Math.PI / 2
	return controls
}

/**
 * A reader before the next render sees the final pose. Call it before anything
 * that refreshes the matrix as a side effect, such as `getWorldDirection()`.
 */
function expectMatrixWorldCurrent(camera: PerspectiveCamera) {
	const composed = new Matrix4().compose(
		camera.position,
		camera.quaternion,
		camera.scale
	)
	camera.matrixWorld.elements.forEach((value, index) => {
		expect(value).toBeCloseTo(composed.elements[index], 9)
	})
}

describe('applyInitialFraming', () => {
	it.each([
		// The Poly Haven camera: authored in metres, 14 cm across.
		[
			'a real-world-scale model',
			new Vector3(0, 0.045, 0),
			new Vector3(0.14, 0.09, 0.07),
			0.2
		],
		// The rocket: 18 units across, larger than the camera's distance to it.
		[
			'a model larger than the default camera distance',
			new Vector3(0, 3.5, 0),
			new Vector3(7, 7, 15),
			23.6
		],
		// Off the world axis, so the approach is measured from the model and
		// not from the origin.
		[
			'a model placed away from the origin',
			new Vector3(6, 1, -3),
			new Vector3(2, 2, 2),
			3
		]
	])(
		'moves the camera to the fit before returning, for %s',
		(_label, modelCenter, size, distance) => {
			const box = new Box3().setFromCenterAndSize(modelCenter, size)
			const center = box.getCenter(new Vector3())
			const camera = new PerspectiveCamera(60, 16 / 9)
			// Below the model's centre, so the controls' clamp has work to do.
			camera.position.set(2, 0, 4)
			const controls = viewerControls(camera)
			const approach = camera.position.clone().sub(center).setY(0).normalize()

			applyInitialFraming(
				fakeBounds(box, distance),
				null,
				camera,
				controls,
				true
			)

			expectMatrixWorldCurrent(camera)

			expect(camera.position.distanceTo(center)).toBeCloseTo(distance, 6)
			expect(controls.target.distanceTo(center)).toBeCloseTo(0, 9)
			// The controls' clamp kept: no view from beneath the model.
			expect(camera.position.y).toBeGreaterThanOrEqual(center.y - 1e-9)
			// Same side of the model the camera was already on.
			const side = camera.position.clone().sub(center).setY(0).normalize()
			expect(side.dot(approach)).toBeCloseTo(1, 6)
			// Aimed at the model.
			const facing = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
			const toCenter = center.clone().sub(camera.position).normalize()
			expect(facing.dot(toCenter)).toBeCloseTo(1, 6)
		}
	)

	describe('for a camera with no pose of its own', () => {
		const box = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1))
		const center = box.getCenter(new Vector3())

		it('approaches from level rather than from below', () => {
			// The default camera: level with the origin, below the model's centre.
			const camera = new PerspectiveCamera(60, 16 / 9)
			camera.position.set(1, 0, 5)

			applyInitialFraming(fakeBounds(box, 4), null, camera, null, true, true)

			expect(camera.position.y).toBeCloseTo(center.y, 9)
			expect(camera.position.distanceTo(center)).toBeCloseTo(4, 9)
			// Same side of the model it was on.
			expect(camera.position.x / camera.position.z).toBeCloseTo(1 / 5, 9)
		})

		it('keeps an approach from above', () => {
			const camera = new PerspectiveCamera(60, 16 / 9)
			camera.position.set(0, 4, 4)
			const approach = camera.position.clone().sub(center).normalize()

			applyInitialFraming(fakeBounds(box, 4), null, camera, null, true, true)

			const after = camera.position.clone().sub(center).normalize()
			expect(after.dot(approach)).toBeCloseTo(1, 9)
		})

		it("measures level along the camera's own up", () => {
			// Z up: below the model is lower in z, whatever y says.
			const camera = new PerspectiveCamera(60, 16 / 9)
			// Of any length, as three.js allows.
			camera.up.set(0, 0, 2)
			camera.position.set(0, -5, -3)

			applyInitialFraming(fakeBounds(box, 4), null, camera, null, true, true)

			expect(camera.position.z).toBeCloseTo(center.z, 9)
			expect(camera.position.y).toBeLessThan(center.y)
		})

		it('faces the model from the side when it stood straight below a Z-up camera', () => {
			const camera = new PerspectiveCamera(60, 16 / 9)
			camera.up.set(0, 0, 1)
			camera.position.set(center.x, center.y, -5)

			applyInitialFraming(fakeBounds(box, 4), null, camera, null, true, true)

			expect(camera.position.toArray()).toEqual([4, center.y, center.z])
		})

		it('faces the model from the front when it stood straight below', () => {
			const camera = new PerspectiveCamera(60, 16 / 9)
			camera.position.set(0, -5, 0)

			applyInitialFraming(fakeBounds(box, 4), null, camera, null, true, true)

			expect(camera.position.toArray()).toEqual([0, 1, 4])
		})
	})

	it('keeps a saved camera approaching from below', () => {
		const box = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1))
		const center = box.getCenter(new Vector3())
		const camera = new PerspectiveCamera(60, 16 / 9)
		camera.position.set(0, -2, 5)

		applyInitialFraming(fakeBounds(box, 4), null, camera, null, true)

		expect(camera.position.y).toBeLessThan(center.y)
	})

	it("keeps the controls' distance limits, as drei's fit did", () => {
		// A surface can set `maxDistance` through ControlsProps. Left unclamped,
		// the controls' next per-frame update would move the camera after this
		// returned, which is the delay this exists to remove.
		const box = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1))
		const center = box.getCenter(new Vector3())
		const camera = new PerspectiveCamera(60, 16 / 9)
		camera.position.set(0, 0, 5)
		const controls = viewerControls(camera)
		controls.maxDistance = 3

		applyInitialFraming(fakeBounds(box, 8), null, camera, controls, true)

		expect(camera.position.distanceTo(center)).toBeCloseTo(3, 6)
	})

	it('aims at the model when the controls are not registered yet', () => {
		const box = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1))
		const center = box.getCenter(new Vector3())
		const camera = new PerspectiveCamera(60, 16 / 9)
		camera.position.set(0, 0, 5)

		applyInitialFraming(fakeBounds(box, 4), null, camera, null, true)

		expectMatrixWorldCurrent(camera)
		const facing = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
		const toCenter = center.clone().sub(camera.position).normalize()
		expect(facing.dot(toCenter)).toBeCloseTo(1, 6)
	})

	it('measures the model before fitting, and drops any fit drei is still animating toward', () => {
		// SceneModel's normalization refit calls `refresh(object).fit()` on first
		// mount. Left in flight, it would move the camera after this returned.
		const bounds = fakeBounds(
			new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1)),
			4
		)

		applyInitialFraming(bounds, null, new PerspectiveCamera(), null, true)

		expect(bounds.calls).toEqual(['refresh', 'getSize'])
		expect(bounds.reset).not.toHaveBeenCalled()
		expect(bounds.fit).not.toHaveBeenCalled()
	})

	it('leaves a saved camera where the scene stored it', () => {
		const bounds = fakeBounds(
			new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1)),
			4
		)
		const camera = new PerspectiveCamera(60, 16 / 9)
		camera.position.set(3, 2, 1)
		camera.lookAt(0.5, 0.5, 0.5)
		const storedPosition = camera.position.clone()
		const storedQuaternion = camera.quaternion.clone()
		const controls = { target: new Vector3(0.5, 0.5, 0.5), update: vi.fn() }

		applyInitialFraming(bounds, null, camera, controls, false)

		expect(camera.position.toArray()).toEqual(storedPosition.toArray())
		expect(camera.quaternion.toArray()).toEqual(storedQuaternion.toArray())
		expect(controls.target.toArray()).toEqual([0.5, 0.5, 0.5])
		expect(controls.update).not.toHaveBeenCalled()
		// Refreshed first: that is what cancels an in-flight refit here too, and
		// what `clip()` measures.
		expect(bounds.calls).toEqual(['refresh', 'clip'])
		expect(bounds.reset).not.toHaveBeenCalled()
	})
})

/**
 * drei's own `refresh()` and `getSize()`, over a real group: `refresh(object)`
 * measures that object, `refresh()` the whole `<Bounds>` group, and the
 * distance is drei's fit formula at the viewer's 1.5 margin.
 */
function dreiBounds(group: Group, camera: PerspectiveCamera) {
	const box = new Box3()
	const api = {
		refresh(object?: Group | Mesh) {
			const target = object ?? group
			target.updateWorldMatrix(true, true)
			box.setFromObject(target)
			return api
		},
		getSize() {
			const size = box.getSize(new Vector3())
			const maxSize = Math.max(size.x, size.y, size.z)
			const fitHeight = maxSize / (2 * Math.atan((Math.PI * camera.fov) / 360))
			const fitWidth = fitHeight / camera.aspect
			return {
				box,
				size,
				center: box.getCenter(new Vector3()),
				distance: 1.5 * Math.max(fitHeight, fitWidth)
			}
		},
		reset: () => api,
		fit: () => api,
		clip: () => api
	}
	return api as unknown as BoundsApi
}

/**
 * What `<SceneBounds>` holds with shadows on at load: the model, and beside it
 * the shadow plane SceneShadows lays at 2.5 times the model's footprint.
 */
function boundsGroupWithShadows() {
	const group = new Group()
	const model = new Mesh(new BoxGeometry(1, 1, 1))
	model.position.y = 0.5
	const shadowPlane = new Mesh(new PlaneGeometry(1, 1))
	shadowPlane.rotation.x = -Math.PI / 2
	shadowPlane.scale.setScalar(2.5)
	group.add(model, shadowPlane)
	return { group, model }
}

describe('applyInitialFraming frames the model, not the whole bounds group', () => {
	const camera = () => {
		const camera = new PerspectiveCamera(60, 16 / 9)
		camera.position.set(0, 2, 5)
		return camera
	}

	it('opens at the same distance with shadows on at load as without them', () => {
		const { group, model } = boundsGroupWithShadows()
		const withShadows = camera()
		applyInitialFraming(
			dreiBounds(group, withShadows),
			model,
			withShadows,
			null,
			true
		)

		const modelOnly = new Group()
		const alone = model.clone()
		modelOnly.add(alone)
		const withoutShadows = camera()
		applyInitialFraming(
			dreiBounds(modelOnly, withoutShadows),
			alone,
			withoutShadows,
			null,
			true
		)

		const center = new Vector3(0, 0.5, 0)
		expect(withShadows.position.distanceTo(center)).toBeCloseTo(
			withoutShadows.position.distanceTo(center),
			6
		)
	})

	it('frames the whole group when there is no model, only children', () => {
		const { group } = boundsGroupWithShadows()
		const viewer = camera()
		const bounds = dreiBounds(group, viewer)

		applyInitialFraming(bounds, null, viewer, null, true)

		// The plane is the widest thing in the group, so it sets the distance.
		const { distance, center } = bounds.refresh().getSize()
		expect(viewer.position.distanceTo(center)).toBeCloseTo(distance, 6)
	})
})

/**
 * A source guard, for the reason `hotspot-camera-wiring.spec.ts` gives: this
 * runner has no GL context to mount SceneCamera, and a wrong call site
 * type-checks and leaves every test above green. Pinned as one expression:
 * after the saved selection (applied first, or it would overwrite the fit),
 * in the same tick, with the controls read live and the saved-camera switch.
 * Re-point the guard if the call is reworded rather than deleting it.
 */
describe('SceneCamera frames the first view through applyInitialFraming', () => {
	const source = readFileSync(
		join(import.meta.dirname, 'scene-camera.tsx'),
		'utf8'
	)

	it('calls it right after applying the selection, with live controls', () => {
		// Comment lines between the two calls are skipped only whole, so a
		// commented-out call cannot satisfy the match. The one statement allowed
		// between them is the fit's reset ahead of a bounds fit, with the
		// camera's own lens put back for it.
		expect(source).toMatch(
			/applyCameraInstantly\(selection\)\s*(?:\/\/[^\n]*\n\s*)*(?:const anchorsOnFit = [^\n]*\n\s*)?(?:if \(boundsEnabled\) \{\s*framing\.current\.reset\([^)]*\) \?\? 1\)\s*(?:\/\/[^\n]*\n\s*)*(?:const lens = selection\.framing\?\.lens\s*if \(lens\) \{\s*sceneCamera\.fov = lens\.fov\s*sceneCamera\.updateProjectionMatrix\(\)\s*\}\s*)?syncConstraints\(anchorsOnFit\)\s*\}\s*)?(?:\/\/[^\n]*\n\s*)*applyInitialFraming\(\s*bounds,\s*model,\s*sceneCamera,\s*getThreeState\(\)\.controls as InitialFramingControls \| null,\s*boundsEnabled,\s*!hasOwnPose\(cameras, selection\)\s*\)/
		)
		// `get` reads the store when called; a selector returning the state
		// would hand back this render's snapshot instead.
		expect(source).toMatch(
			/const getThreeState = useThree\(\(state\) => state\.get\)/
		)
	})

	it('is handed the model the viewer draws', () => {
		const viewer = readFileSync(
			join(import.meta.dirname, '..', '..', 'vectreal-viewer.tsx'),
			'utf8'
		)
		const start = viewer.indexOf('<SceneCamera')
		expect(start).toBeGreaterThan(-1)
		expect(viewer.slice(start, viewer.indexOf('/>', start))).toMatch(
			/\bmodel=\{model\}/
		)
	})

	it('never hands the first view to drei', () => {
		expect(source).not.toMatch(/\.reset\(\)/)
		expect(source).not.toMatch(/\.fit\(\)/)
	})
})
