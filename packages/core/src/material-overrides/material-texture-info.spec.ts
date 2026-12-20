import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Document, WebIO } from '@gltf-transform/core'
import {
	EXTTextureWebP,
	KHRMaterialsClearcoat,
	KHRTextureBasisu,
	KHRTextureTransform
} from '@gltf-transform/extensions'
import { describe, expect, it } from 'vitest'

import { readGlbJson } from '../model-loader/glb-extensions'
import { describeMaterials } from './material-description'
import { describeGlbMaterials } from './material-glb-description'
import { readGlbImage } from './material-glb-image'
import {
	describeDocumentTextures,
	describeGlbTextures
} from './material-texture-info'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 5])
const KTX2 = new Uint8Array([0xab, 0x4b, 0x54, 0x58, 6, 7, 8, 9])

/**
 * A car whose paint reads a PNG color texture and a packed occlusion and
 * metal/roughness image, whose decal reads a WebP on its second UV set and a
 * clearcoat texture, and whose tire reads a KTX2 (basisu), as core writes
 * when it compresses textures.
 */
function texturedCar() {
	const document = new Document()
	const buffer = document.createBuffer()
	document.createExtension(EXTTextureWebP).setRequired(true)
	document.createExtension(KHRTextureBasisu).setRequired(true)
	const clearcoats = document.createExtension(KHRMaterialsClearcoat)

	const color = document
		.createTexture('Paint_baseColor')
		.setImage(PNG)
		.setMimeType('image/png')
	const orm = document
		.createTexture('Paint_orm')
		.setImage(PNG.slice().reverse())
		.setMimeType('image/png')
	const decal = document
		.createTexture('Decal')
		.setImage(WEBP)
		.setMimeType('image/webp')
	const tire = document
		.createTexture('')
		.setImage(KTX2)
		.setMimeType('image/ktx2')

	const paint = document
		.createMaterial('Paint')
		.setBaseColorTexture(color)
		.setMetallicRoughnessTexture(orm)
		.setOcclusionTexture(orm)
	const sticker = document.createMaterial('Decal').setBaseColorTexture(decal)
	sticker.getBaseColorTextureInfo()?.setTexCoord(1)
	sticker.setExtension(
		KHRMaterialsClearcoat.EXTENSION_NAME,
		clearcoats.createClearcoat().setClearcoatFactor(1).setClearcoatTexture(orm)
	)
	const rubber = document.createMaterial('Tire').setBaseColorTexture(tire)
	// The tread's normal map samples UV 2 by its transform, not its own set.
	rubber.setNormalTexture(color)
	rubber
		.getNormalTextureInfo()
		?.setExtension(
			KHRTextureTransform.EXTENSION_NAME,
			document
				.createExtension(KHRTextureTransform)
				.createTransform()
				.setTexCoord(2)
		)
	const plain = document.createMaterial('Plain')

	const position = document
		.createAccessor()
		.setType('VEC3')
		.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
		.setBuffer(buffer)
	const mesh = document.createMesh()
	for (const material of [paint, sticker, rubber, plain]) {
		mesh.addPrimitive(
			document
				.createPrimitive()
				.setAttribute('POSITION', position)
				.setMaterial(material)
		)
	}
	document.createScene().addChild(document.createNode().setMesh(mesh))
	return document
}

/** A GLB of `json` and an optional binary chunk, written by hand. */
function glb(json: object, bin?: Uint8Array) {
	const text = new TextEncoder().encode(JSON.stringify(json))
	const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20)
	padded.set(text)
	const length = 20 + padded.length + (bin ? 8 + bin.length : 0)
	const bytes = new Uint8Array(length)
	const view = new DataView(bytes.buffer)
	view.setUint32(0, 0x46546c67, true)
	view.setUint32(4, 2, true)
	view.setUint32(8, length, true)
	view.setUint32(12, padded.length, true)
	view.setUint32(16, 0x4e4f534a, true)
	bytes.set(padded, 20)
	if (bin) {
		view.setUint32(20 + padded.length, bin.length, true)
		view.setUint32(24 + padded.length, 0x004e4942, true)
		bytes.set(bin, 28 + padded.length)
	}
	return bytes
}

const io = () =>
	new WebIO().registerExtensions([
		EXTTextureWebP,
		KHRTextureBasisu,
		KHRMaterialsClearcoat,
		KHRTextureTransform
	])

