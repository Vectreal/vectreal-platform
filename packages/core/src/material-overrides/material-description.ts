import {
	KHRMaterialsClearcoat,
	KHRMaterialsEmissiveStrength,
	type Clearcoat,
	type EmissiveStrength
} from '@gltf-transform/extensions'

import { readGlbJson } from '../model-loader/glb-extensions'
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

type Described = Omit<MaterialDescription, 'index' | 'name' | 'fingerprint'>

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

const describe = (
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

const record = (value: unknown): Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {}
/** A shadow choice from a material's extras; absent means yes. */
const shadowChoice = (
	extras: unknown,
	choice: 'castShadow' | 'receiveShadow'
) => record(record(extras)[MATERIAL_EXTRAS_KEY])[choice] !== false

const numberOr = (value: unknown, fallback: number) =>
	typeof value === 'number' && Number.isFinite(value) ? value : fallback
const numbersOr = <T extends number[]>(value: unknown, fallback: T): T =>
	Array.isArray(value) &&
	value.length === fallback.length &&
	value.every((n) => typeof n === 'number')
		? (value as T)
		: fallback
const ALPHA_MODES = ['OPAQUE', 'MASK', 'BLEND'] as const
const isAlphaMode = (value: unknown): value is Described['alphaMode'] =>
	ALPHA_MODES.some((mode) => mode === value)

/**
 * Every material of a GLB, read from its JSON chunk alone: no geometry is
 * decoded, so listing a large model's materials costs a JSON parse. Equal to
 * `describeMaterials` of the same model parsed whole. Empty when the bytes
 * are not a GLB.
 */
export function describeGlbMaterials(bytes: Uint8Array): MaterialDescription[] {
	const materials = record(readGlbJson(bytes))['materials']
	if (!Array.isArray(materials)) return []
	return materials.map((entry, index) => {
		const material = record(entry)
		const pbr = record(material['pbrMetallicRoughness'])
		const extensions = record(material['extensions'])
		const clearcoat = record(extensions[KHRMaterialsClearcoat.EXTENSION_NAME])
		const strength = record(
			extensions[KHRMaterialsEmissiveStrength.EXTENSION_NAME]
		)
		const [r, g, b, opacity] = numbersOr(pbr['baseColorFactor'], [1, 1, 1, 1])
		const alphaMode = material['alphaMode']
		const has = (slot: unknown) => record(slot)['index'] !== undefined
		return describe(
			index,
			typeof material['name'] === 'string' ? material['name'] : '',
			{
				baseColor: [r, g, b],
				opacity,
				metallic: numberOr(pbr['metallicFactor'], 1),
				roughness: numberOr(pbr['roughnessFactor'], 1),
				emissive: numbersOr(material['emissiveFactor'], [0, 0, 0]),
				emissiveStrength: numberOr(strength['emissiveStrength'], 1),
				clearcoat: numberOr(clearcoat['clearcoatFactor'], 0),
				clearcoatRoughness: numberOr(clearcoat['clearcoatRoughnessFactor'], 0),
				alphaMode: isAlphaMode(alphaMode) ? alphaMode : 'OPAQUE',
				doubleSided: material['doubleSided'] === true,
				castShadow: shadowChoice(material['extras'], 'castShadow'),
				receiveShadow: shadowChoice(material['extras'], 'receiveShadow'),
				textures: {
					baseColor: has(pbr['baseColorTexture']),
					metallicRoughness: has(pbr['metallicRoughnessTexture']),
					normal: has(material['normalTexture']),
					emissive: has(material['emissiveTexture']),
					occlusion: has(material['occlusionTexture'])
				}
			}
		)
	})
}
