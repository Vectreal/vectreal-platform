import { Document, Primitive, WebIO } from '@gltf-transform/core'
import {
	EXTMeshGPUInstancing,
	KHRMaterialsTransmission
} from '@gltf-transform/extensions'
import { Mesh, type Material } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'

import { materialShadows } from '../material-overrides/material-extras'
import {
	castsOcclusion,
	isGlass,
	planOcclusionBake,
	receivesOcclusion
} from './plan'

/*
  A flat grid of `side` by `side` vertices. Its UVs run from `uvMin` to
  `uvMax`, so a grid can be placed anywhere in UV space or past it.
*/
function grid(
	document: Document,
	{ side = 2, uvMin = 0, uvMax = 1, uvs = true } = {}
) {
	const positions: number[] = []
	const texcoords: number[] = []
	const indices: number[] = []
	for (let y = 0; y < side; y++) {
		for (let x = 0; x < side; x++) {
			const s = x / (side - 1)
			const t = y / (side - 1)
			positions.push(s, t, 0)
			texcoords.push(uvMin + s * (uvMax - uvMin), uvMin + t * (uvMax - uvMin))
			if (x < side - 1 && y < side - 1) {
				const i = y * side + x
				indices.push(i, i + 1, i + side, i + 1, i + side + 1, i + side)
			}
		}
	}
	const primitive = document
		.createPrimitive()
		.setAttribute(
			'POSITION',
			document
				.createAccessor()
				.setType('VEC3')
				.setArray(new Float32Array(positions))
		)
		.setIndices(
			document
				.createAccessor()
				.setType('SCALAR')
				.setArray(new Uint16Array(indices))
		)
	if (uvs) {
		primitive.setAttribute(
			'TEXCOORD_0',
			document
				.createAccessor()
				.setType('VEC2')
				.setArray(new Float32Array(texcoords))
		)
	}
	return primitive
}

function sceneOf(
	document: Document,
	...meshes: ReturnType<Document['createMesh']>[]
) {
	const scene = document.createScene()
	for (const mesh of meshes) scene.addChild(document.createNode().setMesh(mesh))
	return scene
}

/** Turns `node` with a one-channel rotation animation. */
function animate(document: Document, node: ReturnType<Document['createNode']>) {
	const sampler = document
		.createAnimationSampler()
		.setInput(
			document
				.createAccessor()
				.setType('SCALAR')
				.setArray(new Float32Array([0, 1]))
		)
		.setOutput(
			document
				.createAccessor()
				.setType('VEC4')
				.setArray(new Float32Array([0, 0, 0, 1, 0, 0.7, 0, 0.7]))
		)
	document
		.createAnimation()
		.addSampler(sampler)
		.addChannel(
			document
				.createAnimationChannel()
				.setTargetNode(node)
				.setTargetPath('rotation')
				.setSampler(sampler)
		)
}

const reasons = (plan: ReturnType<typeof planOcclusionBake>) =>
	plan.skipped.map(({ material, reason }) => [material.getName(), reason])

