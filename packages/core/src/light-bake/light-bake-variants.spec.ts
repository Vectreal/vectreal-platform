/**
 * A KHR_materials_variants switch puts another material on a baked part, and
 * the light map is a material's, so the map has to be on every material a
 * variant can put there. The GPU bake and the PNG encoder stand in, as in
 * `occlusion-bake/bake-into-document.spec.ts`.
 */
import { Document, type Material } from '@gltf-transform/core'
import { KHRMaterialsVariants } from '@gltf-transform/extensions'
import { describe, expect, it, vi } from 'vitest'

import { LIGHTMAP_EXTENSION } from '../scene-lighting/baked-lights'
import { resolveLighting } from '../scene-lighting/resolve-lighting'
import { bakeLightsIntoDocument } from './bake-into-document'

import type { OcclusionBakePlan } from '../occlusion-bake/plan'
import type { Lightmap } from './extension'

vi.mock('./bake-lights', () => ({
	bakeLights: vi.fn(async ({ targets }: OcclusionBakePlan) =>
		targets.map(({ material, texCoord }) => ({
			material,
			scale: 2,
			size: 2,
			pixels: new Uint8Array(16).fill(128),
			texCoord
		}))
	)
}))
vi.mock('../occlusion-bake/uv-trace', async (original) => ({
	...(await original<object>()),
	encodeBakePng: vi.fn(async () => new Uint8Array(8))
}))

/** One textured triangle drawn with `own`, which a variant can switch to `variant`. */
function chairPart(own: Material, variant: Material, document: Document) {
	const extension = document.createExtension(KHRMaterialsVariants)
	const accessor = (type: 'VEC2' | 'VEC3', values: number[]) =>
		document.createAccessor().setType(type).setArray(new Float32Array(values))
	const primitive = document
		.createPrimitive()
		.setMaterial(own)
		.setAttribute('POSITION', accessor('VEC3', [0, 0, 0, 1, 0, 0, 0, 1, 0]))
		.setAttribute('TEXCOORD_0', accessor('VEC2', [0, 0, 1, 0, 0, 1]))
		.setExtension(
			'KHR_materials_variants',
			extension
				.createMappingList()
				.addMapping(
					extension
						.createMapping()
						.setMaterial(variant)
						.addVariant(extension.createVariant('Peacock'))
				)
		)
	document
		.createScene()
		.addChild(
			document
				.createNode()
				.setMesh(document.createMesh().addPrimitive(primitive))
		)
}

const lightmapOf = (material: Material) =>
	material.getExtension<Lightmap>(LIGHTMAP_EXTENSION)

describe('the baked lights on a part with material variants', () => {
	it('are on every material a variant can put there, with the same map, scale and signature', async () => {
		const document = new Document()
		const body = document.createMaterial('body')
		const peacock = document.createMaterial('peacock')
		chairPart(body, peacock, document)

		const report = await bakeLightsIntoDocument(
			document,
			resolveLighting({
				lighting: {
					lights: [{ role: 'key', azimuth: 40, elevation: 50, intensity: 2 }]
				}
			}),
			vi.fn()
		)

		expect(report.baked).toEqual(['body'])
		const own = lightmapOf(body)
		const switched = lightmapOf(peacock)
		expect(switched?.getTexture()).toBe(own?.getTexture())
		expect(switched?.getScale()).toBe(own?.getScale())
		expect(switched?.getSignature()).toBe(own?.getSignature())
	})
})
