import {
	BoxGeometry,
	Group,
	Mesh,
	MeshStandardMaterial,
	Raycaster,
	Vector3
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	hitMaterials,
	materialsUnderRay,
	pickedMaterial,
	sameRay,
	uniquelyNamed
} from './material-pick'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

const source = (index: number, name: string) =>
	({ index, name }) as MaterialDescription

const named = (name: string) => {
	const material = new MeshStandardMaterial()
	material.name = name
	return material
}

/** Three boxes along the z axis, nearest at z = 4, viewed from z = 10. */
function stack() {
	const paint = named('Paint')
	const disc = named('BrakeDisc')
	const hub = named('Hub')
	const front = new Mesh(new BoxGeometry(1, 1, 1), paint)
	front.position.z = 4
	const middle = new Mesh(new BoxGeometry(1, 1, 1), disc)
	const back = new Mesh(new BoxGeometry(1, 1, 1), hub)
	back.position.z = -4
	const model = new Group().add(front, middle, back)
	model.updateMatrixWorld(true)
	const ray = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1))
	return { model, ray, paint, disc, hub, front }
}

describe('materialsUnderRay', () => {
	it('lists the materials a click crosses, nearest first, past hidden parts', () => {
		const { model, ray, paint, disc, hub, front } = stack()
		expect(materialsUnderRay(ray, model)).toEqual([paint, disc, hub])
		front.visible = false
		expect(materialsUnderRay(ray, model)).toEqual([disc, hub])
	})

	it('takes the material a hit face is drawn with', () => {
		const geometry = new BoxGeometry(1, 1, 1)
		const sides = [
			named('A'),
			named('B'),
			named('C'),
			named('D'),
			named('Front'),
			named('F')
		]
		const model = new Group().add(new Mesh(geometry, sides))
		model.updateMatrixWorld(true)
		const ray = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1))
		expect(materialsUnderRay(ray, model)[0]).toBe(sides[4])
	})
})

describe('hitMaterials', () => {
	it("names the material the hit face is drawn with, from an object's list too", () => {
		const paint = named('Paint')
		const chrome = named('Chrome')
		const several = new Mesh(new BoxGeometry(), [paint, chrome])
		expect(hitMaterials({ object: several, materialIndex: 1 })).toEqual([
			chrome
		])
		const one = new Mesh(new BoxGeometry(), paint)
		expect(hitMaterials({ object: one, materialIndex: 0 })).toEqual([paint])
	})

	it('is empty for no hit, or an object with no material', () => {
		expect(hitMaterials(null)).toEqual([])
		expect(hitMaterials({ object: new Group(), materialIndex: 0 })).toEqual([])
	})
})

describe('pickedMaterial', () => {
	const sources = [source(0, 'Hub'), source(1, 'Paint'), source(2, 'BrakeDisc')]
	const { model, ray } = stack()
	const underRay = materialsUnderRay(ray, model)

	it('picks the nearest, and the next one behind it on a click at the same place', () => {
		expect(
			pickedMaterial({ underRay, sources, current: null, again: false })
		).toBe(1)
		expect(pickedMaterial({ underRay, sources, current: 1, again: true })).toBe(
			2
		)
		expect(pickedMaterial({ underRay, sources, current: 2, again: true })).toBe(
			0
		)
		expect(pickedMaterial({ underRay, sources, current: 0, again: true })).toBe(
			1
		)
		expect(
			pickedMaterial({ underRay, sources, current: 2, again: false })
		).toBe(1)
	})

	it('picks nothing when the nearest material cannot be traced, rather than one behind it', () => {
		const shared = [
			source(0, 'Hub'),
			source(1, 'Paint'),
			source(2, 'Paint'),
			source(3, 'BrakeDisc')
		]
		expect(
			pickedMaterial({ underRay, sources: shared, current: null, again: false })
		).toBeNull()
		// Behind a traceable pick, an untraceable one is passed over.
		const noPaint = [
			source(0, 'Hub'),
			source(1, 'Paint'),
			source(2, 'X'),
			source(3, 'X')
		]
		expect(
			pickedMaterial({
				underRay: [underRay[0], underRay[2]],
				sources: noPaint,
				current: 1,
				again: true
			})
		).toBe(0)
		expect(
			pickedMaterial({ underRay, sources: [], current: null, again: false })
		).toBeNull()
		expect(uniquelyNamed([source(0, ''), source(1, 'X')])).toEqual(
			new Map([['X', 1]])
		)
	})
})

describe('sameRay', () => {
	it('tells a click at the same place from one beside it', () => {
		const a = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1)).ray
		const b = new Raycaster(
			new Vector3(0, 0, 10),
			new Vector3(0.01, 0, -1).normalize()
		).ray
		expect(sameRay(a, a.clone())).toBe(true)
		// A pixel of jitter, from a camera still settling a hair.
		const jittered = new Raycaster(
			new Vector3(0, 0, 10.001),
			new Vector3(0.001, 0, -1).normalize()
		).ray
		expect(sameRay(a, jittered)).toBe(true)
		expect(sameRay(a, b)).toBe(false)
	})
})
