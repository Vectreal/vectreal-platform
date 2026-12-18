import { MATERIAL_EXTRAS_KEY } from '@vctrl/core'
import { Mesh, type Material, type Object3D } from 'three'

/**
 * A material's own shadow choice, from the `extras.vectreal` the Publisher
 * writes (`applyMaterialOverrides`), which GLTFLoader carries into
 * `userData`. Absent means yes, so a model nobody edited is unchanged.
 */
function chooses(material: Material, choice: 'castShadow' | 'receiveShadow') {
	const extras: unknown = material.userData[MATERIAL_EXTRAS_KEY]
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

/** The model's meshes whose materials all chose not to cast a shadow. */
export function nonCastingMeshes(model: Object3D | undefined): Mesh[] {
	const meshes: Mesh[] = []
	model?.traverse((object) => {
		if (object instanceof Mesh && !meshShadows(object).cast) meshes.push(object)
	})
	return meshes
}

/**
 * Hides the meshes for a render that reads no `castShadow` flag, such as the
 * contact shadow's, and returns what puts each back as it was.
 */
export function hideForRender(meshes: readonly Mesh[]): () => void {
	const wasVisible = meshes.map((mesh) => mesh.visible)
	for (const mesh of meshes) mesh.visible = false
	return () => meshes.forEach((mesh, i) => (mesh.visible = wasVisible[i]))
}
