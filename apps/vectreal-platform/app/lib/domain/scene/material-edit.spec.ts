import { describe, expect, it } from 'vitest'

import {
	canEditMaterial,
	describeMaterialEdit,
	editedFields,
	MATERIAL_PRESETS,
	matchingPreset,
	materialEditsBySource,
	presetPatch,
	withMaterialEdit,
	type MaterialPatch
} from './material-edit'

import type { MaterialOverride } from '@vctrl/core'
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
}
const tire: MaterialDescription = {
	...disc,
	index: 1,
	name: 'Tires',
	fingerprint: 'b2'
}

/** An edit as the panel makes it: on the edit the pass finds for the material. */
const editing = (
	edits: MaterialOverride[],
	material: MaterialDescription,
	patch: MaterialPatch,
	{ byFingerprint = true, sources = [disc, tire] } = {}
) =>
	withMaterialEdit(edits, material, patch, {
		existing: materialEditsBySource(sources, edits, byFingerprint)[
			sources.indexOf(material)
		]?.edit,
		byFingerprint
	})

describe('materialEditsBySource', () => {
	it('finds an edit where the pass finds it, by name on a saved source', () => {
		const saved = [
			{ name: 'BrakeDisc', index: 3, fingerprint: 'zz', metallic: 0 }
		]
		expect(materialEditsBySource([disc, tire], saved, false)[0]).toEqual({
			edit: saved[0],
			contested: false
		})
		// The original digests differently: not its edit, and not contested,
		// since the stale edit could not have been made on it.
		expect(materialEditsBySource([disc, tire], saved, true)[0]).toEqual({
			edit: undefined,
			contested: false
		})
	})

	it('shows no edit on a material the pass cannot tell apart', () => {
		const twin = { ...disc, index: 1, fingerprint: 'a1' }
		const noDigest = [
			{ name: 'BrakeDisc', index: 0, fingerprint: '', metallic: 0 }
		]
		expect(materialEditsBySource([disc, twin], noDigest, true)).toEqual([
			{ edit: undefined, contested: true },
			{ edit: undefined, contested: true }
		])
		const claims = [
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0 },
			{ name: 'BrakeDisc', index: 0, fingerprint: '', roughness: 1 }
		]
		expect(materialEditsBySource([disc, tire], claims, true)[0]).toEqual({
			edit: undefined,
			contested: true
		})
	})

	it('refuses a first edit by a name that does not tell the material apart', () => {
		const twin = { ...disc, index: 1, fingerprint: 'b9' }
		expect(canEditMaterial([disc, twin], disc, true)).toBe(true)
		expect(canEditMaterial([disc, twin], disc, false)).toBe(false)
		expect(canEditMaterial([disc, tire], disc, false)).toBe(true)
	})
})

describe('withMaterialEdit', () => {
	it('records no digest for an edit made on a source carrying edits', () => {
		expect(
			editing([], disc, { roughness: 0.5 }, { byFingerprint: false })
		).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: '', roughness: 0.5 }
		])
	})

	it('adds to the edit the pass finds, even at another place', () => {
		const saved = [
			{ name: 'BrakeDisc', index: 3, fingerprint: '', metallic: 0 }
		]
		expect(editing(saved, disc, { roughness: 0.5 })).toEqual([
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
		expect(
			editing([], glass, { castShadow: true }, { sources: [glass] })
		).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', castShadow: true }
		])
	})

	it('records the material on its first edit', () => {
		expect(editing([], disc, { metallic: 0 })).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0 }
		])
	})

	it('drops a field set back to the source, and an edit left empty', () => {
		const edited = editing([], disc, { metallic: 0, roughness: 0.5 })
		const back = editing(edited, disc, { metallic: 1 })
		expect(editedFields(back[0])).toEqual(['roughness'])
		expect(editing(back, disc, { roughness: 0.13 })).toEqual([])
	})

	it('keeps other materials and their order', () => {
		const edits = editing(editing([], disc, { metallic: 0 }), tire, {
			metallic: 0
		})
		expect(editing(edits, disc, { roughness: 0.4 }).map((e) => e.name)).toEqual(
			['BrakeDisc', 'Tires']
		)
	})

	it('treats shadows as on until a material says otherwise', () => {
		expect(editing([], disc, { castShadow: true })).toEqual([])
		expect(editing([], disc, { castShadow: false })[0].castShadow).toBe(false)
	})
})

describe('describeMaterialEdit', () => {
	const one = editing([], disc, { metallic: 0 })

	it('names the field and the material of a one-field change', () => {
		expect(
			describeMaterialEdit(one, editing(one, disc, { roughness: 0.6 }))
		).toBe('Roughness, BrakeDisc')
		expect(describeMaterialEdit([], one)).toBe('Metallic, BrakeDisc')
	})

	it('names the material when several of its fields changed', () => {
		expect(describeMaterialEdit(one, [])).toBe('Metallic, BrakeDisc')
		expect(
			describeMaterialEdit(
				one,
				editing(one, disc, { roughness: 0.6, clearcoat: 1 })
			)
		).toBe('BrakeDisc')
	})

	it('says Materials when more than one material changed', () => {
		expect(describeMaterialEdit([], editing(one, tire, { metallic: 0 }))).toBe(
			'Materials'
		)
	})
})

describe('matchingPreset', () => {
	const preset = (id: string) =>
		MATERIAL_PRESETS.find((each) => each.id === id)!
	/** The disc with `patch` made on it as the panel makes it. */
	const editOf = (patch: MaterialPatch) =>
		editing([], disc, patch, { sources: [disc] })[0]

	it('names the preset a material was set to', () => {
		const edit = editOf(preset('car-paint').patch)
		expect(matchingPreset(disc, edit)?.id).toBe('car-paint')
	})

	it('ignores whether the texture was kept', () => {
		const edit = editOf(presetPatch(preset('rubber'), { keptOriginal: true }))
		expect(matchingPreset(disc, edit)?.id).toBe('rubber')
	})

	it('names none once a value the preset sets is changed', () => {
		const edit = editOf({ ...preset('rubber').patch, roughness: 0.5 })
		expect(matchingPreset(disc, edit)).toBeUndefined()
	})

	it('names none once a value the preset hands back is changed', () => {
		// Rubber hands clearcoat roughness back to the model's.
		const edit = editOf({ ...preset('rubber').patch, clearcoatRoughness: 0.5 })
		expect(matchingPreset(disc, edit)).toBeUndefined()
	})

	it("names a preset a material's own values already are", () => {
		const plastic = { ...disc, metallic: 0, roughness: 0.4 }
		expect(matchingPreset(plastic, undefined)?.id).toBe('plastic')
		expect(matchingPreset(disc, undefined)).toBeUndefined()
	})
})
