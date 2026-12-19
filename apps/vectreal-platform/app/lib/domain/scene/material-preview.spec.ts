import {
	BoxGeometry,
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshPhysicalMaterial,
	MeshStandardMaterial
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	canPreview,
	materialsNamed,
	previewMaterialPatch
} from './material-preview'

const named = <T extends { name: string }>(material: T, name: string) => {
	material.name = name
	return material
}

describe('previewMaterialPatch', () => {
	it('shows the values, then puts them back as they were', () => {
		const disc = named(
			new MeshStandardMaterial({ metalness: 1, roughness: 0.13 }),
			'BrakeDisc'
		)
		const restore = previewMaterialPatch([disc], {
			metallic: 0,
			roughness: 0.6,
			baseColor: [0.5, 0, 0]
		})
		expect([disc.metalness, disc.roughness, disc.color.r]).toEqual([
			0, 0.6, 0.5
		])

		restore()
		expect([disc.metalness, disc.roughness, disc.color.r]).toEqual([1, 0.13, 1])
	})

	it('previews a clearcoat only on a material that has the layer', () => {
		const paint = new MeshPhysicalMaterial({ clearcoat: 0 })
		const plain = new MeshStandardMaterial()
		expect(canPreview(paint, 'clearcoat')).toBe(true)
		expect(canPreview(plain, 'clearcoat')).toBe(false)
		expect(canPreview(plain, 'alphaMode')).toBe(false)

		const restore = previewMaterialPatch([paint], { clearcoat: 1 })
		expect(paint.clearcoat).toBe(1)
		restore()
		expect(paint.clearcoat).toBe(0)
	})
})

describe('materialsNamed', () => {
	it('finds each shown material made from the source material once', () => {
		const disc = named(new MeshStandardMaterial(), 'BrakeDisc')
		const model = new Group().add(
			new Mesh(new BoxGeometry(), disc),
			new Mesh(new BoxGeometry(), [
				disc,
				named(new MeshStandardMaterial(), 'Tires')
			]),
			new Mesh(new BoxGeometry(), named(new MeshBasicMaterial(), 'BrakeDisc'))
		)
		expect(materialsNamed(model, 'BrakeDisc')).toEqual([disc])
	})
})
