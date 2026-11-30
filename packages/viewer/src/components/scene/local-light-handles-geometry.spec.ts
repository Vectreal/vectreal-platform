import {
	BoxGeometry,
	DoubleSide,
	Group,
	Mesh,
	MeshBasicMaterial,
	Ray,
	Vector3
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	freeMove,
	hitModel,
	reachAtRay,
	spotConeLines,
	standoffOf,
	stemOf
} from './local-light-handles-geometry'

/** A 2-unit slab at `y`, `size` across, as a floor or a shelf. */
const slab = (y: number, size = 4) => {
	const mesh = new Mesh(
		new BoxGeometry(size, 0.2, size),
		new MeshBasicMaterial()
	)
	mesh.position.y = y
	return mesh
}

const model = (...parts: Mesh[]) => {
	const group = new Group().add(...parts)
	group.updateMatrixWorld()
	return group
}

const round = (point: Vector3) =>
	point.toArray().map((n) => Math.round(n * 1000) / 1000 + 0)

describe('stemOf', () => {
	it('finds the seat under a light standing on it', () => {
		const stem = stemOf(new Vector3(0, 0.5, 0), model(slab(0)))
		expect(stem && round(stem.foot)).toEqual([0, 0.1, 0])
		expect(stem && round(stem.direction)).toEqual([0, 1, 0])
	})

	it('finds the shelf above a light hung under it, nearer than the floor', () => {
		const stem = stemOf(new Vector3(0, 1.6, 0), model(slab(0), slab(2)))
		expect(stem && round(stem.foot)).toEqual([0, 1.9, 0])
		expect(stem && round(stem.direction)).toEqual([0, -1, 0])
	})

	it('measures the standoff square to a slope, so a drag keeps it', () => {
		// A windshield at 45°: the stem runs along an axis, the standoff does not.
		const ramp = new Mesh(new BoxGeometry(6, 0.2, 6), new MeshBasicMaterial())
		ramp.rotation.z = Math.PI / 4
		const slope = model(ramp)
		const normal = new Vector3(-1, 1, 0).normalize()
		const surface = normal.clone().multiplyScalar(0.1)
		let light = surface.clone().addScaledVector(normal, 0.3)
		for (let drag = 0; drag < 3; drag++) {
			const stem = stemOf(light, slope)
			expect(stem && round(stem.normal)).toEqual(round(normal))
			const standoff = stem ? standoffOf(light, stem) : 0
			expect(standoff).toBeCloseTo(0.3)
			// What a bulb drag lays off from a hit on the slope.
			light = surface.clone().addScaledVector(normal, standoff)
		}
	})

	it('has none for a light out in the open', () => {
		expect(stemOf(new Vector3(10, 10, 10), model(slab(0)))).toBeNull()
	})
})

describe('hitModel', () => {
	it('meets the surface facing the pointer', () => {
		const hit = hitModel(
			new Ray(new Vector3(0.5, 5, 0), new Vector3(0, -1, 0)),
			model(slab(0))
		)
		expect(hit && round(hit.point)).toEqual([0.5, 0.1, 0])
		expect(hit && round(hit.normal)).toEqual([0, 1, 0])
	})

	it('faces a surface met from inside back toward the pointer', () => {
		// The cabin roof of a car, clicked from inside: its back face.
		const roof = new Mesh(
			new BoxGeometry(4, 0.2, 4),
			new MeshBasicMaterial({ side: DoubleSide })
		)
		roof.position.y = 2
		const hit = hitModel(
			new Ray(new Vector3(0, 2, 0), new Vector3(0, 1, 0)),
			model(roof)
		)
		expect(hit && round(hit.normal)).toEqual([0, -1, 0])
	})

	it('misses past the model', () => {
		expect(
			hitModel(
				new Ray(new Vector3(9, 5, 0), new Vector3(0, -1, 0)),
				model(slab(0))
			)
		).toBeNull()
	})
})

describe('a free move and the reach', () => {
	const ray = new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1))

	it('moves on the plane facing the view through the point', () => {
		expect(round(freeMove(ray, new Vector3(3, 2, 0)))).toEqual([0, 0, 0])
	})

	it('reaches to where the pointer crosses the ring’s level', () => {
		// Seen from above at a slant: the near side of the ring, 2 out.
		const slant = new Ray(
			new Vector3(0, 5, 5),
			new Vector3(2, 0, 0).sub(new Vector3(0, 5, 5)).normalize()
		)
		expect(reachAtRay(slant, new Vector3(0, 0, 0))).toBeCloseTo(2)
	})

	it('reaches as far as the pointer passes the light, seen level', () => {
		expect(reachAtRay(ray, new Vector3(3, 4, 0))).toBeCloseTo(5)
		expect(
			reachAtRay(
				new Ray(new Vector3(0, 0, 5), new Vector3(0, -0.05, -1).normalize()),
				new Vector3(3, 0, 0)
			)
		).toBeLessThan(4)
	})
})

describe('spotConeLines', () => {
	it('draws a rim as wide as the beam and four lines to it', () => {
		const lines = spotConeLines(
			new Vector3(0, 2, 0),
			new Vector3(0, 0, 0),
			90,
			1
		)
		expect(lines).toHaveLength(5)
		const [rim] = lines
		for (const point of rim) {
			expect(point.y).toBeCloseTo(1)
			expect(Math.hypot(point.x, point.z)).toBeCloseTo(1)
		}
	})

	it('draws nothing for a spot aimed at itself', () => {
		const at = new Vector3(1, 1, 1)
		expect(spotConeLines(at, at.clone(), 45, 1)).toEqual([])
	})
})
