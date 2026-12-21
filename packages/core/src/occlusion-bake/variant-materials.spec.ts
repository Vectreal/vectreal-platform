import { Document, type Material, type Primitive } from '@gltf-transform/core'
import {
	KHRMaterialsVariants,
	type MappingList
} from '@gltf-transform/extensions'
import { describe, expect, it } from 'vitest'

import { variantMaterialsFor } from './variant-materials'

const VARIANTS = 'KHR_materials_variants'

function setup() {
	const document = new Document()
	const extension = document.createExtension(KHRMaterialsVariants)
	const variant = (name: string) => extension.createVariant().setName(name)
	const part = (material: Material) =>
		document.createPrimitive().setMaterial(material)
	const mappings = (...pairs: [Material, ReturnType<typeof variant>][]) => {
		const list = extension.createMappingList()
		for (const [material, chosen] of pairs) {
			list.addMapping(
				extension.createMapping().setMaterial(material).addVariant(chosen)
			)
		}
		return list
	}
	return { document, variant, part, mappings }
}

const mapped = (primitive: Primitive) =>
	primitive
		.getExtension<MappingList>(VARIANTS)
		?.listMappings()
		.map((mapping) => mapping.getMaterial())

describe('the variant materials a bake goes on too', () => {
	it('is every variant a baked part can switch to, but not the baked material itself', () => {
		const { document, variant, part, mappings } = setup()
		const own = document.createMaterial('mango')
		const peacock = document.createMaterial('peacock')
		const fabric = part(own)
		fabric.setExtension(
			VARIANTS,
			mappings([own, variant('Mango')], [peacock, variant('Peacock')])
		)

		const shared = variantMaterialsFor([
			{ material: own, primitives: [{ primitive: fabric }] }
		])

		expect(shared.get(own)).toEqual([peacock])
	})

	it('copies a variant also drawn on a part without the bake, and moves only the baked part to the copy', () => {
		const { document, variant, part, mappings } = setup()
		const own = document.createMaterial('fabric')
		const black = document.createMaterial('black')
		const night = variant('Night')
		const baked = part(own)
		baked.setExtension(VARIANTS, mappings([black, night]))
		const unbaked = part(document.createMaterial('trim'))
		unbaked.setExtension(VARIANTS, mappings([black, night]))

		const shared = variantMaterialsFor([
			{ material: own, primitives: [{ primitive: baked }] }
		])

		const [copy] = shared.get(own) ?? []
		expect(copy).toBeDefined()
		expect(copy).not.toBe(black)
		expect(copy.getName()).toBe('black')
		expect(mapped(baked)).toEqual([copy])
		expect(mapped(unbaked)).toEqual([black])
	})

	it('gives each of two baked materials its own copy, through a mapping list they share', () => {
		const { document, variant, part, mappings } = setup()
		const left = document.createMaterial('left')
		const right = document.createMaterial('right')
		const black = document.createMaterial('black')
		const list = mappings([black, variant('Night')])
		const a = part(left).setExtension(VARIANTS, list)
		const b = part(right).setExtension(VARIANTS, list)

		const shared = variantMaterialsFor([
			{ material: left, primitives: [{ primitive: a }] },
			{ material: right, primitives: [{ primitive: b }] }
		])

		const [forLeft] = shared.get(left) ?? []
		const [forRight] = shared.get(right) ?? []
		expect(forLeft).not.toBe(forRight)
		expect(mapped(a)).toEqual([forLeft])
		expect(mapped(b)).toEqual([forRight])
	})

	it('shares one list copy among the parts of one baked material', () => {
		const { document, variant, part, mappings } = setup()
		const own = document.createMaterial('fabric')
		const black = document.createMaterial('black')
		const list = mappings([black, variant('Night')])
		const first = part(own).setExtension(VARIANTS, list)
		const second = part(own).setExtension(VARIANTS, list)
		const elsewhere = part(document.createMaterial('trim')).setExtension(
			VARIANTS,
			list
		)

		const shared = variantMaterialsFor([
			{
				material: own,
				primitives: [{ primitive: first }, { primitive: second }]
			}
		])

		const [copy] = shared.get(own) ?? []
		expect(first.getExtension(VARIANTS)).toBe(second.getExtension(VARIANTS))
		expect(mapped(first)).toEqual([copy])
		expect(mapped(elsewhere)).toEqual([black])
	})

	it('leaves nothing pointing at a variant every part has moved off', () => {
		const { document, variant, part, mappings } = setup()
		const left = document.createMaterial('left')
		const right = document.createMaterial('right')
		const black = document.createMaterial('black')
		const list = mappings([black, variant('Night')])
		const a = part(left).setExtension(VARIANTS, list)
		const b = part(right).setExtension(VARIANTS, list)

		variantMaterialsFor([
			{ material: left, primitives: [{ primitive: a }] },
			{ material: right, primitives: [{ primitive: b }] }
		])

		// Each part draws its own copy now, so the original goes.
		expect(black.isDisposed()).toBe(true)
		expect([...mapped(a)!, ...mapped(b)!]).not.toContain(black)
		expect(
			document
				.getRoot()
				.listMaterials()
				.map((m) => m.getName())
		).toEqual(['left', 'right', 'black', 'black'])
	})

	it('moves every variant of a list two baked materials share', () => {
		const { document, variant, part, mappings } = setup()
		const left = document.createMaterial('left')
		const right = document.createMaterial('right')
		const black = document.createMaterial('black')
		const red = document.createMaterial('red')
		const list = mappings([black, variant('Night')], [red, variant('Day')])
		const a = part(left).setExtension(VARIANTS, list)
		const b = part(right).setExtension(VARIANTS, list)

		const shared = variantMaterialsFor([
			{ material: left, primitives: [{ primitive: a }] },
			{ material: right, primitives: [{ primitive: b }] }
		])

		// Each part switches to exactly the copies its baked material carries.
		expect(new Set(mapped(a))).toEqual(new Set(shared.get(left)))
		expect(new Set(mapped(b))).toEqual(new Set(shared.get(right)))
		expect(shared.get(left)).toHaveLength(2)
		expect(red.isDisposed()).toBe(true)
	})

	it('changes nothing for parts without variants', () => {
		const { document, part } = setup()
		const own = document.createMaterial('plain')

		expect(
			variantMaterialsFor([
				{ material: own, primitives: [{ primitive: part(own) }] }
			])
		).toEqual(new Map())
	})
})
