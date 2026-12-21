import {
	Color,
	DataTexture,
	LinearMipmapLinearFilter,
	Mesh,
	MeshLambertMaterial,
	NearestFilter,
	RepeatWrapping,
	SRGBColorSpace,
	Texture
} from 'three'

import type { Material, Object3D } from 'three'

/**
 * What the checker measures:
 * - `layout`: the author's own UVs (UV0) at a fixed size, so stretched,
 *   squashed or uneven squares show how the textures are laid out;
 * - `density`: squares sized by each material's base color image, so a
 *   low-resolution part reads as large squares;
 * - `finish`: the studio finish's UV set, sized by each light map.
 */
export type UvCheckMode = 'layout' | 'density' | 'finish'

/** Squares across one UV unit in `layout`. */
const LAYOUT_CELLS = 16
/** Image pixels one square covers in `density`. */
const DENSITY_TEXELS_PER_CELL = 32
/**
 * Light map pixels one square covers in `finish`. Fewer than `density`, since
 * light maps are a fraction of a color image's size.
 */
const FINISH_TEXELS_PER_CELL = 8

/** Where a material's checker reads, and how many squares cross one UV unit. */
export interface CheckerLayout {
	channel: number
	cells: number
}

/** A texture `material` holds in `slot`, if any. */
const textureIn = (material: Material, slot: string): Texture | null => {
	const texture: unknown = Reflect.get(material, slot)
	return texture instanceof Texture ? texture : null
}

/** The width of a texture's image, once it has one. */
const widthOf = (texture: Texture | null): number | null => {
	const width: unknown = texture?.image
		? Reflect.get(texture.image, 'width')
		: undefined
	return typeof width === 'number' && width > 0 ? width : null
}

/**
 * The checker `material` shows in `mode`, or null for a plain surface: in
 * `density`, a material with no color image has no pixels to measure. In
 * `finish`, a material the bake gave no light map shows the `layout` checker.
 */
export function checkerLayout(
	material: Material,
	mode: UvCheckMode
): CheckerLayout | null {
	if (mode === 'density') {
		const map = textureIn(material, 'map')
		const width = widthOf(map)
		return map && width
			? { channel: map.channel, cells: width / DENSITY_TEXELS_PER_CELL }
			: null
	}
	if (mode === 'finish') {
		const lightMap = textureIn(material, 'lightMap')
		const width = widthOf(lightMap)
		if (lightMap && width) {
			return {
				channel: lightMap.channel,
				cells: width / FINISH_TEXELS_PER_CELL
			}
		}
	}
	return { channel: 0, cells: LAYOUT_CELLS }
}

/*
  One square of each shade, repeated by each material's own copy. Nearest
  when close, so the edges stay sharp; mipmapped when far, so a dense checker
  fades to grey instead of shimmering.
*/
const LIGHT = [232, 232, 232, 255]
const DARK = [92, 92, 92, 255]
const CHECKER = new DataTexture(
	new Uint8Array([...LIGHT, ...DARK, ...DARK, ...LIGHT]),
	2,
	2
)
CHECKER.colorSpace = SRGBColorSpace
CHECKER.wrapS = CHECKER.wrapT = RepeatWrapping
CHECKER.magFilter = NearestFilter
CHECKER.minFilter = LinearMipmapLinearFilter
CHECKER.generateMipmaps = true
CHECKER.needsUpdate = true

/** The plain grey a material without a checker shows. */
const PLAIN = new Color('#a3a3a3')

/**
 * A lit checker standing in for `material`. It keeps what decides which
 * pixels draw (its cut-out, its sides, its transparency), so the outline on
 * screen stays the model's.
 */
function checkerFor(
	material: Material,
	mode: UvCheckMode
): MeshLambertMaterial {
	const layout = checkerLayout(material, mode)
	const checker = new MeshLambertMaterial({
		name: material.name,
		side: material.side,
		alphaTest: material.alphaTest,
		alphaMap: textureIn(material, 'alphaMap'),
		transparent: material.transparent,
		opacity: material.opacity,
		visible: material.visible
	})
	// Where the Publisher keeps a material's cast and receive shadow choice.
	checker.userData = material.userData
	if (layout) {
		const map = CHECKER.clone()
		map.channel = layout.channel
		// Two squares per repeat of the 2×2 image.
		map.repeat.setScalar(layout.cells / 2)
		checker.map = map
	} else {
		checker.color.copy(PLAIN)
	}
	return checker
}

/**
 * Each checked mesh's own material, while a checker stands in for it. Read
 * through `ownMaterial`, so a model freed while checked frees its own
 * materials rather than the checkers.
 */
const checked = new WeakMap<Mesh, Mesh['material']>()

/** The material `mesh` is drawn with when nothing is checked. */
export const ownMaterial = (mesh: Mesh): Mesh['material'] =>
	checked.get(mesh) ?? mesh.material

/**
 * Shows a checker on every mesh of `model` in place of its materials, one
 * checker per material, since squares and UV set differ by material. Returns
 * what puts every original back and frees the checkers. The scene keeps its
 * meshes; only their `material` changes, never `scene.overrideMaterial`,
 * which would take one material for all.
 */
export function showUvChecker(model: Object3D, mode: UvCheckMode): () => void {
	const checkers = new Map<Material, MeshLambertMaterial>()
	const swap = (material: Material) => {
		let checker = checkers.get(material)
		if (!checker) {
			checker = checkerFor(material, mode)
			checkers.set(material, checker)
		}
		return checker
	}
	const originals: Array<[Mesh, Mesh['material']]> = []
	model.traverse((object) => {
		if (!(object instanceof Mesh)) return
		const material: Mesh['material'] = object.material
		originals.push([object, material])
		checked.set(object, material)
		object.material = Array.isArray(material)
			? material.map(swap)
			: swap(material)
	})
	return () => {
		for (const [mesh, material] of originals) {
			mesh.material = material
			checked.delete(mesh)
		}
		for (const checker of checkers.values()) {
			checker.map?.dispose()
			checker.dispose()
		}
	}
}
