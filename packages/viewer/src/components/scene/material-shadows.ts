import { MATERIAL_EXTRAS_KEY } from '@vctrl/core'
import { Mesh, type Material, type Object3D } from 'three'

/**
 * A material's own shadow choice, from the `extras.vectreal` the Publisher
 * writes (`applyMaterialOverrides`), which GLTFLoader carries into
 * `userData`. Absent means yes, so a model nobody edited is unchanged.
 */
const chooses = (
	material: Material,
	choice: 'castShadow' | 'receiveShadow'
): boolean => material.userData[MATERIAL_EXTRAS_KEY]?.[choice] !== false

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

/** Each mesh hidden for a render, and whether it was visible before. */
const hiddenVisibility = new WeakMap<Object3D, boolean>()

/**
 * Hides the meshes for a render that reads no `castShadow` flag, such as the
 * contact shadow's, or puts each back as it was. Hiding a mesh twice keeps
 * what it was the first time, so a frame that threw before its restore
 * leaves nothing hidden for good.
 */
export function hideForRender(meshes: readonly Mesh[], hide: boolean): void {
	for (const mesh of meshes) {
		const wasVisible = hiddenVisibility.get(mesh)
		if (hide) {
			if (wasVisible === undefined) hiddenVisibility.set(mesh, mesh.visible)
			mesh.visible = false
		} else if (wasVisible !== undefined) {
			mesh.visible = wasVisible
			hiddenVisibility.delete(mesh)
		}
	}
}
