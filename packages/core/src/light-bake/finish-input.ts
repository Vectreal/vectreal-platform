import { describeMaterials } from '../material-overrides/material-description'
import {
	applyMaterialOverrides,
	type MaterialOverrideMatch
} from '../material-overrides/material-overrides'
import { planOcclusionBake, type BakeUvLayout } from '../occlusion-bake/plan'
import {
	bakeInputSignature,
	materialTexturesSignature
} from '../occlusion-bake/signature'
import { planLightBake } from './bake-into-document'

import type { MaterialOverride } from '../types/scene-types'
import type { Document } from '@gltf-transform/core'

/** Which bakes a studio finish holds. */
export interface FinishBakes {
	occlusion: boolean
	lights: boolean
}

/**
 * What a studio finish's bakes read from `document`, planned in `layout`
 * before any UV set is written, and the textures the finish ships: so the
 * same model planned again gives the same signature, without laying the UVs
 * out again. A model changed only in material values no bake reads keeps it,
 * and its finish still holds once those values are written onto it.
 */
export async function finishInputSignature(
	document: Document,
	layout: BakeUvLayout | undefined,
	{ occlusion, lights }: FinishBakes
): Promise<string> {
	return [
		`textures:${materialTexturesSignature(document)}`,
		occlusion
			? `occlusion:${bakeInputSignature(planOcclusionBake(document, { layout }))}`
			: '',
		lights
			? `lights:${bakeInputSignature(await planLightBake(document, layout))}`
			: ''
	].join('|')
}

/**
 * The values an edit sets, apart from a texture removal: a finish cannot take
 * one over, and needs none, since losing a texture changes the finish's
 * texture signature and so makes it again.
 */
type MaterialValue = Exclude<
	keyof MaterialOverride,
	'name' | 'index' | 'fingerprint' | 'removeTextures'
>

/** The material values an edit sets: what a rewrite carries over. */
const MATERIAL_VALUES = [
	'baseColor',
	'opacity',
	'metallic',
	'roughness',
	'clearcoat',
	'clearcoatRoughness',
	'emissive',
	'emissiveStrength',
	'alphaMode',
	'doubleSided',
	'castShadow',
	'receiveShadow'
] as const satisfies readonly MaterialValue[]

// A value an edit gains is carried over too, or this fails to compile.
const everyValue: Exclude<
	MaterialValue,
	(typeof MATERIAL_VALUES)[number]
> extends never
	? true
	: never = true
void everyValue

const sameValue = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b)

const setValue = <F extends MaterialValue>(
	override: MaterialOverride,
	field: F,
	value: MaterialOverride[F]
) => {
	override[field] = value
}

/**
 * Puts `from`'s material values on a finish baked from an earlier version of
 * it, as an edit would: only the values that differ, through the writer
 * edits use. Call it only once `finishInputSignature` says nothing a bake
 * reads has changed. Refuses, changing nothing, when the two do not list the
 * same materials in the same order.
 */
export function rewriteFinishMaterials(
	finish: Document,
	from: Document
): boolean {
	const materials = finish.getRoot().listMaterials()
	const finished = describeMaterials(finish)
	const wanted = describeMaterials(from)
	if (
		wanted.length !== finished.length ||
		wanted.some(({ name }, index) => finished[index].name !== name)
	) {
		return false
	}
	const matched: MaterialOverrideMatch['matched'] = []
	wanted.forEach((material, index) => {
		const override: MaterialOverride = {
			name: material.name,
			index,
			fingerprint: material.fingerprint
		}
		let changed = false
		for (const field of MATERIAL_VALUES) {
			if (sameValue(material[field], finished[index][field])) continue
			setValue(override, field, material[field])
			changed = true
		}
		if (changed) matched.push({ material: materials[index], override })
	})
	applyMaterialOverrides(finish, matched)
	return true
}
