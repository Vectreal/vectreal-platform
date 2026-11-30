import { orbitAnchor } from '@vctrl/core/scene-camera'
import {
	Box3,
	BoxGeometry,
	Group,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera,
	Ray,
	Sprite,
	Vector3
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	aimAtRay,
	BODY_HANDLE_SHARE,
	DISTANCE_HANDLE_SHARE,
	distanceAlongLine,
	distanceAtRay,
	guardDistance,
	orbitAtRay,
	orbitRingPoints,
	pointOnOrbitSphere
} from './camera-handles-geometry'
import { nearestHit } from './occlusion-raycast'

const origin = new Vector3()
/** A ray from `from` toward `to`. */
const rayFrom = (from: Vector3, to: Vector3) =>
	new Ray(from.clone(), to.clone().sub(from).normalize())
const degrees = (radians: number) => (radians * 180) / Math.PI

describe('pointOnOrbitSphere', () => {
	const ray = rayFrom(new Vector3(0, 0, 10), origin)

	it('takes the crossing nearer the camera, in front of the target', () => {
		const point = pointOnOrbitSphere(ray, origin, 2, new Vector3(0, 0, 2))
		expect(point.z).toBeCloseTo(2)
	})

	it('keeps a camera behind the target behind it', () => {
		const point = pointOnOrbitSphere(ray, origin, 2, new Vector3(0, 0, -2))
		expect(point.z).toBeCloseTo(-2)
	})

	it('meets a ray past the edge at the sphere’s nearest point', () => {
		const past = rayFrom(new Vector3(5, 0, 10), new Vector3(5, 0, 0))
		const point = pointOnOrbitSphere(past, origin, 2, new Vector3(0, 0, 2))
		expect(point.length()).toBeCloseTo(2)
		expect(point.x).toBeCloseTo(2)
	})
})

describe('orbitAtRay', () => {
	const position = new Vector3(0, 0, 4)

	it('turns and raises the camera to the pointer, keeping its distance', () => {
		// Pointing at a spot up and to the right on the sphere.
		const aim = new Vector3(2, 2, Math.sqrt(8))
		const anchor = orbitAtRay(
			rayFrom(aim.clone().multiplyScalar(3), aim),
			origin,
			position
		)
		expect(anchor.distance).toBeCloseTo(4)
		expect(degrees(anchor.azimuth)).toBeCloseTo(
			degrees(orbitAnchor(aim, origin).azimuth)
		)
		expect(anchor.elevation).toBeCloseTo(orbitAnchor(aim, origin).elevation)
	})

	it('turns only along the ring, at the height it had', () => {
		const raised = new Vector3(0, 2, Math.sqrt(12))
		const aim = new Vector3(2, 3, Math.sqrt(3))
		const anchor = orbitAtRay(
			rayFrom(aim.clone().multiplyScalar(3), aim),
			origin,
			raised,
			{ turnOnly: true }
		)
		expect(anchor.elevation).toBeCloseTo(orbitAnchor(raised, origin).elevation)
		expect(anchor.azimuth).toBeCloseTo(orbitAnchor(aim, origin).azimuth)
	})

	it('snaps the turn to 15° steps', () => {
		const aim = new Vector3(Math.sin(0.4) * 4, 0, Math.cos(0.4) * 4)
		const anchor = orbitAtRay(
			rayFrom(aim.clone().multiplyScalar(3), aim),
			origin,
			position,
			{ snap: true }
		)
		expect(degrees(anchor.azimuth)).toBeCloseTo(30)
	})

	it('stops short of straight up', () => {
		const anchor = orbitAtRay(
			rayFrom(new Vector3(0, 20, 0), origin),
			origin,
			position
		)
		expect(anchor.elevation).toBeCloseTo(89)
	})
})

