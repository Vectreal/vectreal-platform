import { materialShadows } from '@vctrl/core'
import { Mesh, type Object3D } from 'three'

/**
 * Whether a mesh casts and receives shadows, by the `extras.vectreal` the
 * Publisher writes (`applyMaterialOverrides`), which GLTFLoader carries into
 * each material's `userData`. Core owns the rule, so the studio finish bakes
 * the same choice the live shadow draws.
 */
export function meshShadows(mesh: Mesh): { cast: boolean; receive: boolean } {
	const materials = Array.isArray(mesh.material)
		? mesh.material
		: [mesh.material]
	return materialShadows(materials.map((material) => material.userData))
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
