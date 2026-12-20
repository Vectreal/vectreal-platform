import { describe, expect, it } from 'vitest'

import { materialWarnings } from './material-warnings'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

const base: MaterialDescription = {
	index: 0,
	name: 'Part',
	fingerprint: 'f',
	baseColor: [0.5, 0.5, 0.5],
	opacity: 1,
	metallic: 0,
	roughness: 0.5,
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
const kinds = (
	material: MaterialDescription,
	edit?: Parameters<typeof materialWarnings>[1]
) => materialWarnings(material, edit).map((warning) => warning.kind)

const edited = (patch: object) => ({
	name: 'Part',
	index: 0,
	fingerprint: 'f',
	...patch
})
const rgb = (r: number, g: number, b: number): [number, number, number] => [
	r,
	g,
	b
]

describe('materialWarnings', () => {
	it('judges metal and roughness by their numbers once their texture is replaced', () => {
		const textured = {
			...base,
			metallic: 1,
			roughness: 1,
			textures: { ...base.textures, metallicRoughness: true }
		}
		expect(kinds(textured)).toEqual([])
		expect(
			kinds(textured, edited({ removeTextures: ['metallicRoughness'] }))
		).toEqual(['metallic-default'])
	})

	it('names the value each warning is about, so the panel can show it there', () => {
		const fieldOf = (material: MaterialDescription) =>
			materialWarnings(material, undefined).map(({ kind, field }) => [
				kind,
				field
			])
		expect(fieldOf({ ...base, metallic: 0.5, roughness: 0.5 })).toEqual([
			['metallic-partial', 'metallic']
		])
		expect(fieldOf({ ...base, metallic: 1, roughness: 1 })).toEqual([
			['metallic-default', 'metallic']
		])
		expect(fieldOf({ ...base, baseColor: rgb(0.001, 0.001, 0.001) })).toEqual([
			['albedo-dark', 'baseColor']
		])
		expect(fieldOf({ ...base, baseColor: rgb(1, 1, 1) })).toEqual([
			['albedo-bright', 'baseColor']
		])
	})

	it('flags the F40 tires and brake discs as their files describe them, with fixes that fit', () => {
		const tires = {
			...base,
			name: 'Tires',
			baseColor: rgb(0.02, 0.02, 0.02),
			metallic: 0.76
		}
		const disc = {
			...base,
			name: 'BrakeDisc',
			baseColor: rgb(0.2, 0.2, 0.2),
			metallic: 1,
			roughness: 0.13
		}
		const [tire] = materialWarnings(tires, undefined)
		expect(tire.kind).toBe('metallic-partial')
		// Dark rubber rounds to non-metal, not to a dark metal.
		expect(tire.fixes[0].patch).toEqual({ metallic: 0 })
		const [iron] = materialWarnings(disc, undefined)
		expect(iron.kind).toBe('metal-dark')
		expect(iron.fixes.map((fix) => fix.label)).toEqual([
			'Lighten it',
			'Make it non-metal'
		])
	})

	it('passes plausible materials: rough steel, chrome, gold, flake paint, glass', () => {
		const ok = [
			base,
			{ ...base, metallic: 1, roughness: 0.4, baseColor: rgb(0.9, 0.9, 0.9) },
			{ ...base, metallic: 1, roughness: 0.05, baseColor: rgb(0.9, 0.9, 0.9) },
			{ ...base, metallic: 1, roughness: 0.3, baseColor: rgb(1, 0.77, 0.34) },
			{ ...base, metallic: 0.6, clearcoat: 1, baseColor: rgb(0.5, 0, 0) },
			{
				...base,
				baseColor: rgb(1, 1, 1),
				transmission: 1,
				alphaMode: 'BLEND' as const,
				opacity: 0
			}
		]
		for (const material of ok) expect(kinds(material)).toEqual([])
	})

	it("flags glTF's defaults as no value written", () => {
		const defaulted = {
			...base,
			metallic: 1,
			roughness: 1,
			baseColor: rgb(0.8, 0.8, 0.8)
		}
		expect(kinds(defaulted)).toEqual(['metallic-default'])
	})

	it('suggests fixes that each clear their warning, and reads edits as the material now stands', () => {
		const cases = [
			{ ...base, baseColor: rgb(0.001, 0.002, 0.001) },
			{ ...base, baseColor: rgb(1, 1, 1) },
			{ ...base, metallic: 0.5 },
			{ ...base, metallic: 1, roughness: 0.01, baseColor: rgb(0.9, 0.9, 0.9) },
			{ ...base, metallic: 1, baseColor: rgb(0.1, 0.1, 0.1) },
			// Saturated: scaling alone tops out under a metal's floor.
			{ ...base, metallic: 1, baseColor: rgb(0.3, 0.02, 0.02) },
			{ ...base, metallic: 1, roughness: 1, baseColor: rgb(0.8, 0.8, 0.8) },
			// Fixes that touch one field would land these in a second warning.
			{ ...base, metallic: 1, roughness: 1, baseColor: rgb(1, 1, 1) },
			{ ...base, metallic: 1, roughness: 1, baseColor: rgb(0, 0, 0) },
			{ ...base, metallic: 0.7, roughness: 1, baseColor: rgb(0.8, 0.8, 0.8) },
			{
				...base,
				metallic: 0.7,
				roughness: 0.01,
				baseColor: rgb(0.8, 0.8, 0.8)
			},
			{ ...base, metallic: 0.3, baseColor: rgb(1, 1, 1) },
			{
				...base,
				alphaMode: 'BLEND' as const,
				opacity: 0,
				baseColor: rgb(0, 0, 0)
			},
			{ ...base, alphaMode: 'BLEND' as const, opacity: 0 },
			{ ...base, alphaMode: 'MASK' as const, opacity: 0.3 }
		]
		for (const material of cases) {
			const warnings = materialWarnings(material, undefined)
			expect(warnings.length).toBeGreaterThan(0)
			for (const warning of warnings)
				for (const fix of warning.fixes) {
					// Clears its warning, and raises none that was not there.
					const after = kinds(material, edited(fix.patch))
					const had = kinds(material)
					expect(after.every((kind) => had.includes(kind))).toBe(true)
					expect(after).not.toContain(warning.kind)
				}
		}
	})

	it('does not judge a value a texture carries', () => {
		const textured = {
			...base,
			metallic: 0.5,
			baseColor: rgb(1, 1, 1),
			textures: { ...base.textures, baseColor: true, metallicRoughness: true }
		}
		expect(kinds(textured)).toEqual([])
	})

	it('flags a material that draws nothing, whatever its texture', () => {
		const textured = {
			...base,
			textures: { ...base.textures, baseColor: true }
		}
		expect(kinds({ ...textured, alphaMode: 'BLEND', opacity: 0 })).toEqual([
			'invisible'
		])
		expect(kinds({ ...base, alphaMode: 'MASK', opacity: 0.3 })).toEqual([
			'invisible'
		])
		expect(
			kinds({ ...base, alphaMode: 'MASK', opacity: 0.3, alphaCutoff: 0.2 })
		).toEqual([])
		expect(kinds({ ...base, alphaMode: 'OPAQUE', opacity: 0 })).toEqual([])
	})

	it('judges a part exported as BLEND but solid like any solid part', () => {
		expect(
			kinds({
				...base,
				alphaMode: 'BLEND',
				opacity: 1,
				metallic: 1,
				baseColor: rgb(0.05, 0.05, 0.05)
			})
		).toEqual(['metal-dark'])
	})

	it('lifts a black metal out of too-dark when it makes it non-metal', () => {
		const black = { ...base, metallic: 1, baseColor: rgb(0, 0, 0) }
		const [warning] = materialWarnings(black, undefined)
		const nonMetal = warning.fixes.find(
			(fix) => fix.label === 'Make it non-metal'
		)
		expect(kinds(black, edited(nonMetal?.patch ?? {}))).toEqual([])
	})

	it("leaves a warning that was already there to the author's choice", () => {
		// A mirror-smooth dark metal: roughening it does not also lighten it.
		const material = {
			...base,
			metallic: 1,
			roughness: 0.01,
			baseColor: rgb(0.1, 0.1, 0.1)
		}
		const mirror = materialWarnings(material, undefined).find(
			(warning) => warning.kind === 'metal-mirror'
		)
		expect(mirror?.fixes[0].patch).toEqual({ roughness: 0.2 })
		expect(kinds(material, edited(mirror?.fixes[0].patch ?? {}))).toEqual([
			'metal-dark'
		])
	})

	it('settles a fix without undoing what it sets', () => {
		const material = {
			...base,
			metallic: 0.6,
			roughness: 1,
			baseColor: rgb(0.8, 0.8, 0.8)
		}
		const [partial] = materialWarnings(material, undefined)
		expect(partial.fixes[0]).toMatchObject({
			label: 'Make it metal',
			patch: { metallic: 1, roughness: 0.9 }
		})
		expect(kinds(material, edited(partial.fixes[0].patch))).toEqual([])
	})
})
