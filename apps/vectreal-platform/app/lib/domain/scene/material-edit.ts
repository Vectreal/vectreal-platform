import type { MaterialOverride } from '@vctrl/core'
import type { MaterialDescription } from '@vctrl/core/material-overrides'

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
	receiveShadow: 'Receives shadows'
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
	'receiveShadow'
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
	receiveShadow: (material) => material.receiveShadow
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
 * How an edit is told to belong to a source material. By place and name; by
 * name alone once the source is a saved model carrying its edits, whose
 * materials a pass may have merged or reordered, as the pass matches them.
 */
export type MaterialMatch = 'place' | 'name'

/** The edit made on `material`, if any. */
export const editOf = (
	edits: readonly MaterialOverride[],
	material: Pick<MaterialDescription, 'index' | 'name'>,
	match: MaterialMatch = 'place'
): MaterialOverride | undefined =>
	edits.find(
		(edit) =>
			edit.name === material.name &&
			// An edit made with no digest was made on a saved source; its place
			// there says nothing here, as the pass finds it by name too.
			(match === 'name' || !edit.fingerprint || edit.index === material.index)
	)

/** The fields an edit sets. */
export const editedFields = (edit: MaterialOverride | undefined) =>
	edit ? MATERIAL_FIELDS.filter((field) => edit[field] !== undefined) : []

/**
 * The edits with `patch` made on `material`. A field set back to the source's
 * value is dropped rather than kept as an edit, and an edit left with no
 * field goes, so the list only ever holds changes. A first edit records the
 * material's name, place and digest; later ones keep what it recorded. Made
 * on a source carrying edits, it records no digest: the source's describes
 * an edited material, which the original, once it is the source, is not.
 */
export function withMaterialEdit(
	edits: readonly MaterialOverride[],
	material: MaterialDescription,
	patch: MaterialPatch,
	match: MaterialMatch = 'place'
): MaterialOverride[] {
	const existing = editOf(edits, material, match)
	const next: MaterialOverride = existing
		? { ...existing }
		: {
				name: material.name,
				index: material.index,
				fingerprint: match === 'name' ? '' : material.fingerprint
			}
	for (const field of MATERIAL_FIELDS.filter((key) => key in patch)) {
		const value = patch[field]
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

/** The edits with every field of `material` back to the source. */
export const withoutMaterialEdit = (
	edits: readonly MaterialOverride[],
	material: Pick<MaterialDescription, 'index' | 'name'>,
	match: MaterialMatch = 'place'
): MaterialOverride[] => {
	const existing = editOf(edits, material, match)
	return edits.filter((edit) => edit !== existing)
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
