import { Document } from '@gltf-transform/core'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import { describe, expect, it } from 'vitest'

import { describeMaterials } from '../material-overrides/material-description'
import { applyMaterialOverrides } from '../material-overrides/material-overrides'
import { finishInputSignature, rewriteFinishMaterials } from './finish-input'

import type { MaterialOverride } from '../types/scene-types'

function model({
	translation = [0, 0, 0] as [number, number, number],
	names = ['Paint', 'Rubber']
} = {}) {
	const document = new Document()
	const vec = (type: 'VEC2' | 'VEC3', values: number[]) =>
		document.createAccessor().setType(type).setArray(new Float32Array(values))
	const scene = document.createScene()
	names.forEach((name, i) => {
		const primitive = document
			.createPrimitive()
			.setAttribute('POSITION', vec('VEC3', [i, 0, 0, i + 1, 0, 0, i, 1, 0]))
			.setAttribute('NORMAL', vec('VEC3', [0, 0, 1, 0, 0, 1, 0, 0, 1]))
			.setAttribute('TEXCOORD_0', vec('VEC2', [0, 0, 1, 0, 0, 1]))
			.setMaterial(document.createMaterial(name))
		scene.addChild(
			document
				.createNode()
				.setTranslation(translation)
				.setMesh(document.createMesh().addPrimitive(primitive))
		)
	})
	return document
}

/** The model with `edit` put on its first material, as a derive would. */
function edited(
	edit: Omit<MaterialOverride, 'name' | 'index' | 'fingerprint'>
) {
	const document = model()
	const [material] = document.getRoot().listMaterials()
	applyMaterialOverrides(document, [
		{
			material,
			override: { name: 'Paint', index: 0, fingerprint: '', ...edit }
		}
	])
	return document
}

const both = { occlusion: true, lights: true }
const signatureOf = (document: Document) =>
	finishInputSignature(document, undefined, both)

describe('finishInputSignature', () => {
	it('keeps its value through an edit no bake reads', async () => {
		const base = await signatureOf(model())
		for (const edit of [
			{ baseColor: [1, 0, 0] as [number, number, number] },
			{ metallic: 0, roughness: 0.2 },
			{ clearcoat: 1, clearcoatRoughness: 0.05 },
			{ emissive: [1, 1, 0] as [number, number, number], emissiveStrength: 4 },
			{ castShadow: true, receiveShadow: true }
		]) {
			expect(await signatureOf(edited(edit))).toBe(base)
		}
	})

	it('changes when the model moves, or a part turns see-through', async () => {
		const base = await signatureOf(model())
		expect(await signatureOf(model({ translation: [0, 1, 0] }))).not.toBe(base)
		expect(
			await signatureOf(edited({ alphaMode: 'BLEND', opacity: 0.3 }))
		).not.toBe(base)
	})

	it('changes when a part stops casting or receiving shadows, which the bakes honor', async () => {
		const base = await signatureOf(model())
		const castOff = await signatureOf(edited({ castShadow: false }))
		const receiveOff = await signatureOf(edited({ receiveShadow: false }))
		expect(castOff).not.toBe(base)
		expect(receiveOff).not.toBe(base)
		expect(receiveOff).not.toBe(castOff)
	})

	it('changes when a texture the finish ships changes, though no bake reads it', async () => {
		const textured = (image: number) => {
			const document = model()
			const [paint] = document.getRoot().listMaterials()
			paint.setNormalTexture(
				document
					.createTexture()
					.setImage(new Uint8Array([image]))
					.setMimeType('image/png')
			)
			return document
		}
		const base = await signatureOf(textured(1))
		expect(await signatureOf(textured(1))).toBe(base)
		expect(await signatureOf(textured(2))).not.toBe(base)
	})

	it('names only the bakes the finish holds', async () => {
		const occlusionOnly = await finishInputSignature(model(), undefined, {
			occlusion: true,
			lights: false
		})
		expect(occlusionOnly).not.toBe(await signatureOf(model()))
	})
})

describe('rewriteFinishMaterials', () => {
	it("puts the model's new values on the finish and keeps what the bake wrote", () => {
		const finish = model()
		const [paint] = finish.getRoot().listMaterials()
		const occlusion = finish.createTexture('baked')
		paint.setOcclusionTexture(occlusion)

		const from = edited({ metallic: 0, roughness: 0.3, clearcoat: 1 })
		expect(rewriteFinishMaterials(finish, from)).toBe(true)

		expect(paint.getMetallicFactor()).toBe(0)
		expect(paint.getRoughnessFactor()).toBe(0.3)
		expect(describeMaterials(finish)[0].clearcoat).toBe(1)
		expect(paint.getOcclusionTexture()).toBe(occlusion)
	})

	it('writes only what differs, adding no extension a value does not need', () => {
		const finish = model()
		expect(rewriteFinishMaterials(finish, edited({ metallic: 0 }))).toBe(true)
		const [, rubber] = finish.getRoot().listMaterials()
		expect(rubber.getExtension(KHRMaterialsClearcoat.EXTENSION_NAME)).toBeNull()
		expect(rubber.getMetallicFactor()).toBe(1)
	})

	it('refuses, changing nothing, when the materials are not the same list', () => {
		const finish = model({ names: ['Paint'] })
		expect(rewriteFinishMaterials(finish, edited({ metallic: 0 }))).toBe(false)
		expect(finish.getRoot().listMaterials()[0].getMetallicFactor()).toBe(1)
		expect(
			rewriteFinishMaterials(model({ names: ['Paint', 'Tire'] }), model())
		).toBe(false)
	})
})
