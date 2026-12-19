import { Document } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'

import { DEFAULT_OCCLUSION_BAKE_OPTIONS } from './options'
import { planOcclusionBake } from './plan'
import { occlusionBakeSignature } from './signature'

function quadDocument({
	translation = [0, 0, 0] as [number, number, number],
	uvMax = 1,
	alphaMode = 'OPAQUE' as 'OPAQUE' | 'BLEND' | 'MASK',
	cutoff = 0.5,
	mask = undefined as Uint8Array | undefined,
	wrapS = 10497 as 10497 | 33071,
	vertexAlpha = undefined as number | undefined,
	extras = {} as Record<string, unknown>
} = {}) {
	const document = new Document()
	const vec = (type: 'VEC2' | 'VEC3' | 'VEC4', values: number[]) =>
		document.createAccessor().setType(type).setArray(new Float32Array(values))
	const primitive = document
		.createPrimitive()
		.setAttribute('POSITION', vec('VEC3', [0, 0, 0, 1, 0, 0, 0, 1, 0]))
		.setAttribute('TEXCOORD_0', vec('VEC2', [0, 0, uvMax, 0, 0, uvMax]))
	if (vertexAlpha !== undefined) {
		primitive.setAttribute(
			'COLOR_0',
			vec('VEC4', [1, 1, 1, vertexAlpha, 1, 1, 1, 1, 1, 1, 1, 1])
		)
	}
	primitive.setMaterial(
		document
			.createMaterial('m')
			.setExtras(extras)
			.setAlphaMode(alphaMode)
			.setAlphaCutoff(cutoff)
			.setBaseColorTexture(
				mask
					? document.createTexture().setImage(mask).setMimeType('image/png')
					: null
			)
	)
	primitive.getMaterial()!.getBaseColorTextureInfo()?.setWrapS(wrapS)
	document
		.createScene()
		.addChild(
			document
				.createNode()
				.setTranslation(translation)
				.setMesh(document.createMesh().addPrimitive(primitive))
		)
	return document
}

const signatureOf = (
	document: Document,
	options = DEFAULT_OCCLUSION_BAKE_OPTIONS
) => occlusionBakeSignature(planOcclusionBake(document), options)

describe('occlusionBakeSignature', () => {
	it('is pinned, so it changes only when the baker says its output did', () => {
		// This quad at the default options, at baker version 6 (second shells pass). A
		// change here makes every kept finish bake again: raise
		// OCCLUSION_BAKE_VERSION when the output changes, and nothing else.
		expect(signatureOf(quadDocument())).toBe('b7d4e3486206ad50')
	})

	it("changes with the Materials tool's shadow choices, and only when one is made", () => {
		const base = signatureOf(quadDocument())
		const castOff = signatureOf(
			quadDocument({ extras: { vectreal: { castShadow: false } } })
		)
		const receiveOff = signatureOf(
			quadDocument({ extras: { vectreal: { receiveShadow: false } } })
		)

		// Saying yes is no change: a finish baked before these were read holds.
		expect(
			signatureOf(
				quadDocument({
					extras: { vectreal: { castShadow: true, receiveShadow: true } }
				})
			)
		).toBe(base)
		expect(castOff).not.toBe(base)
		expect(receiveOff).not.toBe(base)
		expect(receiveOff).not.toBe(castOff)
	})

	it('ignores a receive choice on a part no bake writes a map for', () => {
		// UVs past the unit square: the quad casts, but takes no map.
		expect(
			signatureOf(
				quadDocument({
					uvMax: 2,
					extras: { vectreal: { receiveShadow: false } }
				})
			)
		).toBe(signatureOf(quadDocument({ uvMax: 2 })))
	})

	it('is the same for the same scene and options', () => {
		expect(signatureOf(quadDocument())).toBe(signatureOf(quadDocument()))
	})

	it('changes with anything that changes the pixels', () => {
		const base = signatureOf(quadDocument())

		expect(
			signatureOf(quadDocument(), {
				...DEFAULT_OCCLUSION_BAKE_OPTIONS,
				texelDensity: 1024
			})
		).not.toBe(base)

		expect(signatureOf(quadDocument({ translation: [0, 1, 0] }))).not.toBe(base)
		expect(signatureOf(quadDocument({ uvMax: 0.5 }))).not.toBe(base)
		expect(signatureOf(quadDocument({ alphaMode: 'BLEND' }))).not.toBe(base)
		const cutout = signatureOf(
			quadDocument({ alphaMode: 'MASK', mask: new Uint8Array([1]) })
		)
		expect(cutout).not.toBe(base)
		expect(
			signatureOf(
				quadDocument({ alphaMode: 'MASK', mask: new Uint8Array([2]) })
			)
		).not.toBe(cutout)
		expect(
			signatureOf(
				quadDocument({
					alphaMode: 'MASK',
					mask: new Uint8Array([1]),
					cutoff: 0.6
				})
			)
		).not.toBe(cutout)
		expect(
			signatureOf(
				quadDocument({
					alphaMode: 'MASK',
					mask: new Uint8Array([1]),
					wrapS: 33071
				})
			)
		).not.toBe(cutout)
		expect(
			signatureOf(
				quadDocument({
					alphaMode: 'MASK',
					mask: new Uint8Array([1]),
					vertexAlpha: 0.5
				})
			)
		).not.toBe(cutout)
		expect(
			signatureOf(quadDocument(), {
				...DEFAULT_OCCLUSION_BAKE_OPTIONS,
				samples: DEFAULT_OCCLUSION_BAKE_OPTIONS.samples * 2
			})
		).not.toBe(base)
	})

	it('changes with the UV set a target is baked in, even one holding the same UVs', () => {
		const document = quadDocument({ uvMax: 2 })
		const [primitive] = document.getRoot().listMeshes()[0].listPrimitives()
		// A layout's set is baked at its own size, so the same UVs bake differently.
		primitive.setAttribute(
			'TEXCOORD_1',
			primitive.getAttribute('TEXCOORD_0')!.clone()
		)
		const material = primitive.getMaterial()!
		const plan = planOcclusionBake(document, {
			layout: { texCoord: 1, materials: new Map([[material, undefined]]) }
		})
		const other = {
			...plan,
			targets: plan.targets.map((target) => ({ ...target, texCoord: 0 }))
		}

		expect(
			occlusionBakeSignature(plan, DEFAULT_OCCLUSION_BAKE_OPTIONS)
		).not.toBe(occlusionBakeSignature(other, DEFAULT_OCCLUSION_BAKE_OPTIONS))
	})
})