describe('orbitAtRay on the turn arc', () => {
	// A camera in front of the target, level.
	const position = new Vector3(0, 0, 4)
	/** A ray from beside the arc, at a point on its plane. */
	const toward = (point: Vector3) =>
		rayFrom(new Vector3(6, point.y, point.z), point)

	it('changes the height only, keeping the turn', () => {
		const anchor = orbitAtRay(
			toward(new Vector3(0, 2, Math.sqrt(12))),
			origin,
			position,
			{ heightOnly: true }
		)
		expect(anchor.elevation).toBeCloseTo(30)
		expect(anchor.azimuth).toBeCloseTo(0)
		expect(anchor.distance).toBeCloseTo(4)
	})

	it('stops at the top of its range past it', () => {
		const anchor = orbitAtRay(
			rayFrom(new Vector3(0.01, 10, 0), new Vector3(0.01, 0, 0)),
			origin,
			position,
			{ heightOnly: true }
		)
		expect(anchor.elevation).toBeCloseTo(89)
		expect(anchor.azimuth).toBeCloseTo(0)
	})

	it('reads the height steadily from beside the arc’s plane', () => {
		// Seen nearly edge-on, from in front and a little above.
		const anchor = orbitAtRay(
			rayFrom(new Vector3(0.05, 6, 12), new Vector3(0, 2, Math.sqrt(12))),
			origin,
			position,
			{ heightOnly: true }
		)
		expect(anchor.elevation).toBeCloseTo(30, 1)
	})

	it('keeps going up past the pole, holding short of it', () => {
		// Over the top onto the far side, well past straight up.
		const anchor = orbitAtRay(
			rayFrom(new Vector3(6, 3, -2), new Vector3(0, 3, -Math.sqrt(7))),
			origin,
			position,
			{ heightOnly: true }
		)
		expect(anchor.elevation).toBeCloseTo(89)
	})

	it('stays at the top when the pointer crosses the far side’s horizon', () => {
		const high = new Vector3(0, 4 * Math.sin(1.4), 4 * Math.cos(1.4))
		// Behind the sphere, a little below its equator.
		const anchor = orbitAtRay(
			rayFrom(
				new Vector3(6, -0.5, -Math.sqrt(15.75)),
				new Vector3(0, -0.5, -Math.sqrt(15.75))
			),
			origin,
			high,
			{ heightOnly: true }
		)
		expect(anchor.elevation).toBeCloseTo(89)
	})

	it('holds a dome short of straight up, where the turn would be lost', () => {
		const anchor = orbitAtRay(
			rayFrom(new Vector3(0.01, 10, 0), new Vector3(0.01, 0, 0)),
			origin,
			position,
			{ range: { lowest: 0, highest: 90 }, snap: true }
		)
		expect(anchor.elevation).toBeCloseTo(89)
	})

	it('holds a dome’s height between level and straight up', () => {
		const anchor = orbitAtRay(
			toward(new Vector3(0, -2, Math.sqrt(12))),
			origin,
			position,
			{ heightOnly: true, range: { lowest: 0, highest: 90 } }
		)
		expect(anchor.elevation).toBeCloseTo(0)
	})

	it('keeps a turn off the 15° steps with Shift', () => {
		const turned = new Vector3(4 * Math.sin(0.3), 0, 4 * Math.cos(0.3))
		const anchor = orbitAtRay(
			rayFrom(new Vector3(8, 2, 0), new Vector3(turned.x, 2, turned.z)),
			origin,
			turned,
			{ heightOnly: true, snap: true }
		)
		expect(anchor.azimuth).toBeCloseTo(0.3)
	})

	it('puts the height on 15° steps with Shift', () => {
		const anchor = orbitAtRay(
			toward(new Vector3(0, 4 * Math.sin(0.3), 4 * Math.cos(0.3))),
			origin,
			position,
			{ heightOnly: true, snap: true }
		)
		expect(anchor.elevation).toBeCloseTo(15)
	})
})

describe('distanceAlongLine', () => {
	it('finds where the pointer passes the line', () => {
		const ray = rayFrom(new Vector3(3, 5, 0), new Vector3(3, 0, 0))
		expect(distanceAlongLine(ray, origin, new Vector3(1, 0, 0))).toBeCloseTo(3)
	})

	it('never goes behind the target', () => {
		const ray = rayFrom(new Vector3(-3, 5, 0), new Vector3(-3, 0, 0))
		expect(distanceAlongLine(ray, origin, new Vector3(1, 0, 0))).toBe(0)
	})
})

describe('guardDistance', () => {
	const bounds = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1))

	it('is where the line from the target leaves the guard box', () => {
		const margin = bounds.getSize(new Vector3()).length() * 0.02
		expect(guardDistance(origin, new Vector3(0, 0, 1), bounds)).toBeCloseTo(
			1 + margin
		)
	})

	it('is zero for a target outside the box', () => {
		expect(
			guardDistance(new Vector3(0, 0, 5), new Vector3(0, 0, 1), bounds)
		).toBe(0)
	})
})

describe('the distance handle', () => {
	it('sits in front of the body, clear of the body’s own target', () => {
		const fromCamera = 1 - DISTANCE_HANDLE_SHARE
		// The drawn body is 0.12 of the distance deep.
		expect(fromCamera).toBeGreaterThan(0.12)
		expect(fromCamera).toBeGreaterThan(BODY_HANDLE_SHARE * 3)
	})
})

