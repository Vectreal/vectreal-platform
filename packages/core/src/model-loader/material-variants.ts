/* vectreal-core | @vctrl/core
Copyright (C) 2024 Moritz Becker

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <http://www.gnu.org/licenses/>. */

import {
	MATERIAL_VARIANTS_EXTENSION,
	choosableVariantNames,
	declaredVariantNames
} from './material-variant-names'
import { ignoreNonColorVertexColors } from './non-color-vertex-colors'

import type { Material, Mesh, Object3D } from 'three'
import type {
	GLTF,
	GLTFLoader,
	GLTFLoaderPlugin,
	GLTFParser
} from 'three/examples/jsm/loaders/GLTFLoader.js'

export { MATERIAL_VARIANTS_EXTENSION }

interface VariantMapping {
	material: number
	variants: number[]
}

interface MeshVariants {
	/** The variant names the file declares, shared by every mesh of one parse. */
	names: readonly string[]
	/** What the mesh shows with no variant chosen: the file's own material. */
	own: Material | Material[]
	/** The material each variant, by its index in `names`, puts on the mesh. */
	byVariant: ReadonlyMap<number, Material>
}

/*
  Keyed by the mesh, outside `userData`: three copies `userData` through JSON
  when an object is cloned, so a material kept there would come back as a
  plain object. A clone of a model therefore shows its current materials and
  has no variants to switch until `copyMaterialVariants` gives it its source's.
*/
const variantsOf = new WeakMap<Mesh, MeshVariants>()

function meshesOf(root: Object3D): Mesh[] {
	const meshes: Mesh[] = []
	root.traverse((node) => {
		if ((node as Mesh).isMesh) meshes.push(node as Mesh)
	})
	return meshes
}

function mappingsOf(mesh: Mesh): VariantMapping[] {
	const extension = (
		mesh.userData['gltfExtensions'] as Record<string, unknown> | undefined
	)?.[MATERIAL_VARIANTS_EXTENSION] as { mappings?: unknown } | undefined
	return Array.isArray(extension?.mappings)
		? (extension.mappings as VariantMapping[])
		: []
}

/**
 * Builds every material a variant can put on a mesh, at load, because the
 * parser that can build one is gone once the load returns. GLTFLoader keeps
 * each primitive's mappings on its mesh's `userData` but only builds the
 * materials the primitives show by default.
 *
 * Each material goes through the same steps the loader's own does
 * (`assignFinalMaterial` for vertex colors, flat shading and derived
 * tangents, then the non-color vertex color rule), so a variant draws as the
 * default would have.
 */
async function attachMaterialVariants(
	result: GLTF,
	parser: GLTFParser
): Promise<void> {
	const declared = (
		parser.json.extensions?.[MATERIAL_VARIANTS_EXTENSION] as
			{ variants?: { name?: unknown }[] } | undefined
	)?.variants
	const names = declaredVariantNames(declared)
	if (names.length === 0) return

	for (const scene of result.scenes) {
		for (const mesh of meshesOf(scene)) {
			const mappings = mappingsOf(mesh)
			if (mappings.length === 0) continue

			const own = mesh.material
			const byVariant = new Map<number, Material>()
			for (const { material, variants } of mappings) {
				/*
				  A variant the file cannot build (a texture missing or that does
				  not decode) is left out: the model still opens on its own
				  materials, as it did before variants were read at all.
				*/
				try {
					mesh.material = await parser.getDependency('material', material)
				} catch {
					continue
				}
				parser.assignFinalMaterial(mesh)
				ignoreNonColorVertexColors(mesh)
				for (const variant of variants) {
					// The spec allows one mapping per variant; the first one wins.
					if (!byVariant.has(variant)) {
						byVariant.set(variant, mesh.material as Material)
					}
				}
			}
			mesh.material = own
			variantsOf.set(mesh, { names, own, byVariant })
		}
	}
}

/**
 * Registers the variants reader on a loader, run on every parse. Registered
 * after `registerNonColorVertexColors`, so the material a mesh keeps as its
 * own is already the one that rule leaves it.
 *
 * Named apart from the extension: GLTFLoader copies an extension onto
 * `userData` only when no plugin claims its name, and the mappings are read
 * from there.
 */
export function registerMaterialVariants(loader: GLTFLoader): void {
	loader.register((parser: GLTFParser): GLTFLoaderPlugin => ({
		name: 'vectreal_material_variants',
		afterRoot: (result: GLTF) => attachMaterialVariants(result, parser)
	}))
}

/**
 * Gives a clone of `source` the variants `source` can switch, mesh for mesh in
 * traversal order, which is the order a clone keeps. For a page that shows one
 * loaded model in several places, each a clone: every clone then switches its
 * own meshes, and shares the variant materials the way a clone shares the
 * rest of its materials.
 */
export function copyMaterialVariants(source: Object3D, clone: Object3D): void {
	const cloned = meshesOf(clone)
	meshesOf(source).forEach((mesh, index) => {
		const entry = variantsOf.get(mesh)
		const target = cloned[index]
		if (entry && target) variantsOf.set(target, entry)
	})
}

/**
 * The material variants a model can switch to, by name, in the file's order.
 *
 * Names are how a variant is addressed, as model-viewer does: they survive a
 * re-export that reorders the variants, and they are what a shopper sees. So
 * a variant without a name, or with the name of an earlier one, is left out
 * and cannot be chosen: the first variant of a name wins.
 *
 * Empty for a model whose file declares no variants, and for a clone of one
 * that `copyMaterialVariants` was not given (see `variantsOf`).
 */
export function listMaterialVariants(model: Object3D): string[] {
	for (const mesh of meshesOf(model)) {
		const entry = variantsOf.get(mesh)
		if (entry) return choosableVariantNames(entry.names)
	}
	return []
}

/**
 * Shows the variant named `name` on every mesh it maps, and the file's own
 * material on every other mesh, as the extension specifies. `null` shows the
 * file's own materials everywhere.
 *
 * Returns false, and changes nothing, for a name the model does not list.
 */
export function applyMaterialVariant(
	model: Object3D,
	name: null | string
): boolean {
	const entries = meshesOf(model).flatMap((mesh) => {
		const entry = variantsOf.get(mesh)
		return entry ? [{ mesh, entry }] : []
	})
	// Every mesh of one parse shares one list, so the first answers for all.
	const index =
		name === null ? -1 : (entries[0]?.entry.names.indexOf(name) ?? -1)
	if (name !== null && (name === '' || index === -1)) return false

	for (const { mesh, entry } of entries) {
		mesh.material = entry.byVariant.get(index) ?? entry.own
	}
	return true
}
