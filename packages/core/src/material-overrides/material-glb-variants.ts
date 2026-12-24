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

import { readGlbJson } from '../model-loader/glb-extensions'
import {
	MATERIAL_VARIANTS_EXTENSION,
	choosableVariantNames,
	declaredVariantNames
} from '../model-loader/material-variant-names'
import { record } from './material-description'

export interface GlbMaterialVariants {
	/** The variants that can be chosen, by name, in the file's order. */
	names: string[]
	/**
	 * The materials, by their index in the file, that the model shows with
	 * each choosable name, and with `null` for its own materials.
	 */
	shown: ReadonlyMap<string | null, ReadonlySet<number>>
}

interface PrimitiveVariants {
	own: number | undefined
	/** The material each variant index puts on the primitive. */
	byVariant: Map<number, number>
}

const isIndex = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value >= 0

function primitivesOf(json: Record<string, unknown>): PrimitiveVariants[] {
	const meshes = Array.isArray(json['meshes']) ? json['meshes'] : []
	return meshes.flatMap((mesh) => {
		const primitives = record(mesh)['primitives']
		if (!Array.isArray(primitives)) return []
		return primitives.map((entry) => {
			const primitive = record(entry)
			const mappings = record(
				record(primitive['extensions'])[MATERIAL_VARIANTS_EXTENSION]
			)['mappings']
			const byVariant = new Map<number, number>()
			for (const mapping of Array.isArray(mappings) ? mappings : []) {
				const { material, variants } = record(mapping)
				if (!isIndex(material) || !Array.isArray(variants)) continue
				for (const variant of variants) {
					// The spec allows one mapping per variant; the first one wins.
					if (isIndex(variant) && !byVariant.has(variant)) {
						byVariant.set(variant, material)
					}
				}
			}
			const own = primitive['material']
			return { own: isIndex(own) ? own : undefined, byVariant }
		})
	})
}

/**
 * A GLB's material variants, read from its JSON chunk alone, as the viewer
 * switches them: a primitive shows the material its mapping gives the chosen
 * variant, and its own material otherwise. A name is the first variant of
 * that name, as `applyMaterialVariant` addresses it.
 *
 * Null when the bytes are not a GLB or the file declares no variants.
 */
export function describeGlbMaterialVariants(
	bytes: Uint8Array
): GlbMaterialVariants | null {
	const json = record(readGlbJson(bytes))
	const declared = declaredVariantNames(
		record(record(json['extensions'])[MATERIAL_VARIANTS_EXTENSION])['variants']
	)
	if (declared.length === 0) return null

	const primitives = primitivesOf(json)
	const shownWith = (variant: number) =>
		new Set(
			primitives.flatMap(({ own, byVariant }) => {
				const material = byVariant.get(variant) ?? own
				return material === undefined ? [] : [material]
			})
		)
	const names = choosableVariantNames(declared)
	const shown = new Map<string | null, ReadonlySet<number>>([
		[null, shownWith(-1)]
	])
	for (const name of names) shown.set(name, shownWith(declared.indexOf(name)))
	return { names, shown }
}
