import {
	BoxGeometry,
	DoubleSide,
	Group,
	Mesh,
	MeshLambertMaterial,
	MeshStandardMaterial,
	Texture
} from 'three'
import { describe, expect, it } from 'vitest'

import { checkerLayout, ownMaterial, showUvChecker } from './uv-checker'

import type { Material } from 'three'

/** A texture whose image is `width` pixels wide, read on UV set `channel`. */
const image = (width: number, channel = 0) => {
	const texture = new Texture({ width, height: width })
	texture.channel = channel
	return texture
}

const meshOf = (material: Material | Material[]) =>
	new Mesh(new BoxGeometry(), material)

/** The checker a mesh shows now. */
const shownOn = (mesh: Mesh) => {
	if (!(mesh.material instanceof MeshLambertMaterial)) {
		throw new Error('no checker on the mesh')
	}
	return mesh.material
}

describe('checkerLayout', () => {
	it('lays the same squares on UV0 of every material in layout', () => {
		const sharp = new MeshStandardMaterial({ map: image(4096, 1) })
		const plain = new MeshStandardMaterial()
		expect(checkerLayout(sharp, 'layout')).toEqual({ channel: 0, cells: 16 })
		expect(checkerLayout(plain, 'layout')).toEqual({ channel: 0, cells: 16 })
	})

	it('sizes squares by each color image in density, on its UV set', () => {
		const sharp = new MeshStandardMaterial({ map: image(2048) })
		const soft = new MeshStandardMaterial({ map: image(256, 1) })
		expect(checkerLayout(sharp, 'density')).toEqual({ channel: 0, cells: 64 })
		// A lower resolution reads as fewer, larger squares.
		expect(checkerLayout(soft, 'density')).toEqual({ channel: 1, cells: 8 })
	})

	it('shows plain in density where there is no image to measure', () => {
		expect(checkerLayout(new MeshStandardMaterial(), 'density')).toBeNull()
		// A texture still loading has no width yet.
		const loading = new MeshStandardMaterial({ map: new Texture() })
		expect(checkerLayout(loading, 'density')).toBeNull()
	})

	it("reads the finish's light map: its UV set and its sheet size", () => {
		const baked = new MeshStandardMaterial({
			map: image(2048),
			lightMap: image(512, 2)
		})
		expect(checkerLayout(baked, 'finish')).toEqual({ channel: 2, cells: 64 })
	})

	it('falls back to layout in finish for a material the bake left out', () => {
		const left = new MeshStandardMaterial({ map: image(2048) })
		expect(checkerLayout(left, 'finish')).toEqual(checkerLayout(left, 'layout'))
	})
})

