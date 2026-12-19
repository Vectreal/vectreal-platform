import {
	KHRMaterialsClearcoat,
	KHRMaterialsEmissiveStrength,
	KHRMaterialsTransmission,
	type Clearcoat,
	type EmissiveStrength,
	type Transmission
} from '@gltf-transform/extensions'

import { MATERIAL_EXTRAS_KEY } from './material-extras'

import type { Document, Material } from '@gltf-transform/core'

type Rgb = [number, number, number]

/** The slots a material may fill with a texture. */
export interface MaterialTextures {
	baseColor: boolean
	metallicRoughness: boolean
	normal: boolean
	emissive: boolean
	occlusion: boolean
}

/**
 * One of a model's materials as an editor shows it: the values an edit starts
 * from, with the glTF defaults filled in, and which slots carry a texture.
 * Colors are linear, as glTF stores them.
 */
export interface MaterialDescription {
	/** Its place in the model's material list. */
	index: number
	name: string
	/** See `materialFingerprint`: what an edit records to find it again. */
	fingerprint: string
	baseColor: Rgb
	opacity: number
	metallic: number
	roughness: number
	emissive: Rgb
	emissiveStrength: number
	clearcoat: number
	clearcoatRoughness: number
	alphaMode: 'OPAQUE' | 'MASK' | 'BLEND'
	/** The opacity below which a `MASK` material draws nothing (glTF's 0.5). */
	alphaCutoff: number
	/**
	 * How much light passes through, from KHR_materials_transmission: glass
	 * and clear plastics. Not part of the digest, so models digested before
	 * it was read still match.
	 */
	transmission: number
	doubleSided: boolean
	/**
	 * The shadow choices its `extras.vectreal` carries, as a saved model's
	 * materials do once edited. Not part of the digest: they change how the
	 * material is drawn into shadows, not the material.
	 */
	castShadow: boolean
	receiveShadow: boolean
	textures: MaterialTextures
}

/** A material's description short of what places it in a list. */
export type Described = Omit<
	MaterialDescription,
	'index' | 'name' | 'fingerprint'
>

const round = (value: number) => Math.round(value * 1e4) / 1e4

/**
 * A short digest of a material: its factors, how it blends, and which of its
 * slots carry a texture. Two materials with the same name and place but a
 * different digest are different materials, and an edit made on one is
 * never put on the other.
 */
function digest(material: Described): string {
	const canonical = JSON.stringify([
		[...material.baseColor, material.opacity].map(round),
		round(material.metallic),
		round(material.roughness),
		material.emissive.map(round),
		material.alphaMode,
		material.doubleSided,
		material.textures.baseColor,
		material.textures.metallicRoughness,
		material.textures.normal,
		material.textures.emissive,
		material.textures.occlusion
	])
	let hash = 0x811c9dc5
	for (let i = 0; i < canonical.length; i++) {
		hash ^= canonical.charCodeAt(i)
		hash = Math.imul(hash, 0x01000193)
	}
	return (hash >>> 0).toString(16).padStart(8, '0')
}

export const describe = (
	index: number,
	name: string,
	material: Described
): MaterialDescription => ({
	index,
	name,
	fingerprint: digest(material),
	...material
})

function describeOne(material: Material, index: number): MaterialDescription {
	const [r, g, b, opacity] = material.getBaseColorFactor()
	const clearcoat = material.getExtension<Clearcoat>(
		KHRMaterialsClearcoat.EXTENSION_NAME
	)
	const strength = material.getExtension<EmissiveStrength>(
		KHRMaterialsEmissiveStrength.EXTENSION_NAME
	)
	const transmission = material.getExtension<Transmission>(
		KHRMaterialsTransmission.EXTENSION_NAME
	)
	return describe(index, material.getName(), {
		baseColor: [r, g, b],
		opacity,
		metallic: material.getMetallicFactor(),
		roughness: material.getRoughnessFactor(),
		emissive: material.getEmissiveFactor(),
		emissiveStrength: strength?.getEmissiveStrength() ?? 1,
		clearcoat: clearcoat?.getClearcoatFactor() ?? 0,
		clearcoatRoughness: clearcoat?.getClearcoatRoughnessFactor() ?? 0,
		alphaMode: material.getAlphaMode(),
		alphaCutoff: material.getAlphaCutoff(),
		transmission: transmission?.getTransmissionFactor() ?? 0,
		doubleSided: material.getDoubleSided(),
		castShadow: shadowChoice(material.getExtras(), 'castShadow'),
		receiveShadow: shadowChoice(material.getExtras(), 'receiveShadow'),
		textures: {
			baseColor: Boolean(material.getBaseColorTexture()),
			metallicRoughness: Boolean(material.getMetallicRoughnessTexture()),
			normal: Boolean(material.getNormalTexture()),
			emissive: Boolean(material.getEmissiveTexture()),
			occlusion: Boolean(material.getOcclusionTexture())
		}
	})
}

/** The digest of one material in a glTF-Transform document. */
export const materialFingerprint = (material: Material): string =>
	describeOne(material, 0).fingerprint

/** Every material of a document, in its order. */
export const describeMaterials = (document: Document): MaterialDescription[] =>
	document.getRoot().listMaterials().map(describeOne)

export const record = (value: unknown): Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {}
/** A shadow choice from a material's extras; absent means yes. */
export const shadowChoice = (
	extras: unknown,
	choice: 'castShadow' | 'receiveShadow'
) => record(record(extras)[MATERIAL_EXTRAS_KEY])[choice] !== false
