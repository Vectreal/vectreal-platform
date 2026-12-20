import { Document, NodeIO } from '@gltf-transform/core'
import {
	KHRMaterialsClearcoat,
	type Clearcoat
} from '@gltf-transform/extensions'
import { describe, expect, it } from 'vitest'

import { materialFingerprint } from './material-description'
import {
	applyMaterialOverrides,
	matchMaterialOverrides
} from './material-overrides'

import type { MaterialOverride } from '../types/scene-types'

/** The F40's trouble: brake discs default to metallic 1, tires near it. */
function car() {
	const document = new Document()
	const disc = document.createMaterial('BrakeDisc').setRoughnessFactor(0.13)
	const tire = document.createMaterial('Tires').setMetallicFactor(0.76)
	const paint = document
		.createMaterial('Paint')
		.setBaseColorFactor([0.8, 0, 0, 1])
	return { document, disc, tire, paint }
}

const overrideOf = (
	material: ReturnType<typeof car>['disc'],
	index: number,
	fields: Partial<MaterialOverride>
): MaterialOverride => ({
	name: material.getName(),
	index,
	fingerprint: materialFingerprint(material),
	...fields
})

describe('matchMaterialOverrides', () => {
	it('finds a material at its place by name and digest', () => {
		const { document, disc } = car()
		const override = overrideOf(disc, 0, { metallic: 0 })
		expect(matchMaterialOverrides(document, [override]).matched).toEqual([
			{ material: disc, override }
		])
	})

	it('finds a material that moved, by its unique name and digest', () => {
		const { document, tire } = car()
		const override = overrideOf(tire, 5, { metallic: 0 })
		expect(
			matchMaterialOverrides(document, [override]).matched[0].material
		).toBe(tire)
	})

	it('reports, never guesses, an edit two materials could take', () => {
		const { document, disc } = car()
		document.createMaterial('BrakeDisc').setRoughnessFactor(0.13)
		const override = overrideOf(disc, 9, { metallic: 0 })
		expect(matchMaterialOverrides(document, [override])).toEqual({
			matched: [],
			unmatched: [override]
		})
	})

	it('reports an edit whose material changed or is gone', () => {
		const { document, disc } = car()
		const changed = overrideOf(disc, 0, { fingerprint: 'other' })
		const gone = { ...overrideOf(disc, 0, {}), name: 'Spoiler' }
		expect(matchMaterialOverrides(document, [changed, gone]).unmatched).toEqual(
			[changed, gone]
		)
	})
})

describe('applyMaterialOverrides', () => {
	it('sets only the fields an override sets', () => {
		const { document, paint } = car()
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [
				overrideOf(paint, 2, { roughness: 0.3, opacity: 0.5 })
			]).matched
		)
		expect(paint.getRoughnessFactor()).toBe(0.3)
		expect(paint.getBaseColorFactor()).toEqual([0.8, 0, 0, 0.5])
		expect(paint.getMetallicFactor()).toBe(1)
	})

	it('adds a clearcoat layer and the shadow choices', () => {
		const { document, paint } = car()
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [
				overrideOf(paint, 2, {
					clearcoat: 1,
					clearcoatRoughness: 0.05,
					castShadow: false
				})
			]).matched
		)
		const layer = paint.getExtension<Clearcoat>(
			KHRMaterialsClearcoat.EXTENSION_NAME
		)
		expect(layer?.getClearcoatFactor()).toBe(1)
		expect(layer?.getClearcoatRoughnessFactor()).toBe(0.05)
		expect(paint.getExtras()).toEqual({ vectreal: { castShadow: false } })
	})

	it('changes nothing more when applied twice', () => {
		const { document, disc } = car()
		const { matched } = matchMaterialOverrides(document, [
			overrideOf(disc, 0, { metallic: 0, clearcoat: 0.5, castShadow: false })
		])
		applyMaterialOverrides(document, matched)
		const once = JSON.stringify([
			disc.getMetallicFactor(),
			disc.getExtras(),
			document.getRoot().listExtensionsUsed().length
		])
		applyMaterialOverrides(document, matched)
		expect(
			JSON.stringify([
				disc.getMetallicFactor(),
				disc.getExtras(),
				document.getRoot().listExtensionsUsed().length
			])
		).toBe(once)
	})
})

describe('the shadow choices through optimization', () => {
	it('survive dedup, flatten and join', async () => {
		const { dedup, flatten, join } = await import('@gltf-transform/functions')
		const document = new Document()
		const buffer = document.createBuffer()
		const scene = document.createScene()
		const glass = document.createMaterial('Glass')
		const twin = document.createMaterial('Glass')
		for (const material of [glass, twin]) {
			const position = document
				.createAccessor()
				.setType('VEC3')
				.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
				.setBuffer(buffer)
			const mesh = document
				.createMesh()
				.addPrimitive(
					document
						.createPrimitive()
						.setAttribute('POSITION', position)
						.setMaterial(material)
				)
			scene.addChild(
				document.createNode().addChild(document.createNode().setMesh(mesh))
			)
		}
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [
				{ ...overrideOf(glass, 0, { castShadow: false }) }
			]).matched
		)

		await document.transform(dedup(), flatten(), join())

		const materials = document.getRoot().listMaterials()
		// The edited material is not merged into its unedited twin.
		expect(materials).toHaveLength(2)
		expect(materials.map((material) => material.getExtras())).toContainEqual({
			vectreal: { castShadow: false }
		})
	})
})

