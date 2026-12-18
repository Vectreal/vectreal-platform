import {
	KHRMaterialsClearcoat,
	KHRMaterialsEmissiveStrength
} from '@gltf-transform/extensions'

import { MATERIAL_EXTRAS_KEY } from './material-extras'

import type { MaterialOverride } from '../types/scene-types'
import type { Document, Material } from '@gltf-transform/core'

const round = (value: number) => Math.round(value * 1e4) / 1e4

/**
 * A short digest of a source material: its factors, how it blends, and which
 * of its slots carry a texture. Two materials with the same name and place
 * but a different digest are different materials, and an edit made on one is
 * never put on the other.
 */
export function materialFingerprint(material: Material): string {
	const canonical = JSON.stringify([
		material.getBaseColorFactor().map(round),
		round(material.getMetallicFactor()),
		round(material.getRoughnessFactor()),
		material.getEmissiveFactor().map(round),
		material.getAlphaMode(),
		material.getDoubleSided(),
		Boolean(material.getBaseColorTexture()),
		Boolean(material.getMetallicRoughnessTexture()),
		Boolean(material.getNormalTexture()),
		Boolean(material.getEmissiveTexture()),
		Boolean(material.getOcclusionTexture())
	])
	let hash = 0x811c9dc5
	for (let i = 0; i < canonical.length; i++) {
		hash ^= canonical.charCodeAt(i)
		hash = Math.imul(hash, 0x01000193)
	}
	return (hash >>> 0).toString(16).padStart(8, '0')
}

export interface MaterialMatchOptions {
	/**
	 * Whether a material must still digest as it did when the edit was made.
	 * Off only for a document that already carries these edits, such as a
	 * scene saved without its original: its edited materials digest as edited,
	 * so name and place are all that can find them.
	 */
	byFingerprint?: boolean
}

export interface MaterialOverrideMatch {
	matched: Array<{ material: Material; override: MaterialOverride }>
	/** Edits whose material the model no longer has, kept for the author to see. */
	unmatched: MaterialOverride[]
}

/**
 * Pairs each override with the material it was made on: the one at its place
 * when name and digest agree there, otherwise the one material anywhere with
 * its name and digest. An override that finds neither, finds two, or shares
 * its material with another override is unmatched: reported, never dropped,
 * never guessed.
 */
export function matchMaterialOverrides(
	document: Document,
	overrides: readonly MaterialOverride[],
	{ byFingerprint = true }: MaterialMatchOptions = {}
): MaterialOverrideMatch {
	const materials = document.getRoot().listMaterials()
	const digests = materials.map(materialFingerprint)
	const matched: MaterialOverrideMatch['matched'] = []
	const unmatched: MaterialOverride[] = []

	const found = overrides.map((override) => {
		const fits = (index: number) =>
			materials[index]?.getName() === override.name &&
			(!byFingerprint || digests[index] === override.fingerprint)
		// By name alone, the place proves nothing: optimization may have
		// removed or merged materials before it, and a name can repeat.
		const candidates =
			byFingerprint && fits(override.index)
				? [override.index]
				: materials.flatMap((_, index) => (fits(index) ? [index] : []))
		return candidates.length === 1 ? candidates[0] : null
	})
	// Two edits for one material cannot both be the author's last word on it.
	const claims = new Map<number, number>()
	for (const index of found) {
		if (index !== null) claims.set(index, (claims.get(index) ?? 0) + 1)
	}

	overrides.forEach((override, i) => {
		const index = found[i]
		if (index !== null && claims.get(index) === 1) {
			matched.push({ material: materials[index], override })
		} else {
			unmatched.push(override)
		}
	})
	return { matched, unmatched }
}

/**
 * Writes each matched override onto its material, setting only the fields
 * the override sets. Adds the clearcoat and emissive strength extensions to a
 * material that needs them. Applying the same overrides twice changes nothing
 * the first time did not.
 */
export function applyMaterialOverrides(
	document: Document,
	matched: MaterialOverrideMatch['matched']
): void {
	for (const { material, override } of matched) {
		const {
			baseColor,
			metallic,
			roughness,
			clearcoat,
			clearcoatRoughness,
			emissive,
			emissiveStrength,
			opacity,
			alphaMode,
			doubleSided,
			castShadow,
			receiveShadow
		} = override

		if (baseColor || opacity !== undefined) {
			const [r, g, b, a] = material.getBaseColorFactor()
			const [nr, ng, nb] = baseColor ?? [r, g, b]
			material.setBaseColorFactor([nr, ng, nb, opacity ?? a])
		}
		if (metallic !== undefined) material.setMetallicFactor(metallic)
		if (roughness !== undefined) material.setRoughnessFactor(roughness)
		if (emissive) material.setEmissiveFactor(emissive)
		if (alphaMode) material.setAlphaMode(alphaMode)
		if (doubleSided !== undefined) material.setDoubleSided(doubleSided)

		if (clearcoat !== undefined || clearcoatRoughness !== undefined) {
			const extension = document.createExtension(KHRMaterialsClearcoat)
			const layer =
				material.getExtension<ReturnType<typeof extension.createClearcoat>>(
					KHRMaterialsClearcoat.EXTENSION_NAME
				) ?? extension.createClearcoat()
			if (clearcoat !== undefined) layer.setClearcoatFactor(clearcoat)
			if (clearcoatRoughness !== undefined) {
				layer.setClearcoatRoughnessFactor(clearcoatRoughness)
			}
			material.setExtension(KHRMaterialsClearcoat.EXTENSION_NAME, layer)
		}

		if (emissiveStrength !== undefined) {
			const extension = document.createExtension(KHRMaterialsEmissiveStrength)
			const strength =
				material.getExtension<
					ReturnType<typeof extension.createEmissiveStrength>
				>(KHRMaterialsEmissiveStrength.EXTENSION_NAME) ??
				extension.createEmissiveStrength()
			strength.setEmissiveStrength(emissiveStrength)
			material.setExtension(
				KHRMaterialsEmissiveStrength.EXTENSION_NAME,
				strength
			)
		}

		if (castShadow !== undefined || receiveShadow !== undefined) {
			const extras = material.getExtras()
			const stored = extras[MATERIAL_EXTRAS_KEY]
			// Anything else a source left under the key is not ours to keep.
			const previous =
				typeof stored === 'object' && stored !== null && !Array.isArray(stored)
					? stored
					: {}
			material.setExtras({
				...extras,
				[MATERIAL_EXTRAS_KEY]: {
					...previous,
					...(castShadow !== undefined ? { castShadow } : {}),
					...(receiveShadow !== undefined ? { receiveShadow } : {})
				}
			})
		}
	}
}
