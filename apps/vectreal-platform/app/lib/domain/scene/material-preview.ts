import { MeshPhysicalMaterial, MeshStandardMaterial } from 'three'

import type { MaterialField, MaterialPatch } from './material-edit'
import type { Material, Object3D } from 'three'

/**
 * The fields a drag shows on the model at once. The rest (blending, sides,
 * shadows) change how the model is drawn, not a value in it, so they are
 * applied by deriving the model and never previewed.
 */
const PREVIEWED = new Set<MaterialField>([
	'baseColor',
	'opacity',
	'metallic',
	'roughness',
	'emissive',
	'emissiveStrength',
	'clearcoat',
	'clearcoatRoughness'
])

/** Whether a drag on `field` can show on `material` before it is derived. */
export function canPreview(material: Material, field: MaterialField): boolean {
	if (!PREVIEWED.has(field)) return false
	if (field === 'clearcoat' || field === 'clearcoatRoughness') {
		// A layer the shown material was built without cannot appear on it.
		return material instanceof MeshPhysicalMaterial
	}
	return material instanceof MeshStandardMaterial
}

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
		const { opacity, metalness, roughness, emissiveIntensity } = material
		undo.push(() => {
			material.color.copy(color)
			material.emissive.copy(emissive)
			Object.assign(material, {
				opacity,
				metalness,
				roughness,
				emissiveIntensity
			})
		})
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
