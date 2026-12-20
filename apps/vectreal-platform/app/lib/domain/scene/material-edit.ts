import {
	materialOverrideFits,
	resolveMaterialOverrides
} from '@vctrl/core/material-overrides'

import type { MaterialOverride } from '@vctrl/core'
import type {
	MaterialDescription,
	MaterialTextureInfo
} from '@vctrl/core/material-overrides'

/** The fields an edit can set: everything but what finds the material. */
export type MaterialField = Exclude<
	keyof MaterialOverride,
	'name' | 'index' | 'fingerprint'
>

/** The edits a field takes, by field. */
export type MaterialPatch = Partial<Pick<MaterialOverride, MaterialField>>

/** A field's name as an author reads it, for undo steps and the panel. */
export const MATERIAL_FIELD_LABELS: { [K in MaterialField]: string } = {
	baseColor: 'Base color',
	opacity: 'Opacity',
	metallic: 'Metallic',
	roughness: 'Roughness',
	clearcoat: 'Clearcoat',
	clearcoatRoughness: 'Clearcoat roughness',
	emissive: 'Emission',
	emissiveStrength: 'Emission strength',
	alphaMode: 'Transparency',
	doubleSided: 'Double-sided',
	castShadow: 'Casts shadows',
	receiveShadow: 'Receives shadows',
	removeTextures: 'Metal and roughness texture'
}

/** Every field, in the order the panel and the undo steps read them. */
export const MATERIAL_FIELDS: MaterialField[] = [
	'baseColor',
	'metallic',
	'roughness',
	'clearcoat',
	'clearcoatRoughness',
	'opacity',
	'emissive',
	'emissiveStrength',
	'alphaMode',
	'doubleSided',
	'castShadow',
	'receiveShadow',
	'removeTextures'
]

type SourceValues = {
	[F in MaterialField]: (
		material: MaterialDescription
	) => NonNullable<MaterialOverride[F]>
}

/** Where each field's source value is read. */
const SOURCE: SourceValues = {
	baseColor: (material) => material.baseColor,
	opacity: (material) => material.opacity,
	metallic: (material) => material.metallic,
	roughness: (material) => material.roughness,
	clearcoat: (material) => material.clearcoat,
	clearcoatRoughness: (material) => material.clearcoatRoughness,
	emissive: (material) => material.emissive,
	emissiveStrength: (material) => material.emissiveStrength,
	alphaMode: (material) => material.alphaMode,
	doubleSided: (material) => material.doubleSided,
	castShadow: (material) => material.castShadow,
	receiveShadow: (material) => material.receiveShadow,
	// The source's textures are all there: none removed.
	removeTextures: () => []
}

/**
 * The value a field has on the source model, so an edit back to it is no
 * edit at all.
 */
export const sourceValue = <F extends MaterialField>(
	material: MaterialDescription,
	field: F
): NonNullable<MaterialOverride[F]> => SOURCE[field](material)

/** An edit of one field; `undefined` takes the field back to the source. */
export function patchOf<F extends MaterialField>(
	field: F,
	value: MaterialOverride[F]
): MaterialPatch {
	const patch: MaterialPatch = {}
	patch[field] = value
	return patch
}

const sameValue = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b)

/**
 * Each source material's edit, as a pass finds it: `resolveMaterialOverrides`
 * over the source's materials. `contested` marks a material an unresolved
 * edit could have been made on (its name repeats, or two edits claim it):
 * the pass applies none of them, so an editor must not show one as its value.
 * `byFingerprint` is off for a source already carrying its edits.
 */
export function materialEditsBySource(
	sources: readonly MaterialDescription[],
	edits: readonly MaterialOverride[],
	byFingerprint: boolean
): Array<{ edit?: MaterialOverride; contested: boolean }> {
	const resolved = resolveMaterialOverrides(sources, edits, { byFingerprint })
	return sources.map((source, place) => {
		const own = edits.filter((_, i) => resolved[i] === place)
		return {
			edit: own[0],
			contested: edits.some(
				(edit, i) =>
					resolved[i] === null &&
					materialOverrideFits(source, edit, { byFingerprint })
			)
		}
	})
}

/**
 * Whether a first edit made on `source` would find it. Not on a source whose
 * edits are found by name, when the name does not tell it apart.
 */
