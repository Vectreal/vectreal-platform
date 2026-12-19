import { Document, WebIO } from '@gltf-transform/core'
import {
	KHRMaterialsClearcoat,
	KHRMaterialsEmissiveStrength,
	KHRMaterialsTransmission
} from '@gltf-transform/extensions'
import { describe, expect, it } from 'vitest'

import { describeMaterials, materialFingerprint } from './material-description'
import { describeGlbMaterials } from './material-glb-description'

/** A brake disc, a lacquered paint and a material with every default. */
function car() {
	const document = new Document()
	const buffer = document.createBuffer()
	const disc = document
		.createMaterial('BrakeDisc')
		.setRoughnessFactor(0.13)
		.setBaseColorFactor([0.2, 0.2, 0.2, 1])
	const paint = document
		.createMaterial('Paint')
		.setBaseColorFactor([0.8, 0, 0, 0.5])
		.setAlphaMode('BLEND')
		.setDoubleSided(true)
		.setEmissiveFactor([0.1, 0, 0])
	const clearcoat = document.createExtension(KHRMaterialsClearcoat)
	paint.setExtension(
		KHRMaterialsClearcoat.EXTENSION_NAME,
		clearcoat
			.createClearcoat()
			.setClearcoatFactor(1)
			.setClearcoatRoughnessFactor(0.05)
	)
	const strength = document.createExtension(KHRMaterialsEmissiveStrength)
	paint.setExtension(
		KHRMaterialsEmissiveStrength.EXTENSION_NAME,
		strength.createEmissiveStrength().setEmissiveStrength(3)
	)
	const texture = document
		.createTexture('albedo')
		.setImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
		.setMimeType('image/png')
	disc.setBaseColorTexture(texture)
	const glass = document
		.createMaterial('Glass')
		.setAlphaMode('MASK')
		.setAlphaCutoff(0.3)
	glass.setExtension(
		KHRMaterialsTransmission.EXTENSION_NAME,
		document
			.createExtension(KHRMaterialsTransmission)
			.createTransmission()
			.setTransmissionFactor(0.9)
	)
	document.createMaterial('').setExtras({ vectreal: { castShadow: false } })
	const position = document
		.createAccessor()
		.setType('VEC3')
		.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
		.setBuffer(buffer)
	document
		.createScene()
		.addChild(
			document
				.createNode()
				.setMesh(
					document
						.createMesh()
						.addPrimitive(
							document
								.createPrimitive()
								.setAttribute('POSITION', position)
								.setMaterial(disc)
						)
				)
		)
	return { document, disc, paint }
}

describe('describeGlbMaterials', () => {
	it('reads from the JSON chunk what a whole parse reads', async () => {
		const { document } = car()
		const bytes = await new WebIO()
			.registerExtensions([
				KHRMaterialsClearcoat,
				KHRMaterialsEmissiveStrength,
				KHRMaterialsTransmission
			])
			.writeBinary(document)

		expect(describeGlbMaterials(bytes)).toEqual(describeMaterials(document))
		expect(describeMaterials(document)[2]).toMatchObject({
			name: 'Glass',
			alphaCutoff: 0.3,
			transmission: 0.9
		})
	})

	it('fills in the glTF defaults and the textures a slot carries', () => {
		const [disc, paint, , plain] = describeMaterials(car().document)
		expect(disc).toMatchObject({
			name: 'BrakeDisc',
			metallic: 1,
			roughness: 0.13,
			textures: { baseColor: true, normal: false }
		})
		expect(paint).toMatchObject({
			opacity: 0.5,
			alphaMode: 'BLEND',
			clearcoat: 1,
			clearcoatRoughness: 0.05,
			emissiveStrength: 3
		})
		expect(plain).toMatchObject({
			castShadow: false,
			receiveShadow: true,
			index: 3,
			name: '',
			alphaCutoff: 0.5,
			transmission: 0,
			baseColor: [1, 1, 1],
			opacity: 1,
			emissiveStrength: 1,
			clearcoat: 0,
			doubleSided: false
		})
	})

	it('reads nothing from bytes that are not a GLB', () => {
		expect(describeGlbMaterials(new Uint8Array([1, 2, 3]))).toEqual([])
	})
})

describe('materialFingerprint', () => {
	it('is the digest the description carries', () => {
		const { document, disc } = car()
		expect(materialFingerprint(disc)).toBe(
			describeMaterials(document)[0].fingerprint
		)
	})

	it('changes with what the material looks like', () => {
		const { disc } = car()
		const before = materialFingerprint(disc)
		disc.setMetallicFactor(0)
		expect(materialFingerprint(disc)).not.toBe(before)
	})
})
