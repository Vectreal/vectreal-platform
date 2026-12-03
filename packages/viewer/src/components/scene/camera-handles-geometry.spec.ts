import { orbitAnchor } from '@vctrl/core/scene-camera'
import {
	Box3,
	BoxGeometry,
	Group,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera,
	Ray,
	Raycaster,
	Sprite,
	Vector2,
	Vector3
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	aimAtRay,
	distanceAlongLine,
	distanceAtDrag,
	distanceLimits,
	guardDistance,
	orbitAtRay,
	orbitRingPoints,
	pointOnOrbitSphere,
	screenAngle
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

describe('orbitAtRay heights', () => {
	// A camera in front of the target, level.
	const position = new Vector3(0, 0, 4)
	/** A ray from beside the sphere, at a point on its front meridian. */
	const toward = (point: Vector3) =>
		rayFrom(new Vector3(6, point.y, point.z), point)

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
			{ range: { lowest: 0, highest: 90 } }
		)
		expect(anchor.elevation).toBeCloseTo(0)
	})

	it('puts the height on 15° steps with Shift', () => {
		const anchor = orbitAtRay(
			toward(new Vector3(0, 4 * Math.sin(0.3), 4 * Math.cos(0.3))),
			origin,
			position,
			{ snap: true }
		)
		expect(anchor.elevation).toBeCloseTo(15)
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

describe('distanceLimits', () => {
	const bounds = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1))
	const position = new Vector3(0, 0, 4)
	const modelSize = bounds.getSize(new Vector3()).length()

	it('holds the camera outside the model', () => {
		expect(
			distanceLimits(origin, position, { bounds, guard: true, fit: 1 }).closest
		).toBeCloseTo(guardDistance(origin, new Vector3(0, 0, 1), bounds))
	})

	it('lets a camera saved inside the model come close', () => {
		expect(
			distanceLimits(origin, position, { bounds, guard: false, fit: 1 }).closest
		).toBeCloseTo(0.01 * modelSize)
	})

	it('goes no farther than 50 model sizes of stored distance', () => {
		expect(
			distanceLimits(origin, position, { bounds, guard: true, fit: 2 }).farthest
		).toBeCloseTo(50 * modelSize * 2)
	})
})

