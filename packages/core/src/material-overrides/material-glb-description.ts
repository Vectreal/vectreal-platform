import {
	KHRMaterialsClearcoat,
	KHRMaterialsTransmission,
	KHRMaterialsEmissiveStrength
} from '@gltf-transform/extensions'

import { readGlbJson } from '../model-loader/glb-extensions'
import {
	describe,
	record,
	type Described,
	type MaterialDescription
} from './material-description'
import { shadowChoice } from './material-extras'

/*
  Apart from the document describers, so the matcher (which the package root
  loads) does not carry the GLB reader: only the Materials tool lists a model
  from its JSON.
*/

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
		const transmission = record(
			extensions[KHRMaterialsTransmission.EXTENSION_NAME]
		)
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
				alphaCutoff: numberOr(material['alphaCutoff'], 0.5),
				transmission: numberOr(transmission['transmissionFactor'], 0),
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
