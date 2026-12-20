import {
	KHRMaterialsClearcoat,
	KHRMaterialsEmissiveStrength
} from '@gltf-transform/extensions'

import { materialFingerprint } from './material-description'
import { MATERIAL_EXTRAS_KEY } from './material-extras'

import type { MaterialOverride } from '../types/scene-types'
import type { Document, Material } from '@gltf-transform/core'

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
 * Whether `override` could have been made on `material`: same name, and the
 * same digest where digests are checked and the override recorded one.
 */
export function materialOverrideFits(
	material: { name: string; fingerprint: string },
	override: MaterialOverride,
	{ byFingerprint = true }: MaterialMatchOptions = {}
): boolean {
	return (
		material.name === override.name &&
		(!byFingerprint ||
			!override.fingerprint ||
			material.fingerprint === override.fingerprint)
	)
}

/**
 * Which material each override was made on, by its place in `materials`, or
 * null: the one at its place when name and digest agree there, otherwise the
 * one material anywhere with its name and digest. An override made with no
 * digest (on a model already carrying edits, whose digests describe no
 * original) is found by its unique name alone, as its place there says
 * nothing about this model. An override that finds none, finds two, or
 * shares its material with another override is null: reported, never
 * dropped, never guessed.
 *
 * The one rule, over a material list, so that what an editor shows as a
 * material's edit is what a pass puts on it.
 */
export function resolveMaterialOverrides(
	materials: ReadonlyArray<{ name: string; fingerprint: string }>,
	overrides: readonly MaterialOverride[],
	{ byFingerprint = true }: MaterialMatchOptions = {}
): Array<number | null> {
	const found = overrides.map((override) => {
		const fits = (index: number) =>
			index in materials &&
			materialOverrideFits(materials[index], override, { byFingerprint })
		// By name alone, the place proves nothing: optimization may have
		// removed or merged materials before it, and a name can repeat.
		const candidates =
			byFingerprint && override.fingerprint && fits(override.index)
				? [override.index]
				: materials.flatMap((_, index) => (fits(index) ? [index] : []))
		return candidates.length === 1 ? candidates[0] : null
	})
	// Two edits for one material cannot both be the author's last word on it.
	const claims = new Map<number, number>()
	for (const index of found) {
		if (index !== null) claims.set(index, (claims.get(index) ?? 0) + 1)
	}
	return found.map((index) =>
		index !== null && claims.get(index) === 1 ? index : null
	)
}

/** Pairs each override with the material it was made on, as `resolveMaterialOverrides` finds it. */
export function matchMaterialOverrides(
	document: Document,
	overrides: readonly MaterialOverride[],
	options: MaterialMatchOptions = {}
): MaterialOverrideMatch {
	const materials = document.getRoot().listMaterials()
	const resolved = resolveMaterialOverrides(
		materials.map((material) => ({
			name: material.getName(),
			fingerprint: materialFingerprint(material)
		})),
		overrides,
		options
	)
	const matched: MaterialOverrideMatch['matched'] = []
	const unmatched: MaterialOverride[] = []
	overrides.forEach((override, i) => {
		const index = resolved[i]
		if (index === null) unmatched.push(override)
		else matched.push({ material: materials[index], override })
	})
	return { matched, unmatched }
}

/**
 * Writes each matched override onto its material, setting only the fields
 * the override sets. Adds the clearcoat and emissive strength extensions to a
 * material that needs them, and empties a removed texture's slot, disposing
 * the texture once no material reads it, so the image never ships. Applying
 * the same overrides twice changes nothing the first time did not.
 */
export function applyMaterialOverrides(
	document: Document,
	matched: MaterialOverrideMatch['matched']
): void {
	const root = document.getRoot()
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
			receiveShadow,
			removeTextures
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

		if (removeTextures?.includes('metallicRoughness')) {
			const texture = material.getMetallicRoughnessTexture()
			material.setMetallicRoughnessTexture(null)
			// Shipped by nothing once no material reads it.
			if (texture?.listParents().every((parent) => parent === root)) {
				texture.dispose()
			}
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
