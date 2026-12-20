/**
 * A material edit that replaces a texture ships without its image: the
 * derive applies the edits and exports, with no texture step to prune after.
 */
import { Document, WebIO } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'

import { materialFingerprint } from '../material-overrides/material-description'
import { ModelOptimizer } from './model-optimizer'

const io = new WebIO()

const ONE_PIXEL_PNG = Uint8Array.from(
	atob(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
	),
	(c) => c.charCodeAt(0)
)

/** A disc whose metal and roughness read a texture, packed with occlusion or not. */
async function disc({ packed }: { packed: boolean }) {
	const document = new Document()
	document.createBuffer()
	const orm = document
		.createTexture('Disc_orm')
		.setImage(ONE_PIXEL_PNG)
		.setMimeType('image/png')
	const material = document
		.createMaterial('BrakeDisc')
		.setMetallicRoughnessTexture(orm)
	if (packed) material.setOcclusionTexture(orm)
	const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])
	const primitive = document
		.createPrimitive()
		.setAttribute(
			'POSITION',
			document.createAccessor().setType('VEC3').setArray(positions)
		)
		.setMaterial(material)
	document
		.createScene()
		.addChild(
			document
				.createNode()
				.setMesh(document.createMesh().addPrimitive(primitive))
		)
	return {
		bytes: await io.writeBinary(document),
		fingerprint: materialFingerprint(material)
	}
}

async function shippedImages({ packed }: { packed: boolean }) {
	const { bytes, fingerprint } = await disc({ packed })
	const optimizer = new ModelOptimizer()
	await optimizer.loadFromBuffer(bytes)
	optimizer.applyMaterialOverrides([
		{
			name: 'BrakeDisc',
			index: 0,
			fingerprint,
			removeTextures: ['metallicRoughness']
		}
	])
	const exported = await io.readBinary(await optimizer.export())
	return exported.getRoot().listTextures().length
}

describe('a replaced texture through the derive', () => {
	it('ships no image nothing reads any more', async () => {
		expect(await shippedImages({ packed: false })).toBe(0)
	})

	it('ships the packed image occlusion still reads', async () => {
		expect(await shippedImages({ packed: true })).toBe(1)
	})
})
