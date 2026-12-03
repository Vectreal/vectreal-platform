import { MAX_LOCAL_LIGHTS } from '@vctrl/core'
import {
	BoxGeometry,
	DoubleSide,
	FrontSide,
	Mesh,
	MeshBasicMaterial,
	Matrix3,
	Raycaster,
	Vector3
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	AROUND_DISTANCE,
	isInside,
	modelBoundsOf,
	modelRadiusOf,
	nextLocalLightName,
	placeOf,
	placementFor,
	positionAt,
	reanchorLocalLightsForScale,
	surfaceHitOf,
	withLocalLightAdded,
	withTurn,
	withLocalLightPlaced,
	type ModelBounds,
	type SurfaceHit
} from './scene-local-light-placement'

import type { LightingSettings, SceneLocalLight } from '@vctrl/core'

/** A 2 m box at the origin, and a ray along `direction` ending at its center. */
function hitBox(
	origin: Vector3,
	direction: Vector3,
	side: typeof FrontSide | typeof DoubleSide = FrontSide
) {
	const box = new Mesh(
		new BoxGeometry(2, 2, 2),
		new MeshBasicMaterial({ side })
	)
	box.updateMatrixWorld()
	const ray = new Raycaster(origin, direction.clone().normalize())
	return { box, ray, hit: ray.intersectObject(box)[0] }
}

const up: SurfaceHit = { point: [0, 1, 0], normal: [0, 1, 0] }

describe('surfaceHitOf', () => {
	it('reads the point and the face it hit, in world space', () => {
		const { hit, ray } = hitBox(new Vector3(0, 5, 0), new Vector3(0, -1, 0))
		const surface = surfaceHitOf(hit, ray.ray.direction)
		expect(surface?.point).toEqual([0, 1, 0])
		expect(surface?.normal.map((n) => Math.round(n) + 0)).toEqual([0, 1, 0])
	})

	it('faces a hit from inside back toward the author', () => {
		// Clicking a car's roof from the cabin hits its back face.
		const { hit, ray } = hitBox(
			new Vector3(0, 0, 0),
			new Vector3(0, 1, 0),
			DoubleSide
		)
		const surface = surfaceHitOf(hit, ray.ray.direction)
		expect(surface?.point[1]).toBeCloseTo(1)
		expect(surface?.normal.map((n) => Math.round(n) + 0)).toEqual([0, -1, 0])
	})
})

describe('surfaceHitOf on a transformed mesh', () => {
	it('keeps the normal square to a face the mesh scales unevenly', () => {
		// Turned in its own space, so its faces slope; a scale that is not
		// even moves a sloped face's normal off a plain turn.
		const box = new Mesh(
			new BoxGeometry(2, 2, 2).rotateZ(Math.PI / 4),
			new MeshBasicMaterial()
		)
		box.scale.set(0.5, 1, 1)
		box.updateMatrixWorld()
		const ray = new Raycaster(new Vector3(0.2, 5, 0), new Vector3(0, -1, 0))
		const hit = ray.intersectObject(box)[0]
		const surface = surfaceHitOf(hit, ray.ray.direction)
		const local = hit.face!.normal
		const expected = local
			.clone()
			.applyMatrix3(new Matrix3().getNormalMatrix(box.matrixWorld))
			.normalize()
		expect(surface?.normal[0]).toBeCloseTo(expected.x)
		expect(surface?.normal[1]).toBeCloseTo(expected.y)
		const turned = local.clone().transformDirection(box.matrixWorld)
		expect(Math.abs(surface!.normal[0] - turned.x)).toBeGreaterThan(0.1)
	})
})

describe('modelRadiusOf', () => {
	it('is half the diagonal of the model as it stands', () => {
		const { box } = hitBox(new Vector3(0, 5, 0), new Vector3(0, -1, 0))
		expect(modelRadiusOf(box)).toBeCloseTo(Math.sqrt(3))
	})
})

describe('placementFor', () => {
	it('stands a Glow just off the surface', () => {
		const { position, target } = placementFor('glow', up, 2)
		expect(position).toEqual([0, 1.3, 0])
		expect(target).toBeUndefined()
	})

	it('stands a Spot back and aims it at the point clicked', () => {
		const { position, target } = placementFor('spot', up, 2)
		expect(position).toEqual([0, 2, 0])
		expect(target).toEqual([0, 1, 0])
	})
})