describe('showUvChecker', () => {
	it('puts every original back, single and multi-material meshes alike', () => {
		const paint = new MeshStandardMaterial({ name: 'Paint' })
		const glass = new MeshStandardMaterial({ name: 'Glass' })
		const body = meshOf(paint)
		const door = meshOf([paint, glass])
		const model = new Group()
		model.add(body, door)

		const restore = showUvChecker(model, 'layout')
		expect(body.material).toBeInstanceOf(MeshLambertMaterial)
		expect(Array.isArray(door.material) && door.material).toHaveLength(2)

		restore()
		expect(body.material).toBe(paint)
		const [first, second, ...rest] = [door.material].flat()
		expect(first).toBe(paint)
		expect(second).toBe(glass)
		expect(rest).toEqual([])
	})

	it('gives each material its own checker, shared by the meshes using it', () => {
		const sharp = new MeshStandardMaterial({ name: 'Sharp', map: image(2048) })
		const soft = new MeshStandardMaterial({ name: 'Soft', map: image(256, 1) })
		const a = meshOf(sharp)
		const b = meshOf(sharp)
		const c = meshOf(soft)
		const model = new Group()
		model.add(a, b, c)

		showUvChecker(model, 'density')
		expect(shownOn(a)).toBe(shownOn(b))
		expect(shownOn(a)).not.toBe(shownOn(c))
		expect(shownOn(a).name).toBe('Sharp')
		expect(shownOn(a).map?.repeat.x).toBe(32)
		expect(shownOn(a).map?.channel).toBe(0)
		expect(shownOn(c).map?.repeat.x).toBe(4)
		expect(shownOn(c).map?.channel).toBe(1)
	})

	it('keeps what decides which pixels draw: cut-out, sides, transparency', () => {
		const mask = new Texture()
		const leaf = new MeshStandardMaterial({
			alphaMap: mask,
			alphaTest: 0.5,
			side: DoubleSide,
			transparent: true,
			opacity: 0.4
		})
		const mesh = meshOf(leaf)

		showUvChecker(mesh, 'layout')
		const checker = shownOn(mesh)
		expect(checker.alphaMap).toBe(mask)
		expect(checker.alphaTest).toBe(0.5)
		expect(checker.side).toBe(DoubleSide)
		expect([checker.transparent, checker.opacity]).toEqual([true, 0.4])
	})

	it('frees the checkers it made, and nothing of the model', () => {
		const map = image(1024)
		const paint = new MeshStandardMaterial({ map })
		const mesh = meshOf(paint)
		const freed: string[] = []
		paint.addEventListener('dispose', () => freed.push('original'))
		map.addEventListener('dispose', () => freed.push('original map'))

		const restore = showUvChecker(mesh, 'density')
		const checker = shownOn(mesh)
		checker.addEventListener('dispose', () => freed.push('checker'))
		checker.map?.addEventListener('dispose', () => freed.push('checker map'))
		restore()
		expect(freed.sort()).toEqual(['checker', 'checker map'])
	})

	it('shows plain grey where density has no image to measure', () => {
		const metal = new MeshStandardMaterial({ name: 'Metal' })
		const mesh = meshOf(metal)
		showUvChecker(mesh, 'density')
		expect(shownOn(mesh).map).toBeNull()
		expect(shownOn(mesh).color.getHexString()).not.toBe('ffffff')
	})

	it('puts each slot back by identity where one material is used twice', () => {
		const paint = new MeshStandardMaterial({ name: 'Paint' })
		const trim = new MeshStandardMaterial({ name: 'Trim' })
		const body = meshOf(paint)
		const door = meshOf([trim, paint, trim])
		const model = new Group()
		model.add(body, door)

		const restore = showUvChecker(model, 'layout')
		const [first, second, third] = [door.material].flat()
		expect(first).toBe(third)
		expect(second).toBe(body.material)
		restore()
		const [a, b, c] = [door.material].flat()
		expect([a, b, c]).toEqual([trim, paint, trim])
		expect(a).toBe(trim)
		expect(b).toBe(paint)
		expect(c).toBe(trim)
		expect(body.material).toBe(paint)
	})

	it("frees no texture of the model's, the cut-out it borrows included", () => {
		const mask = new Texture()
		const leaf = new MeshStandardMaterial({ alphaMap: mask, alphaTest: 0.5 })
		const freed: string[] = []
		mask.addEventListener('dispose', () => freed.push('mask'))
		showUvChecker(meshOf(leaf), 'layout')()
		expect(freed).toEqual([])
	})

	it('keeps the shadow choices the Publisher stores on a material', () => {
		const glass = new MeshStandardMaterial()
		glass.userData = { castShadow: false }
		const mesh = meshOf(glass)
		showUvChecker(mesh, 'layout')
		expect(shownOn(mesh).userData).toEqual({ castShadow: false })
	})

	it("answers with the mesh's own material while a checker stands in", () => {
		const paint = new MeshStandardMaterial()
		const mesh = meshOf(paint)
		const restore = showUvChecker(mesh, 'layout')
		expect(mesh.material).not.toBe(paint)
		expect(ownMaterial(mesh)).toBe(paint)
		restore()
		// Forgotten once restored: a later material is the mesh's own.
		const edited = new MeshStandardMaterial()
		mesh.material = edited
		expect(ownMaterial(mesh)).toBe(edited)
	})
})
