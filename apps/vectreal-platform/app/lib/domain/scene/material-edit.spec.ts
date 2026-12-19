import { describe, expect, it } from 'vitest'

import {
	describeMaterialEdit,
	editedFields,
	withMaterialEdit,
	withoutMaterialEdit
} from './material-edit'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

const disc: MaterialDescription = {
	index: 0,
	name: 'BrakeDisc',
	fingerprint: 'a1',
	baseColor: [0.2, 0.2, 0.2],
	opacity: 1,
	metallic: 1,
	roughness: 0.13,
	emissive: [0, 0, 0],
	emissiveStrength: 1,
	clearcoat: 0,
	clearcoatRoughness: 0,
	alphaMode: 'OPAQUE',
	doubleSided: false,
	castShadow: true,
	receiveShadow: true,
	textures: {
		baseColor: false,
		metallicRoughness: false,
		normal: false,
		emissive: false,
		occlusion: false
	}
}
const tire: MaterialDescription = {
	...disc,
	index: 1,
	name: 'Tires',
	fingerprint: 'b2'
}

describe('withMaterialEdit', () => {
	it('finds the edit by name alone on a source that carries its edits', () => {
		const saved = [
			{ name: 'BrakeDisc', index: 3, fingerprint: 'a1', metallic: 0 }
		]
		const moved = { ...disc, index: 0 }
		expect(withMaterialEdit(saved, moved, { roughness: 0.5 }, 'name')).toEqual([
			{
				name: 'BrakeDisc',
				index: 3,
				fingerprint: 'a1',
				metallic: 0,
				roughness: 0.5
			}
		])
		expect(withoutMaterialEdit(saved, moved, 'name')).toEqual([])
		expect(withMaterialEdit(saved, moved, { roughness: 0.5 })).toHaveLength(2)
		expect(withMaterialEdit([], moved, { roughness: 0.5 }, 'name')).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: '', roughness: 0.5 }
		])
		// Once the original is the source, it is still the one edit there.
		const noDigest = [{ ...saved[0], fingerprint: '' }]
		expect(withMaterialEdit(noDigest, moved, { roughness: 0.5 })).toEqual([
			{
				name: 'BrakeDisc',
				index: 3,
				fingerprint: '',
				metallic: 0,
				roughness: 0.5
			}
		])
	})

	it("keeps a shadow turned back on when the source's material casts none", () => {
		const glass = { ...disc, castShadow: false }
		expect(withMaterialEdit([], glass, { castShadow: true })).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', castShadow: true }
		])
	})

	it('records the material on its first edit', () => {
		expect(withMaterialEdit([], disc, { metallic: 0 })).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0 }
		])
	})

	it('adds to an edit and keeps what it recorded', () => {
		const first = withMaterialEdit([], { ...disc }, { metallic: 0 })
		const later = withMaterialEdit(
			first,
			{ ...disc, fingerprint: 'zz' },
			{
				roughness: 0.5
			}
		)
		expect(later).toEqual([
			{
				name: 'BrakeDisc',
				index: 0,
				fingerprint: 'a1',
				metallic: 0,
				roughness: 0.5
			}
		])
	})

	it('drops a field set back to the source, and an edit left empty', () => {
		const edited = withMaterialEdit([], disc, { metallic: 0, roughness: 0.5 })
		const back = withMaterialEdit(edited, disc, { metallic: 1 })
		expect(editedFields(back[0])).toEqual(['roughness'])
		expect(withMaterialEdit(back, disc, { roughness: 0.13 })).toEqual([])
	})

	it('keeps other materials and their order', () => {
		const edits = withMaterialEdit(
			withMaterialEdit([], disc, { metallic: 0 }),
			tire,
			{
				metallic: 0
			}
		)
		expect(
			withMaterialEdit(edits, disc, { roughness: 0.4 }).map((e) => e.name)
		).toEqual(['BrakeDisc', 'Tires'])
	})

	it('treats shadows as on until a material says otherwise', () => {
		expect(withMaterialEdit([], disc, { castShadow: true })).toEqual([])
		expect(
			withMaterialEdit([], disc, { castShadow: false })[0].castShadow
		).toBe(false)
	})
})

describe('withoutMaterialEdit', () => {
	it('puts one material back to the source', () => {
		const edits = withMaterialEdit(
			withMaterialEdit([], disc, { metallic: 0 }),
			tire,
			{
				metallic: 0
			}
		)
		expect(withoutMaterialEdit(edits, disc).map((e) => e.name)).toEqual([
			'Tires'
		])
	})
})

describe('describeMaterialEdit', () => {
	const one = withMaterialEdit([], disc, { metallic: 0 })

	it('names the field and the material of a one-field change', () => {
		expect(
			describeMaterialEdit(one, withMaterialEdit(one, disc, { roughness: 0.6 }))
		).toBe('Roughness, BrakeDisc')
		expect(describeMaterialEdit([], one)).toBe('Metallic, BrakeDisc')
	})

	it('names the material when several of its fields changed', () => {
		expect(describeMaterialEdit(one, [])).toBe('Metallic, BrakeDisc')
		expect(
			describeMaterialEdit(
				one,
				withMaterialEdit(one, disc, { roughness: 0.6, clearcoat: 1 })
			)
		).toBe('BrakeDisc')
	})

	it('says Materials when more than one material changed', () => {
		expect(
			describeMaterialEdit([], withMaterialEdit(one, tire, { metallic: 0 }))
		).toBe('Materials')
	})
})
