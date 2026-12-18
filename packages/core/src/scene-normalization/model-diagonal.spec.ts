import { Document } from '@gltf-transform/core'
import { EXTMeshGPUInstancing } from '@gltf-transform/extensions'
import {
	Box3,
	BufferAttribute,
	BufferGeometry,
	Group,
	Mesh,
	Quaternion,
	Vector3
} from 'three'
import { describe, expect, it } from 'vitest'

import { measureModelDiagonal } from './model-diagonal'

/*
  One mesh, its vertices spread unevenly, under a parent that scales it and a
  child node that rotates and moves it: the case where a tight box and three's
  box differ, built once as glTF and once as the three.js tree GLTFLoader makes.
*/
const positions = new Float32Array([
	0, 0, 0, 2, 0.1, 0, 0.3, 1, 0.2, 1, 0.5, 3, -1, 0.2, 0.4
])
const rotation = new Quaternion().setFromAxisAngle(
	new Vector3(0, 1, 1).normalize(),
	0.7
)

function asDocument(): Document {
	const document = new Document()
	const buffer = document.createBuffer()
	const position = document
		.createAccessor()
		.setType('VEC3')
		.setArray(positions)
		.setBuffer(buffer)
	const mesh = document
		.createMesh('part')
		.addPrimitive(document.createPrimitive().setAttribute('POSITION', position))
	const child = document
		.createNode('child')
		.setMesh(mesh)
		.setTranslation([3, -1, 2])
		.setRotation([rotation.x, rotation.y, rotation.z, rotation.w])
	const parent = document.createNode('parent').setScale([2.5, 2.5, 2.5])
	parent.addChild(child)
	document.getRoot().setDefaultScene(document.createScene().addChild(parent))
	return document
}

function asThree(): Group {
	const geometry = new BufferGeometry()
	geometry.setAttribute('position', new BufferAttribute(positions, 3))
	const child = new Mesh(geometry)
	child.position.set(3, -1, 2)
	child.quaternion.copy(rotation)
	const parent = new Group()
	parent.scale.setScalar(2.5)
	parent.add(child)
	const root = new Group()
	root.add(parent)
	root.updateMatrixWorld(true)
	return root
}

describe('measureModelDiagonal', () => {
	it("measures the diagonal three's Box3 measures for the loaded model", () => {
		const expected = new Box3()
			.setFromObject(asThree())
			.getSize(new Vector3())
			.length()
		const measured = measureModelDiagonal(asDocument())
		expect('diagonal' in measured && measured.diagonal).toBeCloseTo(expected, 6)
	})

	it('refuses a skinned mesh rather than measuring its stored positions', () => {
		const document = asDocument()
		const [child] = document
			.getRoot()
			.listNodes()
			.filter((node) => node.getMesh())
		child.setSkin(document.createSkin())
		expect(measureModelDiagonal(document)).toEqual({
			refused: 'node "child" is skinned'
		})
	})

	it('refuses a mesh with morph targets', () => {
		const document = asDocument()
		const [primitive] = document.getRoot().listMeshes()[0].listPrimitives()
		primitive.addTarget(document.createPrimitiveTarget())
		expect(measureModelDiagonal(document)).toEqual({
			refused: 'mesh "part" has morph targets'
		})
	})

	it('refuses an instanced mesh, which three bounds over every instance', () => {
		const document = asDocument()
		const [child] = document
			.getRoot()
			.listNodes()
			.filter((node) => node.getMesh())
		child.setExtension(
			'EXT_mesh_gpu_instancing',
			document.createExtension(EXTMeshGPUInstancing).createInstancedMesh()
		)
		expect(measureModelDiagonal(document)).toEqual({
			refused: 'node "child" is instanced'
		})
	})
})