describe('planOcclusionBake', () => {
	it('targets a material whose UVs sit once inside the unit square', () => {
		const document = new Document()
		const material = document.createMaterial('body')
		sceneOf(
			document,
			document.createMesh().addPrimitive(grid(document).setMaterial(material))
		)

		const plan = planOcclusionBake(document)

		expect(plan.targets.map(({ material }) => material.getName())).toEqual([
			'body'
		])
		expect(plan.skipped).toEqual([])
	})

	it('keeps an existing occlusion texture', () => {
		const document = new Document()
		const material = document
			.createMaterial('baked')
			.setOcclusionTexture(document.createTexture())
		sceneOf(
			document,
			document.createMesh().addPrimitive(grid(document).setMaterial(material))
		)

		expect(reasons(planOcclusionBake(document))).toEqual([
			['baked', 'existing-occlusion']
		])
	})

	it('bakes past an occlusion texture for a bake that is not occlusion', () => {
		const document = new Document()
		const material = document
			.createMaterial('baked')
			.setOcclusionTexture(document.createTexture())
		sceneOf(
			document,
			document.createMesh().addPrimitive(grid(document).setMaterial(material))
		)

		const plan = planOcclusionBake(document, { existingOcclusion: 'bake' })

		expect(plan.targets.map(({ material }) => material.getName())).toEqual([
			'baked'
		])
	})

	it('skips a material with no first UV set', () => {
		const document = new Document()
		const material = document.createMaterial('plain')
		sceneOf(
			document,
			document
				.createMesh()
				.addPrimitive(grid(document, { uvs: false }).setMaterial(material))
		)

		expect(reasons(planOcclusionBake(document))).toEqual([['plain', 'no-uv0']])
	})

	it('skips UVs that repeat the texture', () => {
		const document = new Document()
		const material = document.createMaterial('tiles')
		sceneOf(
			document,
			document
				.createMesh()
				.addPrimitive(grid(document, { uvMax: 4 }).setMaterial(material))
		)

		expect(reasons(planOcclusionBake(document))).toEqual([
			['tiles', 'tiling-uvs']
		])
	})

	it('skips two parts drawn over the same texels, as mirrored halves are', () => {
		const document = new Document()
		const material = document.createMaterial('mirrored')
		sceneOf(
			document,
			document
				.createMesh()
				.addPrimitive(grid(document).setMaterial(material))
				.addPrimitive(grid(document).setMaterial(material))
		)

		expect(reasons(planOcclusionBake(document))).toEqual([
			['mirrored', 'overlapping-uvs']
		])
	})

	it('does not count the edges of one seamless island as overlap', () => {
		// Every vertex sits on a texel center of the 256 comparison grid, 16
		// texels apart, so every shared edge runs through centers and would be
		// counted twice without the tie rule.
		const document = new Document()
		const material = document.createMaterial('seamless')
		sceneOf(
			document,
			document.createMesh().addPrimitive(
				grid(document, {
					side: 16,
					uvMin: 0.5 / 256,
					uvMax: 240.5 / 256
				}).setMaterial(material)
			)
		)

		expect(planOcclusionBake(document).skipped).toEqual([])
	})

	it('skips a mesh the scene places more than once', () => {
		const document = new Document()
		const material = document.createMaterial('wheel')
		const mesh = document
			.createMesh()
			.addPrimitive(grid(document).setMaterial(material))
		sceneOf(document, mesh, mesh)

		expect(reasons(planOcclusionBake(document))).toEqual([
			['wheel', 'shared-geometry']
		])
	})

	it('skips a mesh placed once per GPU instance', () => {
		const document = new Document()
		const material = document.createMaterial('bolt')
		const mesh = document
			.createMesh()
			.addPrimitive(grid(document).setMaterial(material))
		const instancing = document
			.createExtension(EXTMeshGPUInstancing)
			.createInstancedMesh()
		document
			.createScene()
			.addChild(
				document
					.createNode()
					.setMesh(mesh)
					.setExtension('EXT_mesh_gpu_instancing', instancing)
			)

		expect(reasons(planOcclusionBake(document))).toEqual([
			['bolt', 'shared-geometry']
		])
	})

	it('skips a skinned mesh', () => {
		const document = new Document()
		const material = document.createMaterial('cloth')
		document.createScene().addChild(
			document
				.createNode()
				.setSkin(document.createSkin())
				.setMesh(
					document
						.createMesh()
						.addPrimitive(grid(document).setMaterial(material))
				)
		)

		expect(reasons(planOcclusionBake(document))).toEqual([['cloth', 'skinned']])
	})

	it('skips a part an animation moves through its parent, or morph targets reshape', () => {
		const document = new Document()
		const lid = document
			.createNode('hinge')
			.addChild(
				document
					.createNode()
					.setMesh(
						document
							.createMesh()
							.addPrimitive(
								grid(document).setMaterial(document.createMaterial('lid'))
							)
					)
			)
		const morphed = grid(document)
			.setMaterial(document.createMaterial('blob'))
			.addTarget(
				document
					.createPrimitiveTarget()
					.setAttribute(
						'POSITION',
						document
							.createAccessor()
							.setType('VEC3')
							.setArray(new Float32Array(12))
					)
			)
		document
			.createScene()
			.addChild(lid)
			.addChild(
				document
					.createNode()
					.setMesh(document.createMesh().addPrimitive(morphed))
			)
		animate(document, lid)

		expect(reasons(planOcclusionBake(document))).toEqual([
			['lid', 'animated'],
			['blob', 'animated']
		])
	})

	it('ignores UVs of vertices no triangle draws', () => {
		const document = new Document()
		const material = document.createMaterial('pruned')
		const primitive = grid(document).setMaterial(material)
		const uv = primitive.getAttribute('TEXCOORD_0')!
		const position = primitive.getAttribute('POSITION')!
		uv.setArray(new Float32Array([...uv.getArray()!, 5, 5]))
		position.setArray(new Float32Array([...position.getArray()!, 0, 0, 0]))
		sceneOf(document, document.createMesh().addPrimitive(primitive))

		expect(planOcclusionBake(document).skipped).toEqual([])
	})

	it('lists only triangles in the scene the viewer opens', () => {
		const document = new Document()
		const lines = document.createMaterial('lines')
		document.createMaterial('unused')
		const other = document.createMaterial('other-scene')
		sceneOf(
			document,
			document.createMesh().addPrimitive(grid(document).setMaterial(other))
		)
		const opened = sceneOf(
			document,
			document
				.createMesh()
				.addPrimitive(
					grid(document).setMaterial(lines).setMode(Primitive.Mode['LINES'])
				)
		)
		document.getRoot().setDefaultScene(opened)

		const plan = planOcclusionBake(document)

		expect(plan.targets).toEqual([])
		expect(plan.skipped).toEqual([])
		expect(plan.primitives).toEqual([])
	})
})