describe('a light’s place around the model', () => {
	const bounds: ModelBounds = { center: [1, 2, 3], radius: 2 }
	const close = (a: number[], b: number[]) =>
		a.forEach((value, index) => expect(value).toBeCloseTo(b[index]))

	it('turns as studio lights and the balloon’s knob do: 0 in front (+Z), 90 to the right (+X)', () => {
		close(
			positionAt({ azimuth: 0, elevation: 0, distance: 1 }, bounds),
			[1, 2, 5]
		)
		close(
			positionAt({ azimuth: 90, elevation: 0, distance: 1 }, bounds),
			[3, 2, 3]
		)
		close(
			positionAt({ azimuth: 0, elevation: 90, distance: 0.5 }, bounds),
			[1, 3, 3]
		)
	})

	it('reads back the place it was put at', () => {
		const place = { azimuth: -120, elevation: 35, distance: 1.7 }
		const read = placeOf(positionAt(place, bounds), bounds)
		expect(read.azimuth).toBeCloseTo(place.azimuth)
		expect(read.elevation).toBeCloseTo(place.elevation)
		expect(read.distance).toBeCloseTo(place.distance)
	})

	it('reads a light put on the balloon as on it, not a hair inside', () => {
		const centered: ModelBounds = { center: [0, 0, 0], radius: 1 }
		for (const azimuth of [45, -45, 135, -135, 10, 77]) {
			const place = { azimuth, elevation: 35, distance: AROUND_DISTANCE }
			expect(isInside(placeOf(positionAt(place, centered), centered))).toBe(
				false
			)
		}
	})

	it('is inside the model within the balloon', () => {
		expect(isInside({ azimuth: 0, elevation: 0, distance: 0.99 })).toBe(true)
		expect(
			isInside({ azimuth: 0, elevation: 0, distance: AROUND_DISTANCE })
		).toBe(false)
	})

	it('measures the model as the balloon does: its box’s center and half diagonal', () => {
		const { box } = hitBox(new Vector3(0, 5, 0), new Vector3(0, -1, 0))
		box.position.set(1, 0, 0)
		box.updateMatrixWorld()
		const measured = modelBoundsOf(box)
		close(measured.center, [1, 0, 0])
		expect(measured.radius).toBeCloseTo(Math.sqrt(3))
	})
})

describe('withTurn', () => {
	const bounds: ModelBounds = { center: [1, 0, 2], radius: 1 }
	const at = (azimuth: number, distance: number) =>
		positionAt({ azimuth, elevation: 20, distance }, bounds)
	const lighting: LightingSettings = {
		environment: { rotation: 30 },
		localLights: [
			{
				id: 'around',
				name: 'Around',
				type: 'spot',
				position: at(10, 1.5),
				target: at(100, 0.5)
			},
			{ id: 'inside', name: 'Inside', type: 'glow', position: at(10, 0.4) }
		]
	}

	it('turns the environment, and a light around the model with it, its aim too', () => {
		const next = withTurn(lighting, 50, bounds)
		expect(next.environment?.rotation).toBe(50)
		const [around] = next.localLights ?? []
		// Turned by 50 - 30, the way the environment's turn moves a studio light.
		const place = placeOf(around.position, bounds)
		expect(place.azimuth).toBeCloseTo(30)
		expect(place.elevation).toBeCloseTo(20)
		expect(place.distance).toBeCloseTo(1.5)
		expect(placeOf(around.target ?? [0, 0, 0], bounds).azimuth).toBeCloseTo(120)
	})

	it('leaves a light inside the model where it is', () => {
		const [, inside] = withTurn(lighting, 50, bounds).localLights ?? []
		expect(inside).toBe(lighting.localLights?.[1])
	})

	it('turns only the environment before a model has loaded', () => {
		const next = withTurn(lighting, 50, null)
		expect(next.environment?.rotation).toBe(50)
		expect(next.localLights).toBe(lighting.localLights)
	})
})

