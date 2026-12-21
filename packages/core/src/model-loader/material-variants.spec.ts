/**
 * KHR_materials_variants as three loads it, through the loader every model
 * reaches the screen by. The file is built with glTF-Transform, as an
 * optimized model is written.
 */
import { Document, WebIO } from '@gltf-transform/core'
import { KHRMaterialsVariants } from '@gltf-transform/extensions'
import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'

import {
	applyMaterialVariant,
	listMaterialVariants,
	registerMaterialVariants
} from './material-variants'
import { ModelLoader } from './model-loader'

import type { Object3D } from 'three'
import type {
	GLTF,
	GLTFLoader,
	GLTFLoaderPlugin,
	GLTFParser
} from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * A chair in miniature: a fabric part mapped to a material per variant, a
 * frame part the second variant leaves alone, and a part with no mappings.
 * `variantNames` are the names the file declares, duplicates and blanks
 * included.
 */
async function variantGlb(
	variantNames = ['Mango', 'Peacock']
): Promise<Uint8Array> {
	const document = new Document()
	const buffer = document.createBuffer()
	const position = document
		.createAccessor()
		.setType('VEC3')
		.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
		.setBuffer(buffer)
	const material = (name: string) =>
		document.createMaterial(name).setRoughnessFactor(0.5)
	const part = (name: string, own: ReturnType<typeof material>) =>
		document
			.createMesh(name)
			.addPrimitive(
				document
					.createPrimitive()
					.setAttribute('POSITION', position)
					.setMaterial(own)
			)

	const extension = document.createExtension(KHRMaterialsVariants)
	const variants = variantNames.map((name) =>
		extension.createVariant().setName(name)
	)
	const fabricOwn = material('fabric own')
	const fabric = part('fabric', fabricOwn)
	const frame = part('frame', material('frame own'))
	const label = part('label', material('label'))

	const fabricMappings = extension.createMappingList()
	variants.forEach((variant, index) =>
		fabricMappings.addMapping(
			extension
				.createMapping()
				.setMaterial(index === 0 ? fabricOwn : material(`fabric ${index}`))
				.addVariant(variant)
		)
	)
	fabric
		.listPrimitives()[0]
		.setExtension(extension.extensionName, fabricMappings)
	frame
		.listPrimitives()[0]
		.setExtension(
			extension.extensionName,
			extension
				.createMappingList()
				.addMapping(
					extension
						.createMapping()
						.setMaterial(material('frame black'))
						.addVariant(variants[0])
				)
		)

	const scene = document.createScene()
	for (const mesh of [fabric, frame, label]) {
		scene.addChild(document.createNode(mesh.getName()).setMesh(mesh))
	}
	return new WebIO()
		.registerExtensions([KHRMaterialsVariants])
		.writeBinary(document)
}

async function load(variantNames?: string[]): Promise<Object3D> {
	return (
		await new ModelLoader().parseGLBToThreeJS(await variantGlb(variantNames))
	).scene
}

function shown(model: Object3D): Record<string, string> {
	const names: Record<string, string> = {}
	model.traverse((node) => {
		const mesh = node as Mesh
		if (mesh.isMesh) {
			names[mesh.name] = (mesh.material as MeshStandardMaterial).name
		}
	})
	return names
}

describe('material variants, as the viewer switches them', () => {
	it('lists the names the file declares, in its order', async () => {
		expect(listMaterialVariants(await load())).toEqual(['Mango', 'Peacock'])
	})

	it('opens on the file’s own materials', async () => {
		expect(shown(await load())).toEqual({
			fabric: 'fabric own',
			frame: 'frame own',
			label: 'label'
		})
	})

	it('puts a variant’s materials on the parts it maps, and leaves the rest', async () => {
		const model = await load()

		expect(applyMaterialVariant(model, 'Mango')).toBe(true)
		expect(shown(model)).toEqual({
			fabric: 'fabric own',
			frame: 'frame black',
			label: 'label'
		})

		// The frame has no mapping for this one, so it goes back to its own.
		expect(applyMaterialVariant(model, 'Peacock')).toBe(true)
		expect(shown(model)).toEqual({
			fabric: 'fabric 1',
			frame: 'frame own',
			label: 'label'
		})
	})

	it('goes back to the file’s own materials for null', async () => {
		const model = await load()
		applyMaterialVariant(model, 'Mango')

		expect(applyMaterialVariant(model, null)).toBe(true)
		expect(shown(model)['frame']).toBe('frame own')
	})

	it('refuses a name the model does not list, and changes nothing', async () => {
		const model = await load()
		applyMaterialVariant(model, 'Peacock')

		expect(applyMaterialVariant(model, 'Walnut')).toBe(false)
		expect(applyMaterialVariant(model, '')).toBe(false)
		expect(shown(model)['fabric']).toBe('fabric 1')
	})

	it('addresses a repeated name by its first variant, and leaves a blank one out', async () => {
		const model = await load(['Mango', '', 'Mango'])

		expect(listMaterialVariants(model)).toEqual(['Mango'])
		applyMaterialVariant(model, 'Mango')
		expect(shown(model)['frame']).toBe('frame black')
	})

	it('has nothing to switch on a model without variants, or on a clone', async () => {
		const model = await load()
		const empty = new Document()
		empty.createScene()
		const plain = (
			await new ModelLoader().parseGLBToThreeJS(
				await new WebIO().writeBinary(empty)
			)
		).scene

		expect(listMaterialVariants(plain)).toEqual([])
		expect(applyMaterialVariant(plain, 'Mango')).toBe(false)
		expect(listMaterialVariants(model.clone())).toEqual([])
	})

	/*
	  Through a stand-in parser: a texture that fails to decode rejects the
	  material in a browser, and Node has no decoder to fail.
	*/
	it('opens a model whose unused variant cannot be built, without that variant', async () => {
		const own = new MeshStandardMaterial({ name: 'fabric own' })
		const fabric = new Mesh(new BufferGeometry(), own)
		fabric.userData['gltfExtensions'] = {
			KHR_materials_variants: { mappings: [{ material: 1, variants: [0] }] }
		}
		const scene = new Group().add(fabric)
		let plugin: GLTFLoaderPlugin | undefined
		registerMaterialVariants({
			register: (factory: (parser: GLTFParser) => GLTFLoaderPlugin) => {
				plugin = factory({
					json: {
						extensions: {
							KHR_materials_variants: { variants: [{ name: 'Peacock' }] }
						}
					},
					getDependency: () =>
						Promise.reject(new Error('texture did not decode')),
					assignFinalMaterial: () => undefined
				} as unknown as GLTFParser)
			}
		} as unknown as GLTFLoader)

		await plugin!.afterRoot!({ scenes: [scene] } as unknown as GLTF)

		expect(fabric.material).toBe(own)
		applyMaterialVariant(scene, 'Peacock')
		expect(fabric.material).toBe(own)
	})
})