describe('distanceAlongLine', () => {
	const target = new Vector3(0, 0, 0)
	// The shown camera, up and off to one side of what it looks at.
	const knob = new Vector3(2, 1.5, 1)
	const line = knob.clone().sub(target).normalize()
	const distance = knob.distanceTo(target)

	/** The editor's camera, looking at the scene from `from`. */
	const editorAt = (from: Vector3) => {
		const camera = new PerspectiveCamera(45, 1, 0.1, 100)
		camera.position.copy(from)
		camera.lookAt(0.5, 0.5, 0.5)
		camera.updateMatrixWorld()
		return camera
	}
	/** The pointer's ray through a point on screen, in NDC. */
	const rayAt = (camera: PerspectiveCamera, ndc: Vector2) => {
		const raycaster = new Raycaster()
		raycaster.setFromCamera(ndc, camera)
		return raycaster.ray
	}
	const onScreen = (point: Vector3, camera: PerspectiveCamera) => {
		const projected = point.clone().project(camera)
		return new Vector2(projected.x, projected.y)
	}

	it('reads the knob’s own distance with the pointer on the knob', () => {
		const camera = editorAt(new Vector3(0, 2, 8))
		const along = distanceAlongLine(
			rayAt(camera, onScreen(knob, camera)),
			target,
			line
		)
		expect(along).toBeCloseTo(distance)
	})

	// Seen from above, the target is above the camera's knob on screen, so a
	// drag toward it is up; from below it is down; from the side, a level
	// camera's, sideways. Closer every time.
	it.each([
		['above', new Vector3(2, 9, 1.5), knob, 'up'],
		['below', new Vector3(3, -8, 2), knob, 'down'],
		['the side', new Vector3(-4, 0.5, 8), new Vector3(2, 0, 1), 'across']
	] as const)(
		'is closer for a drag toward the target and farther away from it, seen from %s',
		(_, from, knob, way) => {
			const line = knob.clone().sub(target).normalize()
			const camera = editorAt(from)
			const knobOnScreen = onScreen(knob, camera)
			const towardTarget = onScreen(target, camera)
				.sub(knobOnScreen)
				.normalize()
				.multiplyScalar(0.05)
			// Which way "toward" is on screen, from this side.
			if (way === 'across')
				expect(Math.abs(towardTarget.x)).toBeGreaterThan(
					Math.abs(towardTarget.y)
				)
			else expect(Math.sign(towardTarget.y)).toBe(way === 'up' ? 1 : -1)
			// The grip rides a little under the knob, off its line.
			const grip = knobOnScreen.clone().add(new Vector2(0, -0.04))
			const at = (offset: Vector2) =>
				distanceAlongLine(
					rayAt(camera, grip.clone().add(offset)),
					target,
					line
				) as number
			const start = at(new Vector2())
			expect(at(towardTarget)).toBeLessThan(start)
			expect(at(towardTarget.clone().negate())).toBeGreaterThan(start)
		}
	)

	it('follows the pointer: the knob comes to where the pointer went', () => {
		const camera = editorAt(new Vector3(-3, -4, 6))
		// Halfway to the target on screen, for a knob on the line itself.
		const halfway = knob.clone().lerp(target, 0.5)
		const along = distanceAlongLine(
			rayAt(camera, onScreen(halfway, camera)),
			target,
			line
		)
		expect(along).toBeCloseTo(distance / 2)
	})

	it('still follows a line that recedes steeply, as a camera facing what it looks at does', () => {
		// The pointer's ray 14° off the line, through the knob.
		const tilt = (14 * Math.PI) / 180
		const across = new Vector3(0, 1, 0).cross(line).normalize()
		const back = line
			.clone()
			.multiplyScalar(-Math.cos(tilt))
			.addScaledVector(across, Math.sin(tilt))
		const eye = knob.clone().addScaledVector(back, -6)
		const along = distanceAlongLine(
			new Ray(eye, knob.clone().sub(eye).normalize()),
			target,
			line
		)
		expect(along).toBeCloseTo(distance)
	})

	it('cannot tell past the line’s vanishing point, where its nearest point is behind the viewer', () => {
		// Looking along the line from beyond the knob, a little to one side:
		// the line runs off to its vanishing point straight ahead, and the
		// pointer is turned past it, away from the line's side.
		const across = new Vector3(0, 1, 0).cross(line).normalize()
		const eye = knob
			.clone()
			.addScaledVector(line, 4)
			.addScaledVector(across, 0.5)
		const awayFromTarget = line.clone().addScaledVector(across, 0.2).normalize()
		expect(
			distanceAlongLine(new Ray(eye, awayFromTarget), target, line)
		).toBeUndefined()
		// Turned back toward the target, it reads again.
		const toKnob = knob.clone().sub(eye).normalize()
		expect(distanceAlongLine(new Ray(eye, toKnob), target, line)).toBeCloseTo(
			distance
		)
	})

	it('cannot tell along a line that points at the viewer', () => {
		const behindKnob = knob.clone().addScaledVector(line, 5)
		const ray = new Ray(behindKnob, line.clone().negate())
		expect(distanceAlongLine(ray, target, line)).toBeUndefined()
	})
})

describe('screenAngle', () => {
	// Looking down -Z from in front: +X is right on screen, +Y up.
	const camera = new PerspectiveCamera(45, 2, 0.1, 100)
	camera.position.set(0, 0, 10)
	camera.updateMatrixWorld()
	const center = new Vector3()
	const angleTo = (to: Vector3) => screenAngle(center, to, camera, 800, 400)

	it('lies along the knob’s line as the screen shows it, turning clockwise', () => {
		expect(angleTo(new Vector3(1, 0, 0))).toBeCloseTo(0)
		// A knob straight above its center on screen: the arrows stand up.
		expect(Math.abs(angleTo(new Vector3(0, 1, 0)) ?? 0)).toBeCloseTo(90)
		expect(angleTo(new Vector3(0, -1, 0))).toBeCloseTo(90)
		// Up and right, in px: the viewport's aspect counts.
		expect(angleTo(new Vector3(1, 1, 0))).toBeCloseTo(-45)
	})

	it('has no way to lie where the line is a dot on screen', () => {
		expect(angleTo(new Vector3(0, 0, 3))).toBeUndefined()
	})
})

describe('distanceAtDrag', () => {
	const limits = { closest: 1, farthest: 100 }

	it('goes farther for a drag up and closer for a drag down, the same both ways', () => {
		const up = distanceAtDrag(10, 50, limits)
		const down = distanceAtDrag(10, -50, limits)
		expect(up).toBeGreaterThan(10)
		expect(down).toBeLessThan(10)
		expect(up * down).toBeCloseTo(100)
		expect(distanceAtDrag(10, 0, limits)).toBe(10)
	})

	it('holds within its limits', () => {
		expect(distanceAtDrag(10, 1e4, limits)).toBe(100)
		expect(distanceAtDrag(10, -1e4, limits)).toBe(1)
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