describe('planOcclusionBake with a layout made for the bake', () => {
	/** One clean card and one whose UVs repeat, each its own material. */
	function hybrid() {
		const document = new Document()
		const clean = document.createMaterial('clean')
		const tiled = document.createMaterial('tiled')
		sceneOf(
			document,
			document.createMesh().addPrimitive(grid(document).setMaterial(clean)),
			document
				.createMesh()
				.addPrimitive(grid(document, { uvMax: 2 }).setMaterial(tiled))
		)
		return { document, clean, tiled }
	}

	it('bakes a material on its own UVs, and one whose UVs fail on the layout', () => {
		const { document, clean, tiled } = hybrid()

		const plan = planOcclusionBake(document, {
			layout: { texCoord: 2, materials: new Map([[tiled, undefined]]) }
		})

		expect(
			plan.targets.map(({ material, texCoord }) => [material, texCoord])
		).toEqual([
			[clean, 0],
			[tiled, 2]
		])
		expect(plan.skipped).toEqual([])
	})

	it('skips one the layout could not take, with the layout’s reason', () => {
		const { document, tiled } = hybrid()

		const plan = planOcclusionBake(document, {
			layout: { texCoord: 2, materials: new Map([[tiled, 'too-detailed']]) }
		})

		expect(plan.skipped).toEqual([{ material: tiled, reason: 'too-detailed' }])
	})

	it('bakes a material on the layout in its set, though the layout has filled the first set too', () => {
		// A layout fills every lower set a part lacks, so its own UVs now pass.
		const { document, clean } = hybrid()

		const plan = planOcclusionBake(document, {
			layout: { texCoord: 2, materials: new Map([[clean, undefined]]) }
		})

		expect(
			plan.targets.find(({ material }) => material === clean)?.texCoord
		).toBe(2)
	})

	it('puts nothing on the layout that fails for a reason a layout does not fix', () => {
		const document = new Document()
		const shared = document.createMaterial('shared')
		const mesh = document
			.createMesh()
			.addPrimitive(grid(document, { uvMax: 2 }).setMaterial(shared))
		sceneOf(document, mesh, mesh)

		const plan = planOcclusionBake(document, {
			layout: { texCoord: 1, materials: new Map([[shared, undefined]]) }
		})

		expect(plan.skipped).toEqual([
			{ material: shared, reason: 'shared-geometry' }
		])
	})
})

describe('isGlass', () => {
	it('is true for transmission and for blended transparency, false otherwise', () => {
		const document = new Document()
		const transmission = document
			.createExtension(KHRMaterialsTransmission)
			.createTransmission()
			.setTransmissionFactor(1)
		const glass = document
			.createMaterial()
			.setExtension('KHR_materials_transmission', transmission)
		const blended = document.createMaterial().setAlphaMode('BLEND')
		const opaque = document.createMaterial()

		expect([
			isGlass(glass),
			isGlass(blended),
			isGlass(opaque),
			isGlass(null)
		]).toEqual([true, true, false, false])
	})

	it('is baked like any other surface', () => {
		const document = new Document()
		const glass = document.createMaterial('glass').setAlphaMode('BLEND')
		sceneOf(
			document,
			document.createMesh().addPrimitive(grid(document).setMaterial(glass))
		)

		expect(
			planOcclusionBake(document).targets.map(({ material }) => material)
		).toEqual([glass])
	})
})

