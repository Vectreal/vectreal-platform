import { Document, NodeIO } from '@gltf-transform/core'
import { KHRDracoMeshCompression } from '@gltf-transform/extensions'
import draco3d from 'draco3d'
import { describe, expect, it } from 'vitest'

import { measureModelDiagonal } from '../scene-normalization/model-diagonal'
import { createNodeModelReader } from './index'

async function dracoGlb(): Promise<Uint8Array> {
	const document = new Document()
	const buffer = document.createBuffer()
	const position = document
		.createAccessor()
		.setType('VEC3')
		.setArray(new Float32Array([0, 0, 0, 3, 0, 0, 0, 4, 0, 3, 4, 0]))
		.setBuffer(buffer)
	const indices = document
		.createAccessor()
		.setType('SCALAR')
		.setArray(new Uint16Array([0, 1, 2, 1, 3, 2]))
		.setBuffer(buffer)
	const mesh = document
		.createMesh()
		.addPrimitive(
			document
				.createPrimitive()
				.setAttribute('POSITION', position)
				.setIndices(indices)
		)
	document
		.getRoot()
		.setDefaultScene(
			document.createScene().addChild(document.createNode().setMesh(mesh))
		)
	document
		.createExtension(KHRDracoMeshCompression)
		.setRequired(true)
		.setEncoderOptions({})
	return new NodeIO()
		.registerExtensions([KHRDracoMeshCompression])
		.registerDependencies({
			'draco3d.encoder': await draco3d.createEncoderModule()
		})
		.writeBinary(document)
}

describe('createNodeModelReader', () => {
	it('decodes Draco geometry, so a compressed model can be measured', async () => {
		const reader = await createNodeModelReader()
		const document = await reader.readGlb(await dracoGlb())
		const measured = measureModelDiagonal(document)
		expect('diagonal' in measured && measured.diagonal).toBeCloseTo(5, 2)
	})
})