describe('matchMaterialOverrides with two edits for one material', () => {
	it('reports both rather than pick one', () => {
		const { document, disc } = car()
		const first = overrideOf(disc, 0, { metallic: 0 })
		const second = overrideOf(disc, 7, { metallic: 1 })
		expect(matchMaterialOverrides(document, [first, second])).toEqual({
			matched: [],
			unmatched: [first, second]
		})
	})
})

describe('applyMaterialOverrides over extras the source already had', () => {
	it('keeps other extras and replaces a value that is not ours', () => {
		const { document, paint } = car()
		paint.setExtras({ author: 'studio', vectreal: 'legacy' })
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [
				overrideOf(paint, 2, { receiveShadow: false })
			]).matched
		)
		expect(paint.getExtras()).toEqual({
			author: 'studio',
			vectreal: { receiveShadow: false }
		})
	})
})

describe('matching on a source that already carries the edits', () => {
	it('finds an edited material by name and place, not by its digest', () => {
		const { document, disc } = car()
		const override = overrideOf(disc, 0, { metallic: 0 })
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [override]).matched
		)
		// Edited, the material no longer digests as it did.
		expect(matchMaterialOverrides(document, [override]).unmatched).toEqual([
			override
		])
		expect(
			matchMaterialOverrides(document, [override], { byFingerprint: false })
				.matched[0].material
		).toBe(disc)
	})
})

describe('an edit made with no digest', () => {
	it('finds the original material by its unique name, wherever it was made', () => {
		const { document, disc } = car()
		const override = {
			...overrideOf(disc, 1, { metallic: 0 }),
			fingerprint: ''
		}
		expect(
			matchMaterialOverrides(document, [override]).matched[0].material
		).toBe(disc)
	})

	it('never takes a material by its place when the name repeats', () => {
		const { document, disc } = car()
		document.createMaterial('BrakeDisc')
		const atPlace = { ...overrideOf(disc, 0, { metallic: 0 }), fingerprint: '' }
		const atTwin = { ...atPlace, index: 2, roughness: 1 }
		expect(matchMaterialOverrides(document, [atPlace]).unmatched).toEqual([
			atPlace
		])
		expect(matchMaterialOverrides(document, [atPlace, atTwin]).matched).toEqual(
			[]
		)
	})
})

describe('matching by name alone', () => {
	it('never takes the material at the old place for a repeated name', () => {
		const { document, disc } = car()
		const twin = document.createMaterial('BrakeDisc')
		const override = overrideOf(disc, 0, { metallic: 0 })
		expect(
			matchMaterialOverrides(document, [override], { byFingerprint: false })
		).toEqual({ matched: [], unmatched: [override] })
		twin.dispose()
		expect(
			matchMaterialOverrides(document, [override], { byFingerprint: false })
				.matched[0].material
		).toBe(disc)
	})
})

describe('applyMaterialOverrides removing a texture', () => {
	/** A disc whose metal and roughness texture is its own, or packed with occlusion. */
	function textured({ packed = false, shared = false } = {}) {
		const { document, disc, tire } = car()
		document.createBuffer()
		const orm = document
			.createTexture('Disc_orm')
			.setImage(new Uint8Array([1, 2, 3]))
			.setMimeType('image/png')
		disc.setMetallicRoughnessTexture(orm)
		if (packed) disc.setOcclusionTexture(orm)
		if (shared) tire.setMetallicRoughnessTexture(orm)
		return { document, disc, orm }
	}
	const images = async (document: Document) =>
		(
			await new NodeIO()
				.registerExtensions([KHRMaterialsClearcoat])
				.writeJSON(document)
		).json.images?.length ?? 0
	const removeFrom = (
		document: Document,
		disc: ReturnType<typeof car>['disc']
	) =>
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [
				overrideOf(disc, 0, { removeTextures: ['metallicRoughness'] })
			]).matched
		)

	it('empties the slot, and ships no image nothing else reads', async () => {
		const { document, disc } = textured()
		removeFrom(document, disc)
		expect(disc.getMetallicRoughnessTexture()).toBeNull()
		expect(document.getRoot().listTextures()).toEqual([])
		expect(await images(document)).toBe(0)
	})

	it('keeps a packed image occlusion still reads', async () => {
		const { document, disc, orm } = textured({ packed: true })
		removeFrom(document, disc)
		expect(disc.getMetallicRoughnessTexture()).toBeNull()
		expect(disc.getOcclusionTexture()).toBe(orm)
		expect(await images(document)).toBe(1)
	})

	it("keeps an image another material's slot reads", async () => {
		const { document, disc, orm } = textured({ shared: true })
		removeFrom(document, disc)
		expect(document.getRoot().listTextures()).toEqual([orm])
	})

	it('keeps an image a clearcoat layer still reads', async () => {
		const { document, disc, orm } = textured()
		const layer = document
			.createExtension(KHRMaterialsClearcoat)
			.createClearcoat()
			.setClearcoatRoughnessTexture(orm)
		disc.setExtension(KHRMaterialsClearcoat.EXTENSION_NAME, layer)
		removeFrom(document, disc)
		expect(document.getRoot().listTextures()).toEqual([orm])
		expect(await images(document)).toBe(1)
	})

	it('keeps the texture without a removal', async () => {
		const { document, disc, orm } = textured()
		applyMaterialOverrides(
			document,
			matchMaterialOverrides(document, [overrideOf(disc, 0, { metallic: 0 })])
				.matched
		)
		expect(disc.getMetallicRoughnessTexture()).toBe(orm)
		expect(await images(document)).toBe(1)
	})
})