describe('castsOcclusion', () => {
	it('is false for glass and for parts not drawn where their node puts them', () => {
		const document = new Document()
		const instancing = document
			.createExtension(EXTMeshGPUInstancing)
			.createInstancedMesh()
		const part = (material = document.createMaterial()) =>
			document.createMesh().addPrimitive(grid(document).setMaterial(material))
		const scene = document.createScene()
		scene.addChild(document.createNode('solid').setMesh(part()))
		scene.addChild(
			document
				.createNode('glass')
				.setMesh(part(document.createMaterial().setAlphaMode('BLEND')))
		)
		scene.addChild(
			document
				.createNode('skinned')
				.setSkin(document.createSkin())
				.setMesh(part())
		)
		scene.addChild(
			document
				.createNode('instanced')
				.setMesh(part())
				.setExtension('EXT_mesh_gpu_instancing', instancing)
		)
		scene.addChild(
			document
				.createNode('never drawn')
				.setMesh(
					part(
						document.createMaterial().setAlphaMode('MASK').setAlphaCutoff(1.5)
					)
				)
		)
		const animated = document.createNode('animated').setMesh(part())
		scene.addChild(animated)
		animate(document, animated)

		const casts = planOcclusionBake(document).primitives.map((entry) => [
			entry.node.getName(),
			castsOcclusion(entry)
		])

		expect(casts).toEqual([
			['solid', true],
			['glass', false],
			['skinned', false],
			['instanced', false],
			['never drawn', false],
			['animated', false]
		])
	})
})

describe("the Materials tool's shadow choices", () => {
	it('keep a part that chose not to cast from darkening the others', () => {
		const document = new Document()
		const ghost = document
			.createMaterial('ghost')
			.setExtras({ vectreal: { castShadow: false } })
		document
			.createScene()
			.addChild(
				document
					.createNode()
					.setMesh(
						document
							.createMesh()
							.addPrimitive(grid(document).setMaterial(ghost))
					)
			)

		const [entry] = planOcclusionBake(document).primitives

		expect(castsOcclusion(entry)).toBe(false)
		expect(receivesOcclusion(entry)).toBe(true)
	})

	it('keep a part that chose not to receive from being darkened', () => {
		const document = new Document()
		const shy = document
			.createMaterial('shy')
			.setExtras({ vectreal: { receiveShadow: false } })
		document
			.createScene()
			.addChild(
				document
					.createNode()
					.setMesh(
						document.createMesh().addPrimitive(grid(document).setMaterial(shy))
					)
			)

		const [entry] = planOcclusionBake(document).primitives

		expect(castsOcclusion(entry)).toBe(true)
		expect(receivesOcclusion(entry)).toBe(false)
	})

	/*
	  The contract between the bake and the live shadow. GLTFLoader draws each
	  glTF primitive as its own three.js mesh, so the viewer's rule (cast if
	  any material casts, receive only if all receive) runs per primitive. A
	  glTF mesh whose two primitives choose differently must bake each by its
	  own choice, or the bake and the live shadow disagree on that part.
	*/
	it('are read per primitive, as the viewer draws a two-material mesh', async () => {
		const document = new Document()
		document.createBuffer()
		const body = document.createMaterial('body')
		const glass = document
			.createMaterial('glass-panel')
			.setExtras({ vectreal: { castShadow: false, receiveShadow: false } })
		document
			.createScene()
			.addChild(
				document
					.createNode()
					.setMesh(
						document
							.createMesh()
							.addPrimitive(grid(document).setMaterial(body))
							.addPrimitive(grid(document).setMaterial(glass))
					)
			)

		const baked = planOcclusionBake(document).primitives.map((entry) => ({
			material: entry.material?.getName(),
			cast: castsOcclusion(entry),
			receive: receivesOcclusion(entry)
		}))

		const glb = await new WebIO().writeBinary(document)
		const { scene } = await new GLTFLoader().parseAsync(
			glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength),
			''
		)
		const drawn: { material: string; cast: boolean; receive: boolean }[] = []
		scene.traverse((object) => {
			if (!(object instanceof Mesh)) return
			const materials: Material[] = Array.isArray(object.material)
				? object.material
				: [object.material]
			drawn.push({
				material: materials.map(({ name }) => name).join('+'),
				...materialShadows(materials.map(({ userData }) => userData))
			})
		})

		expect(baked).toEqual([
			{ material: 'body', cast: true, receive: true },
			{ material: 'glass-panel', cast: false, receive: false }
		])
		expect(drawn).toEqual(baked)
	})
})
