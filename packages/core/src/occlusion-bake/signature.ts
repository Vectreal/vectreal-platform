import { readableCutout } from './cutouts'
import {
	castsOcclusion,
	receivesOcclusion,
	type OcclusionBakePlan
} from './plan'

import type { OcclusionBakeOptions } from './options'
import type { Document } from '@gltf-transform/core'

/** Raised whenever the baker's output changes for the same input. */
const OCCLUSION_BAKE_VERSION = 6

/*
  Identifies a bake by everything that changes its pixels: what the model
  gives it (see `hashPlan`) and the options. A bake made for a preview is
  reused at publish only while this still matches.
*/
export function occlusionBakeSignature(
	plan: OcclusionBakePlan,
	options: OcclusionBakeOptions
): string {
	const hash = new Hash()
	hash.numbers([
		OCCLUSION_BAKE_VERSION,
		options.resolution,
		options.samples,
		options.distance
	])
	// Only when given, so a bake without it keeps the signature it had.
	if (options.texelDensity !== undefined) hash.numbers([options.texelDensity])
	hashPlan(hash, plan)
	return hash.digest()
}

/**
 * What a bake planned on `plan` reads from the model, and nothing it does
 * not: so a model changed in only what the bakes never read (a color, how
 * metal or rough a surface is) keeps its signature. Both bakes plan this
 * way, so it stands for either.
 */
export function bakeInputSignature(plan: OcclusionBakePlan): string {
	const hash = new Hash()
	hash.numbers([OCCLUSION_BAKE_VERSION])
	hashPlan(hash, plan)
	return hash.digest()
}

/**
 * Every texture a document's materials draw with, and where: the images, and
 * which slot of which material takes which, in which UV set. A bake reads few
 * of them, but a finish ships them all, so a finish whose model's textures
 * changed (resized, re-encoded) is made again rather than kept.
 */
export function materialTexturesSignature(document: Document): string {
	const hash = new Hash()
	const textures = document.getRoot().listTextures()
	for (const texture of textures) {
		hash.array(texture.getImage())
		hash.numbers([...(texture.getMimeType() ?? '')].map((c) => c.charCodeAt(0)))
	}
	for (const material of document.getRoot().listMaterials()) {
		for (const [texture, info] of [
			[material.getBaseColorTexture(), material.getBaseColorTextureInfo()],
			[
				material.getMetallicRoughnessTexture(),
				material.getMetallicRoughnessTextureInfo()
			],
			[material.getNormalTexture(), material.getNormalTextureInfo()],
			[material.getEmissiveTexture(), material.getEmissiveTextureInfo()],
			[material.getOcclusionTexture(), material.getOcclusionTextureInfo()]
		] as const) {
			hash.numbers([
				texture ? textures.indexOf(texture) : -1,
				info?.getTexCoord() ?? -1
			])
		}
	}
	return hash.digest()
}

/*
  Where every triangle is, its normals and the UVs it is baked in, which
  materials are baked and which cast no occlusion, and the mask each cutout
  casts through.
*/
function hashPlan(hash: Hash, plan: OcclusionBakePlan) {
	// The UV set each target is baked in, its own or one laid out for the bake.
	const targets = new Map<unknown, number>(
		plan.targets.map(({ material, texCoord = 0 }) => [material, texCoord])
	)
	const materialIndex = new Map<unknown, number>()
	for (const { material } of plan.primitives) {
		if (!materialIndex.has(material))
			materialIndex.set(material, materialIndex.size)
	}
	for (const entry of plan.primitives) {
		const { primitive, material, worldMatrix } = entry
		hash.numbers(worldMatrix)
		hash.numbers([
			materialIndex.get(material) ?? -1,
			targets.has(material) ? 1 : 0,
			targets.get(material) ?? -1,
			// A part that receives hashes as it did before receiving was read,
			// so a model nobody edited keeps its signature. Only a target's
			// choice changes a map; any other part's is no reason to bake again.
			(castsOcclusion(entry) ? 1 : 0) +
				(targets.has(material) && !receivesOcclusion(entry) ? 2 : 0)
		])
		for (const semantic of [
			'POSITION',
			'NORMAL',
			`TEXCOORD_${targets.get(material) ?? 0}`
		]) {
			hash.array(primitive.getAttribute(semantic)?.getArray())
		}
		const cutout = castsOcclusion(entry) ? readableCutout(material) : undefined
		if (cutout) {
			hash.numbers([
				cutout.cutoff,
				cutout.alphaFactor,
				cutout.texCoord,
				...cutout.uvTransform,
				...cutout.wrap
			])
			hash.array(cutout.image)
			hash.array(primitive.getAttribute('COLOR_0')?.getArray())
			hash.array(
				primitive.getAttribute(`TEXCOORD_${cutout.texCoord}`)?.getArray()
			)
		} else {
			hash.numbers([-1])
		}
		hash.array(primitive.getIndices()?.getArray())
	}
}

/** cyrb53: two 32-bit lanes, fast and well mixed, not cryptographic. */
class Hash {
	private h1 = 0xdeadbeef
	private h2 = 0x41c6ce57

	private byte(value: number) {
		this.h1 = Math.imul(this.h1 ^ value, 2654435761)
		this.h2 = Math.imul(this.h2 ^ value, 1597334677)
	}

	private bytes(view: Uint8Array) {
		for (let i = 0; i < view.length; i++) this.byte(view[i])
	}

	/** A typed array's bytes, after its length so neighbors cannot run together. */
	array(array: ArrayBufferView | null | undefined) {
		if (!array) {
			this.byte(0)
			return
		}
		this.numbers([array.byteLength])
		this.bytes(new Uint8Array(array.buffer, array.byteOffset, array.byteLength))
	}

	numbers(values: ArrayLike<number>) {
		this.bytes(new Uint8Array(new Float64Array(Array.from(values)).buffer))
	}

	digest(): string {
		const { h1, h2 } = this
		const a =
			Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
			Math.imul(h2 ^ (h2 >>> 13), 3266489909)
		const b =
			Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
			Math.imul(h1 ^ (h1 >>> 13), 3266489909)
		return (
			(b >>> 0).toString(16).padStart(8, '0') +
			(a >>> 0).toString(16).padStart(8, '0')
		)
	}
}
