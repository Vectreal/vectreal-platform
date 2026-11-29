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
	modelRadiusOf,
	nextLocalLightName,
	placementFor,
	reanchorLocalLightsForScale,
	surfaceHitOf,
	withLocalLightPlaced,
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
		const { position, reach, target } = placementFor('glow', up, 2)
		expect(position).toEqual([0, 1.3, 0])
		expect(reach).toBe(2)
		expect(target).toBeUndefined()
	})

	it('stands a Spot back and aims it at the point clicked', () => {
		const { position, reach, target } = placementFor('spot', up, 2)
		expect(position).toEqual([0, 2, 0])
		expect(reach).toBe(3)
		expect(target).toEqual([0, 1, 0])
	})
})

describe('nextLocalLightName', () => {
	it('takes the lowest number no light uses', () => {
		expect(nextLocalLightName('glow', [])).toBe('Glow 1')
		expect(
			nextLocalLightName('glow', [{ name: 'Glow 1' }, { name: 'Glow 3' }])
		).toBe('Glow 2')
		expect(nextLocalLightName('spot', [{ name: 'Glow 1' }])).toBe('Spot 1')
	})
})

describe('withLocalLightPlaced', () => {
	const glow = (id: string): SceneLocalLight => ({
		id,
		name: id,
		type: 'glow',
		position: [0, 0, 0]
	})

	it('adds a light of the type asked for, with the id it was armed with', () => {
		const next = withLocalLightPlaced(
			{ localLights: [glow('a')] },
			{ kind: 'add', type: 'spot', id: 'new' },
			up,
			2
		)
		expect(next.localLights?.[1]).toMatchObject({
			id: 'new',
			name: 'Spot 1',
			type: 'spot',
			position: [0, 2, 0],
			target: [0, 1, 0]
		})
	})

	it(`adds nothing past ${MAX_LOCAL_LIGHTS}`, () => {
		const full: LightingSettings = {
			localLights: ['a', 'b', 'c', 'd'].map(glow)
		}
		expect(
			withLocalLightPlaced(full, { kind: 'add', type: 'glow', id: 'e' }, up, 2)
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
