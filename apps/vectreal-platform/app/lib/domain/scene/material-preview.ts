import {
	Color,
	DataTexture,
	MeshPhysicalMaterial,
	MeshStandardMaterial,
	SRGBColorSpace
} from 'three'

import { materialEditsBySource, patchOf, sourceValue } from './material-edit'
import { materialEditsMatch } from './material-edits'
import { uniquelyNamed } from './material-pick'

import type { MaterialField, MaterialPatch } from './material-edit'
import type { MaterialOverride } from '@vctrl/core'
import type { MaterialDescription } from '@vctrl/core/material-overrides'
import type { Material, Object3D } from 'three'

/**
 * The fields a drag shows on the model at once. The rest (blending, sides,
 * shadows) change how the model is drawn, not a value in it, so they are
 * applied by deriving the model and never previewed.
 */
const PREVIEWED: MaterialField[] = [
	'baseColor',
	'opacity',
	'metallic',
	'roughness',
	'emissive',
	'emissiveStrength',
	'clearcoat',
	'clearcoatRoughness',
	'removeTextures'
]

/**
 * What a replaced metal and roughness texture shows as until the model is
 * derived without it: white, which leaves the factors alone, as no texture
 * would. A texture rather than none, since taking a map away changes the
 * shader and recompiles it on every preview.
 */
const NO_TEXTURE = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
NO_TEXTURE.needsUpdate = true

/** The shown model's materials made from the source material `name`. */
export function materialsNamed(model: Object3D, name: string): Material[] {
	const found = new Set<Material>()
	model.traverse((object) => {
		const material: unknown = Reflect.get(object, 'material')
		for (const each of Array.isArray(material) ? material : [material]) {
			if (each instanceof MeshStandardMaterial && each.name === name) {
				found.add(each)
			}
		}
	})
	return [...found]
}

/**
 * Shows `patch` on the materials, and returns what puts each value back as it
 * was. Colors are linear, as glTF and three's working space both hold them.
 */
export function previewMaterialPatch(
	materials: readonly Material[],
	patch: MaterialPatch
): () => void {
	const undo: Array<() => void> = []
	for (const material of materials) {
		if (!(material instanceof MeshStandardMaterial)) continue
		const color = material.color.clone()
		const emissive = material.emissive.clone()
		const {
			opacity,
			metalness,
			roughness,
			emissiveIntensity,
			metalnessMap,
			roughnessMap
		} = material
		undo.push(() => {
			material.color.copy(color)
			material.emissive.copy(emissive)
			Object.assign(material, {
				opacity,
				metalness,
				roughness,
				emissiveIntensity,
				metalnessMap,
				roughnessMap
			})
		})
		if (patch.removeTextures?.includes('metallicRoughness')) {
			// Only a map there is swapped: a white one where none was would
			// change the shader all the same.
			if (metalnessMap) material.metalnessMap = NO_TEXTURE
			if (roughnessMap) material.roughnessMap = NO_TEXTURE
		}
		if (patch.baseColor) material.color.setRGB(...patch.baseColor)
		if (patch.emissive) material.emissive.setRGB(...patch.emissive)
		if (patch.opacity !== undefined) material.opacity = patch.opacity
		if (patch.metallic !== undefined) material.metalness = patch.metallic
		if (patch.roughness !== undefined) material.roughness = patch.roughness
		if (patch.emissiveStrength !== undefined) {
			material.emissiveIntensity = patch.emissiveStrength
		}
		if (material instanceof MeshPhysicalMaterial) {
			const { clearcoat, clearcoatRoughness } = material
			undo.push(() =>
				Object.assign(material, { clearcoat, clearcoatRoughness })
			)
			if (patch.clearcoat !== undefined) material.clearcoat = patch.clearcoat
			if (patch.clearcoatRoughness !== undefined) {
				material.clearcoatRoughness = patch.clearcoatRoughness
			}
		}
	}
	return () => {
		for (const put of undo) put()
	}
}

/**
 * A material pointed out on the model: lit in the brand orange (`--orange`,
 * #fc6c18, as the linear color an emissive takes), strongly enough to read
 * on a dark part and not so much that a light one turns to a flat blob.
 */
const brand = new Color().setStyle('#fc6c18', SRGBColorSpace)
const HIGHLIGHT: MaterialPatch = {
	emissive: [brand.r, brand.g, brand.b],
	emissiveStrength: 0.6
}
/** The material under the pointer on the model: the same orange, softer. */
const HOVER: MaterialPatch = {
	emissive: [brand.r, brand.g, brand.b],
	emissiveStrength: 0.25
}

/** A field being dragged on source materials, one or several, not yet an edit. */
export interface MaterialDrag {
	materials: ReadonlyArray<{ index: number; name: string }>
	patch: MaterialPatch
}

const sameEdit = (a?: MaterialOverride, b?: MaterialOverride) =>
	a && b ? materialEditsMatch([a], [b]) : a === b

/**
 * What the shown model has to show that it does not carry yet, by material
 * name: each edit the model is still being derived with, and the field being
 * dragged on top. Nothing for an edit a pass failed on, since the model then
 * is without it, and nothing for a material the shown model cannot tell from
 * another (no name, or a name shared): showing on the wrong part would be
 * worse than showing on release. A `highlight`ed material glows in the brand
 * color over all of that, steadily, so it can be found on the model.
 */
export function materialPreviewPatches({
	sources,
	edits,
	derived,
	failed,
	drag,
	highlight,
	hover,
	byFingerprint
}: {
	sources: readonly MaterialDescription[]
	edits: readonly MaterialOverride[]
	derived: readonly MaterialOverride[]
	failed: readonly MaterialOverride[] | null
	drag: MaterialDrag | null
	/** The place in `sources` of the material to point out, if any. */
	highlight: number | null
	/**
	 * The place of the material under the pointer on the model. Shown only
	 * while nothing is highlighted: a pick or a pointed-at row outranks it.
	 */
	hover: number | null
	byFingerprint: boolean
}): Array<{ name: string; patch: MaterialPatch }> {
	const pending =
		!materialEditsMatch(edits, derived) &&
		!(failed && materialEditsMatch(edits, failed))
	const traceable = uniquelyNamed(sources)

	const wanted = materialEditsBySource(sources, edits, byFingerprint)
	const carried = materialEditsBySource(sources, derived, byFingerprint)

	return sources.flatMap((source, place) => {
		if (traceable.get(source.name) !== place) return []
		const { edit } = wanted[place]
		let patch: MaterialPatch = {}
		if (pending && !sameEdit(edit, carried[place].edit)) {
			for (const field of PREVIEWED) {
				Object.assign(
					patch,
					patchOf(field, edit?.[field] ?? sourceValue(source, field))
				)
			}
		}
		if (
			drag?.materials.some(
				({ index, name }) => index === source.index && name === source.name
			)
		) {
			patch = { ...patch, ...drag.patch }
		}
		if (highlight === place) patch = { ...patch, ...HIGHLIGHT }
		else if (highlight === null && hover === place) {
			patch = { ...patch, ...HOVER }
		}
		return Object.keys(patch).length > 0 ? [{ name: source.name, patch }] : []
	})
}
