import {
	BoxGeometry,
	Texture,
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshPhysicalMaterial,
	MeshStandardMaterial
} from 'three'
import { describe, expect, it } from 'vitest'

import {
	materialPreviewPatches,
	materialsNamed,
	previewMaterialPatch
} from './material-preview'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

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

	it('shows a replaced texture as white, keeping the shader, and puts it back', () => {
		const orm = new Texture()
		const disc = new MeshStandardMaterial({
			metalnessMap: orm,
			roughnessMap: orm
		})
		const plain = new MeshStandardMaterial()
		const restore = previewMaterialPatch([disc, plain], {
			removeTextures: ['metallicRoughness']
		})
		// A map still there: no new shader for the preview.
		expect(disc.metalnessMap).not.toBe(orm)
		expect(disc.metalnessMap).toBeInstanceOf(Texture)
		expect(disc.roughnessMap).toBe(disc.metalnessMap)
		expect([plain.metalnessMap, plain.roughnessMap]).toEqual([null, null])
		restore()
		expect([disc.metalnessMap, disc.roughnessMap]).toEqual([orm, orm])
	})

	it('previews a clearcoat only on a material that has the layer', () => {
		const paint = new MeshPhysicalMaterial({ clearcoat: 0 })
		const plain = new MeshStandardMaterial()
		const restore = previewMaterialPatch([paint, plain], { clearcoat: 1 })
		expect(paint.clearcoat).toBe(1)
		expect('clearcoat' in plain).toBe(false)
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

describe('materialPreviewPatches', () => {
	const source = (index: number, name: string): MaterialDescription => ({
		index,
		name,
		fingerprint: `f${index}`,
		baseColor: [1, 1, 1],
		opacity: 1,
		metallic: 1,
		roughness: 0.2,
		emissive: [0, 0, 0],
		emissiveStrength: 1,
		clearcoat: 0,
		clearcoatRoughness: 0,
		alphaMode: 'OPAQUE',
		alphaCutoff: 0.5,
		transmission: 0,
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
	})
	const disc = source(0, 'BrakeDisc')
	const tire = source(1, 'Tires')
	const discEdit = {
		name: 'BrakeDisc',
		index: 0,
		fingerprint: 'f0',
		metallic: 0
	}
	const base = {
		sources: [disc, tire],
		edits: [discEdit],
		derived: [],
		failed: null,
		drag: null,
		highlight: null,
		hover: null,
		byFingerprint: true
	}

	it('shows an edit until the model carries it, with the rest at the source', () => {
		expect(materialPreviewPatches(base)).toEqual([
			{
				name: 'BrakeDisc',
				patch: {
					baseColor: [1, 1, 1],
					opacity: 1,
					metallic: 0,
					roughness: 0.2,
					emissive: [0, 0, 0],
					emissiveStrength: 1,
					clearcoat: 0,
					clearcoatRoughness: 0,
					// Nothing replaced: the texture the model has stays shown.
					removeTextures: []
				}
			}
		])
		expect(materialPreviewPatches({ ...base, derived: [discEdit] })).toEqual([])
	})

	it('keeps an earlier edit shown while another material is dragged', () => {
		const patches = materialPreviewPatches({
			...base,
			drag: {
				materials: [{ index: 1, name: 'Tires' }],
				patch: { roughness: 0.9 }
			}
		})
		expect(patches.map((entry) => entry.name)).toEqual(['BrakeDisc', 'Tires'])
		expect(patches[1].patch).toEqual({ roughness: 0.9 })
	})

	it('shows nothing of an edit a pass failed on', () => {
		expect(materialPreviewPatches({ ...base, failed: [discEdit] })).toEqual([])
	})

	it('shows nothing on a material it cannot tell from another', () => {
		expect(
			materialPreviewPatches({
				...base,
				sources: [disc, source(1, 'BrakeDisc')]
			})
		).toEqual([])
		expect(
			materialPreviewPatches({
				...base,
				edits: [],
				sources: [source(0, '')],
				drag: { materials: [{ index: 0, name: '' }], patch: { metallic: 0 } }
			})
		).toEqual([])
	})

	it('lights the pointed-out material over everything else it shows', () => {
		const [disc] = materialPreviewPatches({ ...base, edits: [], highlight: 0 })
		expect(disc.name).toBe('BrakeDisc')
		expect(disc.patch.emissiveStrength).toBe(0.6)
		expect(disc.patch.emissive?.[0]).toBeCloseTo(0.973, 2)
		expect(
			materialPreviewPatches({ ...base, edits: [], highlight: null })
		).toEqual([])
	})

	it('lights the material under the pointer more softly than a highlight', () => {
		const [disc] = materialPreviewPatches({ ...base, edits: [], hover: 0 })
		expect(disc.name).toBe('BrakeDisc')
		expect(disc.patch.emissiveStrength).toBe(0.25)
		expect(disc.patch.emissive?.[0]).toBeCloseTo(0.973, 2)
	})

	it('lets a pick or a pointed-at row outrank the hover', () => {
		// The same material: the highlight's strength, not the hover's.
		const [same] = materialPreviewPatches({
			...base,
			edits: [],
			highlight: 0,
			hover: 0
		})
		expect(same.patch.emissiveStrength).toBe(0.6)
		// Another one: only the highlighted material is lit.
		expect(
			materialPreviewPatches({ ...base, edits: [], highlight: 1, hover: 0 })
		).toEqual([
			{
				name: 'Tires',
				patch: expect.objectContaining({ emissiveStrength: 0.6 })
			}
		])
	})
})