export const canEditMaterial = (
	sources: readonly MaterialDescription[],
	source: MaterialDescription,
	byFingerprint: boolean
) =>
	resolveMaterialOverrides(sources, [firstEdit(source, byFingerprint)], {
		byFingerprint
	})[0] === sources.indexOf(source)

/**
 * What a first edit records of its material: name, place and digest. On a
 * source carrying edits, no digest: the source's describes an edited
 * material, which the original, once it is the source, is not.
 */
const firstEdit = (
	material: MaterialDescription,
	byFingerprint: boolean
): MaterialOverride => ({
	name: material.name,
	index: material.index,
	fingerprint: byFingerprint ? material.fingerprint : ''
})

/** The fields an edit sets. */
export const editedFields = (edit: MaterialOverride | undefined) =>
	edit ? MATERIAL_FIELDS.filter((field) => edit[field] !== undefined) : []

/**
 * The texture removals that remove something from `material`: removing a
 * texture it never had is no edit, so a preset or an edit made together on
 * several materials records it only where the texture is.
 */
const heldOf = (
	material: MaterialDescription,
	removals: MaterialOverride['removeTextures']
) => removals?.filter((slot) => material.textures[slot])

/**
 * The edits with `patch` made on `material`, whose edit (as
 * `materialEditsBySource` found it) is `existing`. A field set back to the
 * source's value is dropped rather than kept as an edit, and an edit left
 * with no field goes, so the list only ever holds changes. Later edits keep
 * what the first recorded.
 */
export function withMaterialEdit(
	edits: readonly MaterialOverride[],
	material: MaterialDescription,
	patch: MaterialPatch,
	{
		existing,
		byFingerprint
	}: { existing: MaterialOverride | undefined; byFingerprint: boolean }
): MaterialOverride[] {
	const next: MaterialOverride = existing
		? { ...existing }
		: firstEdit(material, byFingerprint)
	for (const field of MATERIAL_FIELDS.filter((key) => key in patch)) {
		const value =
			field === 'removeTextures'
				? heldOf(material, patch.removeTextures)
				: patch[field]
		if (value === undefined || sameValue(value, sourceValue(material, field))) {
			delete next[field]
		} else {
			Object.assign(next, patchOf(field, value))
		}
	}
	const rest = edits.filter((edit) => edit !== existing)
	if (editedFields(next).length === 0) return rest
	return existing
		? edits.map((edit) => (edit === existing ? next : edit))
		: [...edits, next]
}

/**
 * What changed between two lists, as an undo step names it: the field and
 * the material for one field, the material for several, "Materials" when
 * more than one material changed.
 */
export function describeMaterialEdit(
	before: readonly MaterialOverride[],
	after: readonly MaterialOverride[]
): string {
	const keyOf = (edit: MaterialOverride) => `${edit.index}:${edit.name}`
	const byKey = (list: readonly MaterialOverride[]) =>
		new Map(list.map((edit) => [keyOf(edit), edit]))
	const was = byKey(before)
	const is = byKey(after)
	const changed = [...new Set([...was.keys(), ...is.keys()])].filter(
		(key) => !sameValue(was.get(key), is.get(key))
	)
	if (changed.length !== 1) return 'Materials'
	const previous = was.get(changed[0])
	const current = is.get(changed[0])
	const name = (current ?? previous)?.name || 'Unnamed material'
	const fields = MATERIAL_FIELDS.filter(
		(field) => !sameValue(previous?.[field], current?.[field])
	)
	return fields.length === 1
		? `${MATERIAL_FIELD_LABELS[fields[0]]}, ${name}`
		: name
}

/**
 * Edits with `patch` made on each of `materials`, as one list: one write,
 * so one undo step and one derive. Each finds its own edit as a pass does.
 */
export function withMaterialsEdit(
	edits: readonly MaterialOverride[],
	sources: readonly MaterialDescription[],
	materials: readonly MaterialDescription[],
	patch: MaterialPatch,
	byFingerprint: boolean
): MaterialOverride[] {
	return materials.reduce<MaterialOverride[]>(
		(list, material) =>
			withMaterialEdit(list, material, patch, {
				existing: materialEditsBySource(sources, list, byFingerprint)[
					sources.indexOf(material)
				]?.edit,
				byFingerprint
			}),
		[...edits]
	)
}