describe('withLocalLightAdded', () => {
	const bounds: ModelBounds = { center: [0, 1, 0], radius: 2 }

	it('puts a new light on the balloon in front and to the right, a Spot aimed at the center', () => {
		const next = withLocalLightAdded({}, 'spot', bounds, 'new')
		const [light] = next.localLights ?? []
		expect(light).toMatchObject({
			id: 'new',
			name: 'Lamp 1',
			type: 'spot',
			target: [0, 1, 0]
		})
		const place = placeOf(light.position, bounds)
		expect(place.distance).toBeCloseTo(AROUND_DISTANCE)
		expect(place.azimuth).toBeCloseTo(45)
		expect(place.elevation).toBeCloseTo(35)
	})

	it('puts a new light where none stands, after one was removed', () => {
		const two = withLocalLightAdded(
			withLocalLightAdded({}, 'glow', bounds, 'a'),
			'glow',
			bounds,
			'b'
		)
		// The light at 45° goes; the one at -45° stays.
		const one = { localLights: two.localLights?.slice(1) }
		const [, added] =
			withLocalLightAdded(one, 'spot', bounds, 'c').localLights ?? []
		expect(placeOf(added.position, bounds).azimuth).toBeCloseTo(45)
	})

	it('puts the next light a quarter turn round, not on the first', () => {
		const once = withLocalLightAdded({}, 'glow', bounds, 'a')
		const twice = withLocalLightAdded(once, 'glow', bounds, 'b')
		const [, second] = twice.localLights ?? []
		expect(second.name).toBe('Lamp 2')
		expect(second.target).toBeUndefined()
		expect(placeOf(second.position, bounds).azimuth).toBeCloseTo(-45)
	})
})

describe('nextLocalLightName', () => {
	it('takes the lowest number no light uses', () => {
		expect(nextLocalLightName([])).toBe('Lamp 1')
		expect(nextLocalLightName([{ name: 'Lamp 1' }, { name: 'Lamp 3' }])).toBe(
			'Lamp 2'
		)
		// A light named before lamps, "Glow 1", takes no lamp's number.
		expect(nextLocalLightName([{ name: 'Glow 1' }])).toBe('Lamp 1')
	})
})

describe('withLocalLightPlaced', () => {
	const glow = (id: string): SceneLocalLight => ({
		id,
		name: id,
		type: 'glow',
		position: [0, 0, 0]
	})

	it(`adds nothing past ${MAX_LOCAL_LIGHTS}`, () => {
		const full: LightingSettings = {
			localLights: ['a', 'b', 'c', 'd'].map(glow)
		}
		expect(
			withLocalLightAdded(full, 'glow', { center: [0, 0, 0], radius: 1 }, 'e')
		).toBe(full)
	})

	it('moves a light, keeping what the author set', () => {
		const lighting: LightingSettings = {
			localLights: [{ ...glow('a'), intensity: 2, reach: 5 }]
		}
		const [moved] =
			withLocalLightPlaced(lighting, { kind: 'move', id: 'a' }, up, 2)
				.localLights ?? []
		expect(moved).toMatchObject({
			position: [0, 1.3, 0],
			intensity: 2,
			reach: 5
		})
	})

	it('aims a Spot at the point clicked without moving it', () => {
		const spot: SceneLocalLight = {
			id: 's',
			type: 'spot',
			position: [3, 3, 3],
			target: [0, 0, 0]
		}
		const [aimed] =
			withLocalLightPlaced(
				{ localLights: [spot] },
				{ kind: 'aim', id: 's' },
				up,
				2
			).localLights ?? []
		expect(aimed).toMatchObject({ position: [3, 3, 3], target: [0, 1, 0] })
	})

	it('leaves the lighting alone for a light that is gone', () => {
		const lighting: LightingSettings = { localLights: [glow('a')] }
		expect(
			withLocalLightPlaced(lighting, { kind: 'move', id: 'gone' }, up, 2)
		).toBe(lighting)
	})
})

describe('reanchorLocalLightsForScale', () => {
	it('scales a reach left out as the default it draws', () => {
		const [light] =
			reanchorLocalLightsForScale(
				{ localLights: [{ id: 'a', type: 'glow', position: [1, 1, 1] }] },
				1,
				3
			).localLights ?? []
		expect(light.position).toEqual([3, 3, 3])
		expect(light.reach).toBe(6)
	})

	it('returns the lighting itself when nothing moves', () => {
		const lighting: LightingSettings = {
			localLights: [{ id: 'a', type: 'glow', position: [1, 1, 1] }]
		}
		expect(reanchorLocalLightsForScale(lighting, 2, 2)).toBe(lighting)
		expect(reanchorLocalLightsForScale(lighting, 0, 2)).toBe(lighting)
		const none: LightingSettings = {}
		expect(reanchorLocalLightsForScale(none, 1, 2)).toBe(none)
	})
})