describe('distanceAtRay', () => {
	const bounds = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1))
	const position = new Vector3(0, 0, 4)
	const pointerAt = (z: number) =>
		rayFrom(new Vector3(0, 5, z), new Vector3(0, 0, z))

	it('puts the camera where its handle is dragged', () => {
		const distance = distanceAtRay(pointerAt(4), origin, position, {
			bounds,
			guard: true,
			fit: 1
		})
		expect(distance).toBeCloseTo(4 / DISTANCE_HANDLE_SHARE)
	})

	it('holds it outside the model', () => {
		const distance = distanceAtRay(pointerAt(0.1), origin, position, {
			bounds,
			guard: true,
			fit: 1
		})
		expect(distance).toBeCloseTo(
			guardDistance(origin, position.clone().normalize(), bounds)
		)
	})

	it('lets a camera saved inside the model come close', () => {
		const distance = distanceAtRay(pointerAt(0.1), origin, position, {
			bounds,
			guard: false,
			fit: 1
		})
		expect(distance).toBeCloseTo(0.1 / DISTANCE_HANDLE_SHARE)
	})

	it('goes no farther than 50 model sizes of stored distance', () => {
		const modelSize = bounds.getSize(new Vector3()).length()
		const distance = distanceAtRay(pointerAt(1e6), origin, position, {
			bounds,
			guard: true,
			fit: 2
		})
		expect(distance).toBeCloseTo(50 * modelSize * 2)
	})
})

describe('orbitRingPoints', () => {
	const target = new Vector3(1, 0, 0)
	const position = new Vector3(1, 2, 3)

	it('circles the target at the camera’s height and distance', () => {
		for (const point of orbitRingPoints(target, position)) {
			expect(point.y).toBeCloseTo(2)
			expect(Math.hypot(point.x - 1, point.z)).toBeCloseTo(3)
		}
	})
})

describe('aimAtRay', () => {
	// A unit box at the origin.
	const model = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial())
	model.updateMatrixWorld()
	const bounds = new Box3().setFromObject(model)
	const target = new Vector3(0, 0.5, 1)
	const camera = new PerspectiveCamera()
	const aim = (ray: Ray, findHit: typeof nearestHit | null = nearestHit) =>
		aimAtRay(ray, { model, target, bounds, camera, findHit })?.point ?? null

	it('says whether the point is on the surface or the plane', () => {
		const at = (to: Vector3) =>
			aimAtRay(rayFrom(new Vector3(0.3, 5, 0.2), to), {
				model,
				target,
				bounds,
				camera,
				findHit: nearestHit
			})?.onSurface
		expect(at(new Vector3(0.3, 0, 0.2))).toBe(true)
		expect(at(new Vector3(4, 0, 4))).toBe(false)
	})

	it('slides over the model’s surface', () => {
		const point = aim(
			rayFrom(new Vector3(0.3, 5, 0.2), new Vector3(0.3, 0, 0.2))
		)
		expect(point?.toArray().map((axis) => axis.toFixed(6))).toEqual(
			[0.3, 1, 0.2].map((axis) => axis.toFixed(6))
		)
	})

	it('goes across the level plane through the point off the model', () => {
		const point = aim(rayFrom(new Vector3(4, 3, 4), new Vector3(4, 0, 6)))
		expect(point?.y).toBeCloseTo(0.5)
		expect(point?.x).toBeCloseTo(4)
	})

	it('stays within a model size of the model on the plane', () => {
		const modelSize = bounds.getSize(new Vector3()).length()
		const point = aim(rayFrom(new Vector3(0, 3, 0), new Vector3(20, 0, 0)))
		expect(point?.x).toBeCloseTo(1 + modelSize)
	})

	it('stays put where the ray meets the plane at a glance', () => {
		// Two degrees down from level, past the model.
		const glance = new Ray(
			new Vector3(5, 0.7, 5),
			new Vector3(1, -Math.tan(Math.PI / 90), 0).normalize()
		)
		expect(aim(glance)).toBeNull()
	})

	it('slides on the plane until the surface query has loaded', () => {
		const point = aim(
			rayFrom(new Vector3(0.3, 5, 0.2), new Vector3(0.3, 0, 0.2)),
			null
		)
		expect(point?.y).toBeCloseTo(0.5)
	})

	it('stays where the pointer meets neither', () => {
		expect(aim(rayFrom(new Vector3(4, 3, 4), new Vector3(4, 9, 4)))).toBeNull()
	})

	it('hits a sprite in the model, which needs the editor’s camera', () => {
		const sprite = new Sprite()
		sprite.position.set(5, 0.5, 5)
		const withSprite = new Group().add(sprite)
		withSprite.updateMatrixWorld()
		camera.position.set(5, 0.5, 10)
		camera.updateMatrixWorld()
		expect(() =>
			aimAtRay(rayFrom(new Vector3(5, 0.5, 10), new Vector3(5, 0.5, 5)), {
				model: withSprite,
				target,
				bounds,
				camera,
				findHit: nearestHit
			})
		).not.toThrow()
	})
})
