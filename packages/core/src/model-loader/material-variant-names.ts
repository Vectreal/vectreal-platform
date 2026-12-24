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

/*
  Apart from the loader plugin, so the GLB reader in `material-overrides`
  reads names by the same rule without loading three, and the swatches in
  `material-swatches` read the variants without loading the plugin.
*/

import type { Material, Mesh } from 'three'

export const MATERIAL_VARIANTS_EXTENSION = 'KHR_materials_variants'

/**
 * The names a glTF's `KHR_materials_variants` declares, by variant index,
 * with '' for one without a name. Empty when it declares none.
 */
export function declaredVariantNames(declared: unknown): string[] {
	if (!Array.isArray(declared)) return []
	return declared.map((variant) =>
		typeof variant?.name === 'string' ? variant.name : ''
	)
}

/**
 * The variants that can be chosen, by name, in the file's order: a variant
 * without a name, or with the name of an earlier one, is left out, because a
 * name is how a variant is addressed and the first variant of a name wins.
 */
export function choosableVariantNames(names: readonly string[]): string[] {
	return [...new Set(names.filter(Boolean))]
}

export interface MeshVariants {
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
export const variantsOf = new WeakMap<Mesh, MeshVariants>()
