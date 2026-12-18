import type { Material, Mesh } from 'three'

/**
 * A material's own shadow choice, from the `extras.vectreal` the Publisher
 * writes (`applyMaterialOverrides`), which GLTFLoader carries into
 * `userData`. Absent means yes, so a model nobody edited is unchanged.
 */
function chooses(material: Material, choice: 'castShadow' | 'receiveShadow') {
	const extras: unknown = material.userData.vectreal
	if (typeof extras !== 'object' || extras === null || !(choice in extras)) {
		return true
	}
	return Reflect.get(extras, choice) !== false
}

/**
 * Whether a mesh casts and receives shadows, by its materials' choices. One
 * mesh is one shadow caster whatever its materials, so it casts if any of
 * them casts, and receives only if all of them receive: a part that opted
 * out of receiving would otherwise be darkened by its neighbor's choice.
 */
export function meshShadows(mesh: Mesh): { cast: boolean; receive: boolean } {
	const materials = Array.isArray(mesh.material)
		? mesh.material
		: [mesh.material]
	return {
		cast: materials.some((material) => chooses(material, 'castShadow')),
		receive: materials.every((material) => chooses(material, 'receiveShadow'))
	}
}