describe('describeGlbTextures', () => {
	it('names the image each slot reads as a whole parse does', async () => {
		const document = texturedCar()
		const bytes = await io().writeBinary(document)

		expect(describeGlbTextures(bytes)).toEqual(
			describeDocumentTextures(document)
		)
		// And as a document read back from those bytes does.
		expect(describeGlbTextures(bytes)).toEqual(
			describeDocumentTextures(await io().readBinary(bytes))
		)
	})

	it('finds a WebP and a basisu image through their extensions', async () => {
		const bytes = await io().writeBinary(texturedCar())
		const json = readGlbJson(bytes) as {
			textures: Array<{ source?: number; extensions?: object }>
		}
		// The extensions hold the only pointer to these images.
		expect(
			json.textures
				.filter((texture) => texture.extensions)
				.map(({ source, extensions }) => ({ source, extensions }))
		).toEqual([
			{ source: undefined, extensions: { EXT_texture_webp: { source: 2 } } },
			{ source: undefined, extensions: { KHR_texture_basisu: { source: 3 } } }
		])

		const [, decal, tire] = describeGlbTextures(bytes)
		expect(decal.baseColor).toEqual({
			image: 2,
			texCoord: 1,
			mimeType: 'image/webp',
			name: 'Decal'
		})
		expect(tire.baseColor).toEqual({
			image: 3,
			texCoord: 0,
			mimeType: 'image/ktx2',
			name: 'Image 4'
		})
	})

	it("reads the UV set a texture transform names over the slot's own", async () => {
		const [, , tire] = describeGlbTextures(
			await io().writeBinary(texturedCar())
		)
		expect(tire.normal).toMatchObject({ image: 0, texCoord: 2 })
	})

	it('takes no name from a data uri, only its format', () => {
		const json = {
			asset: { version: '2.0' },
			materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
			textures: [{ source: 0 }],
			images: [{ uri: 'data:image/png;base64,iVBORw0KGgo/AAAA/BBBB' }]
		}
		expect(describeGlbTextures(glb(json))[0].baseColor).toEqual({
			image: 0,
			texCoord: 0,
			mimeType: 'image/png',
			name: 'Image 1'
		})
	})

	it('names one packed image for every slot that reads it', async () => {
		const [paint, decal, , plain] = describeGlbTextures(
			await io().writeBinary(texturedCar())
		)
		expect(paint.occlusion?.image).toBe(1)
		expect(paint.metallicRoughness?.image).toBe(1)
		expect(decal.clearcoat?.image).toBe(1)
		expect(Object.keys(paint).sort()).toEqual([
			'baseColor',
			'metallicRoughness',
			'occlusion'
		])
		expect(plain).toEqual({})
	})

	it('reads nothing from bytes that are not a GLB', () => {
		expect(describeGlbTextures(new Uint8Array([1, 2, 3]))).toEqual([])
	})

	it('leaves the material digests as they were', async () => {
		const document = texturedCar()
		const bytes = await io().writeBinary(document)
		// Pinned: a digest that moved would lose every edit saved against it.
		expect(
			describeGlbMaterials(bytes).map(({ name, fingerprint }) => [
				name,
				fingerprint
			])
		).toEqual(
			describeMaterials(document).map(({ name, fingerprint }) => [
				name,
				fingerprint
			])
		)
		expect(describeMaterials(document).map((m) => m.fingerprint)).toEqual([
			'd61690d3',
			'7609a79f',
			'f30bf520',
			'c2a2ff4a'
		])
	})
})

describe('readGlbImage', () => {
	it('returns the stored bytes of each image, by its place', async () => {
		const bytes = await io().writeBinary(texturedCar())
		expect(readGlbImage(bytes, 0)).toEqual({
			bytes: PNG,
			mimeType: 'image/png'
		})
		expect(readGlbImage(bytes, 2)).toEqual({
			bytes: WEBP,
			mimeType: 'image/webp'
		})
		expect(readGlbImage(bytes, 3)).toEqual({
			bytes: KTX2,
			mimeType: 'image/ktx2'
		})
	})

	it('returns nothing for an image outside the binary chunk', () => {
		const view = (bufferView: object) =>
			glb(
				{
					asset: { version: '2.0' },
					images: [{ bufferView: 0, mimeType: 'image/png' }],
					bufferViews: [{ buffer: 0, ...bufferView }]
				},
				new Uint8Array(8)
			)
		expect(readGlbImage(view({ byteLength: 8 }), 0)?.bytes).toHaveLength(8)
		expect(readGlbImage(view({ byteLength: 64 }), 0)).toBeNull()
		expect(readGlbImage(view({ byteOffset: -4, byteLength: 4 }), 0)).toBeNull()
		// A binary chunk that claims more than the file holds.
		const cut = view({ byteLength: 8 })
		expect(readGlbImage(cut.subarray(0, cut.length - 4), 0)).toBeNull()
	})

	it('returns nothing for an image it does not hold', async () => {
		const bytes = await io().writeBinary(texturedCar())
		expect(readGlbImage(bytes, 9)).toBeNull()
		expect(readGlbImage(new Uint8Array([1, 2, 3]), 0)).toBeNull()
	})
})

describe('the texture readers', () => {
	it("are not on the package root's import graph, which is at its first-load budget", () => {
		const src = join(import.meta.dirname, '..')
		const root = readFileSync(join(src, 'index.ts'), 'utf8')
		// The root takes its material functions from their modules, not from
		// the subpath's barrel, which offers these readers too.
		expect(root).not.toMatch(/from '\.\/material-overrides'/)
		const reached = [
			...root.matchAll(/from '\.\/(material-overrides\/[\w-]+)'/g)
		].map(([, path]) => path)
		expect(reached.sort()).toEqual([
			'material-overrides/material-description',
			'material-overrides/material-extras',
			'material-overrides/material-overrides'
		])
		for (const path of reached) {
			expect(readFileSync(join(src, `${path}.ts`), 'utf8')).not.toMatch(
				/material-texture-info|material-glb-image|material-overrides'/
			)
		}
	})
})
