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

describe('materialWarnings', () => {
	it('flags the F40 tires and brake discs as their files describe them', () => {
		const tires = {
			...base,
			name: 'Tires',
			baseColor: [0.02, 0.02, 0.02] as [number, number, number],
			metallic: 0.76
		}
		const disc = {
			...base,
			name: 'BrakeDisc',
			baseColor: [0.2, 0.2, 0.2] as [number, number, number],
			metallic: 1,
			roughness: 0.13
		}
		expect(kinds(tires)).toContain('metallic-partial')
		expect(kinds(disc)).toEqual(['metal-mirror', 'metal-dark'])
	})

	it('passes a plausible material', () => {
		expect(kinds(base)).toEqual([])
		expect(
			kinds({
				...base,
				metallic: 1,
				roughness: 0.4,
				baseColor: [0.9, 0.9, 0.9]
			})
		).toEqual([])
	})

	it("flags glTF's defaults as no value written, until the author sets one", () => {
		const defaulted = {
			...base,
			metallic: 1,
			roughness: 1,
			baseColor: [0.8, 0.8, 0.8] as [number, number, number]
		}
		expect(kinds(defaulted)).toEqual(['metallic-default'])
		expect(
			kinds(defaulted, {
				name: 'Part',
				index: 0,
				fingerprint: 'f',
				metallic: 1
			})
		).toEqual([])
	})

	it('suggests a fix that clears the warning, and reads edits as the material now stands', () => {
		const dark = {
			...base,
			baseColor: [0.001, 0.002, 0.001] as [number, number, number]
		}
		const [warning] = materialWarnings(dark, undefined)
		expect(warning.kind).toBe('albedo-dark')
		expect(
			kinds(dark, { name: 'Part', index: 0, fingerprint: 'f', ...warning.fix })
		).toEqual([])
		const bright = { ...base, baseColor: [1, 1, 1] as [number, number, number] }
		expect(kinds(bright)).toEqual(['albedo-bright'])
		const [tooBright] = materialWarnings(bright, undefined)
		expect(
			kinds(bright, {
				name: 'Part',
				index: 0,
				fingerprint: 'f',
				...tooBright.fix
			})
		).toEqual([])
		// Every fix clears its own warning.
		for (const material of [
			{ ...base, metallic: 0.5 },
			{
				...base,
				metallic: 1,
				roughness: 0.05,
				baseColor: [0.9, 0.9, 0.9] as [number, number, number]
			},
			{
				...base,
				metallic: 1,
				baseColor: [0.1, 0.1, 0.1] as [number, number, number]
			},
			{ ...base, alphaMode: 'BLEND' as const, opacity: 0 }
		]) {
			const [first] = materialWarnings(material, undefined)
			expect(
				kinds(material, {
					name: 'Part',
					index: 0,
					fingerprint: 'f',
					...first.fix
				})
			).not.toContain(first.kind)
		}
	})

	it('does not judge a value a texture carries', () => {
		const textured = {
			...base,
			metallic: 0.5,
			baseColor: [1, 1, 1] as [number, number, number],
			textures: { ...base.textures, baseColor: true, metallicRoughness: true }
		}
		expect(kinds(textured)).toEqual([])
	})

	it('flags a transparent material that draws nothing', () => {
		expect(kinds({ ...base, alphaMode: 'BLEND', opacity: 0 })).toEqual([
			'invisible'
		])
		expect(kinds({ ...base, alphaMode: 'OPAQUE', opacity: 0 })).toEqual([])
	})
})