/** The fields an edit sets, as a patch to put on another material. */
export const patchOfEdit = (
	edit: MaterialOverride | undefined
): MaterialPatch =>
	editedFields(edit).reduce<MaterialPatch>(
		(patch, field) => ({ ...patch, ...patchOf(field, edit?.[field]) }),
		{}
	)

/**
 * Starting points for common surfaces, each a partial edit: what makes the
 * surface what it is, leaving its color alone (a rubber or a paint keeps
 * the model's). Each sets every field any preset sets, a field it has no
 * say on back to the model's, so presets replace rather than stack: rubber
 * after glass is not see-through. Glass is see-through by blending, as an
 * edit cannot yet set transmission.
 */
const PRESET_SURFACES: ReadonlyArray<{
	id: string
	label: string
	patch: MaterialPatch
}> = [
	{
		id: 'rubber',
		label: 'Rubber',
		patch: { metallic: 0, roughness: 0.9, clearcoat: 0 }
	},
	{
		id: 'plastic',
		label: 'Plastic',
		patch: { metallic: 0, roughness: 0.4, clearcoat: 0 }
	},
	{
		id: 'brushed-metal',
		label: 'Brushed metal',
		patch: { metallic: 1, roughness: 0.35, clearcoat: 0 }
	},
	{
		id: 'polished-metal',
		label: 'Polished metal',
		patch: { metallic: 1, roughness: 0.08, clearcoat: 0 }
	},
	{
		id: 'car-paint',
		label: 'Car paint',
		patch: {
			metallic: 0,
			roughness: 0.4,
			clearcoat: 1,
			clearcoatRoughness: 0.05
		}
	},
	{
		id: 'glass',
		label: 'Glass',
		patch: {
			metallic: 0,
			roughness: 0.05,
			alphaMode: 'BLEND',
			opacity: 0.2,
			castShadow: false
		}
	}
]

/** Every field a preset sets, so each one can hand the rest back. */
const PRESET_FIELDS = [
	...new Set(PRESET_SURFACES.flatMap(({ patch }) => Object.keys(patch)))
].filter((field): field is MaterialField =>
	MATERIAL_FIELDS.some((known) => known === field)
)

export const MATERIAL_PRESETS = PRESET_SURFACES.map((preset) => ({
	...preset,
	patch: PRESET_FIELDS.reduce<MaterialPatch>(
		(patch, field) =>
			field in preset.patch
				? patch
				: { ...patch, ...patchOf(field, undefined) },
		{ ...preset.patch }
	)
}))

/**
 * The preset a material's values are, as edited, if any: every value a
 * preset sets, and every one it hands back at the model's. Whether its
 * texture is kept is a choice of its own, so it never decides. A material
 * whose own values are a preset's shows that preset, edited or not.
 */
export function matchingPreset(
	material: MaterialDescription,
	edit: MaterialOverride | undefined
): (typeof MATERIAL_PRESETS)[number] | undefined {
	return MATERIAL_PRESETS.find((preset) =>
		PRESET_FIELDS.every((field) =>
			sameValue(
				edit?.[field] ?? sourceValue(material, field),
				preset.patch[field] ?? sourceValue(material, field)
			)
		)
	)
}

/**
 * What a preset writes on a material. Where the model's original is kept, it
 * also replaces the metal and roughness texture, which the preset's numbers
 * would otherwise only scale. Without an original it leaves the texture as
 * it is: a texture replaced there could not be brought back once saved.
 */
export const presetPatch = (
	preset: (typeof MATERIAL_PRESETS)[number],
	{ keptOriginal }: { keptOriginal: boolean }
): MaterialPatch =>
	keptOriginal
		? { ...preset.patch, removeTextures: ['metallicRoughness'] }
		: preset.patch

/** The images a material's slots read once `edit` is on it: none it removes. */
export const editedTextures = (
	info: MaterialTextureInfo,
	edit: MaterialOverride | undefined
): MaterialTextureInfo =>
	Object.fromEntries(
		Object.entries(info).filter(
			([slot]) => !edit?.removeTextures?.some((removed) => removed === slot)
		)
	)
