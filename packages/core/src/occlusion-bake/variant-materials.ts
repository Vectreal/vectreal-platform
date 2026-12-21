import { Primitive, type Material } from '@gltf-transform/core'

import type { Mapping, MappingList } from '@gltf-transform/extensions'

const VARIANTS = 'KHR_materials_variants'

/** A baked material and the parts it was baked on, as a bake target holds them. */
interface BakedGroup {
	material: Material
	primitives: readonly { primitive: Primitive }[]
}

/** A variant a baked part can switch to, and where its mapping sits. */
interface VariantUse {
	baked: Material
	primitive: Primitive
	list: MappingList
	mapping: Mapping
}

/** Every part a material is drawn on: as its own material, or by a variant. */
function partsDrawing(material: Material): Primitive[] {
	return material
		.listParents()
		.flatMap((parent) =>
			parent instanceof Primitive
				? [parent]
				: parent
						.listParents()
						.flatMap((list) =>
							list.listParents().filter((part) => part instanceof Primitive)
						)
		)
}

/**
 * The variant materials each baked material's map has to go on too, so a
 * part keeps its baked occlusion and light after a KHR_materials_variants
 * switch. A bake is drawn in a part's UVs, and a variant material on that
 * part reads the same UVs (`generated-uvs.ts` keeps every set a variant
 * reads), so the same map fits it.
 *
 * A variant material drawn only on one baked material's parts takes that
 * map. One also drawn elsewhere, on another baked material's parts or on a
 * part with no bake, would need two maps at once, so each baked material
 * gets its own copy of it, and its parts' mappings move to the copy. The
 * mapping lists they sit in are copied first when other parts share them.
 */
export function variantMaterialsFor(
	groups: readonly BakedGroup[]
): Map<Material, Material[]> {
	const bakedOn = new Map<Primitive, Material>()
	for (const { material, primitives } of groups) {
		for (const { primitive } of primitives) bakedOn.set(primitive, material)
	}

	const uses = new Map<Material, VariantUse[]>()
	for (const { material: baked, primitives } of groups) {
		for (const { primitive } of primitives) {
			const list = primitive.getExtension<MappingList>(VARIANTS)
			for (const mapping of list?.listMappings() ?? []) {
				const variant = mapping.getMaterial()
				if (!list || !variant || variant === baked) continue
				uses.set(variant, [
					...(uses.get(variant) ?? []),
					{ baked, primitive, list, mapping }
				])
			}
		}
	}

	const shared = new Map<Material, Material[]>()
	const share = (baked: Material, variant: Material) => {
		const list = shared.get(baked) ?? []
		if (!list.includes(variant)) shared.set(baked, [...list, variant])
	}
	// One copy of a shared mapping list per baked material, for all its parts.
	const ownLists = new Map<MappingList, Map<Material, MappingList>>()
	const ownList = ({ baked, primitive }: VariantUse) => {
		// The part's list now: an earlier variant may have moved it to a copy.
		const list = primitive.getExtension<MappingList>(VARIANTS)!
		const parts = list
			.listParents()
			.filter((parent): parent is Primitive => parent instanceof Primitive)
		if (parts.every((part) => bakedOn.get(part) === baked)) return list
		const copies = ownLists.get(list) ?? new Map<Material, MappingList>()
		ownLists.set(list, copies)
		let copy = copies.get(baked)
		if (!copy) {
			copy = list.clone()
			copies.set(baked, copy)
			for (const part of parts) {
				if (bakedOn.get(part) === baked) part.setExtension(VARIANTS, copy)
			}
		}
		return copy
	}

	for (const [variant, used] of uses) {
		const owners = new Set(
			partsDrawing(variant).map((part) => bakedOn.get(part) ?? null)
		)
		const [only] = owners
		if (owners.size === 1 && only) {
			share(only, variant)
			continue
		}
		for (const baked of new Set(used.map((use) => use.baked))) {
			const copy = variant.clone()
			for (const use of used.filter((entry) => entry.baked === baked)) {
				const list = ownList(use)
				// A mapping a list holds once, however many parts share the list.
				if (!list.listMappings().includes(use.mapping)) continue
				list
					.removeMapping(use.mapping)
					.addMapping(use.mapping.clone().setMaterial(copy))
			}
			share(baked, copy)
		}
	}
	// Once every variant has moved: a list left behind may hold several.
	disposeUnreached(uses)
	return shared
}

/**
 * Disposes what the copies left behind: a mapping no list holds, a list no
 * part has, and a variant no part draws any more. Each would still name the
 * variant, and keep it in the published file, which only drops what nothing
 * points at.
 */
function disposeUnreached(uses: ReadonlyMap<Material, VariantUse[]>): void {
	const used = [...uses.values()].flat()
	// Lists first: a list left without parts still holds its mappings.
	for (const { list } of used) {
		if (
			!list.isDisposed() &&
			!list.listParents().some((parent) => parent instanceof Primitive)
		) {
			list.dispose()
		}
	}
	for (const { mapping } of used) {
		if (!mapping.isDisposed() && mapping.listParents().length === 0) {
			mapping.dispose()
		}
	}
	for (const variant of uses.keys()) {
		if (partsDrawing(variant).length === 0) variant.dispose()
	}
}
