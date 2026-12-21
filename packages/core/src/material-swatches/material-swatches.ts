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
	type MeshVariants,
	choosableVariantNames,
	variantsOf
} from '../model-loader/material-variant-names'

import type { Color, Material, Mesh, Object3D, Texture } from 'three'

/** The part of a texture's side a swatch shows: enough to read a weave. */
const CROP = 1 / 8

interface ColoredMaterial extends Material {
	color?: Color
	map?: null | Texture
}

/** Where the mesh samples its texture: the mean of its UVs, wrapped into 0 to 1. */
function meanUv(mesh: Mesh): [number, number] {
	const uv = mesh.geometry.getAttribute('uv')
	if (!uv?.count) return [0.5, 0.5]
	let u = 0
	let v = 0
	for (let i = 0; i < uv.count; i++) {
		u += uv.getX(i)
		v += uv.getY(i)
	}
	const wrap = (x: number) => x - Math.floor(x)
	return [wrap(u / uv.count), wrap(v / uv.count)]
}

function vertexCount(mesh: Mesh): number {
	return mesh.geometry.getAttribute('position')?.count ?? 0
}

/** One swatch, or undefined for a material with no base color to show. */
function drawSwatch(
	material: ColoredMaterial,
	mesh: Mesh,
	size: number
): string | undefined {
	if (!material.color) return undefined
	const flat = () => {
		const canvas = document.createElement('canvas')
		canvas.width = canvas.height = size
		const context = canvas.getContext('2d')
		if (!context) return undefined
		context.fillStyle = `#${material.color?.getHexString()}`
		context.fillRect(0, 0, size, size)
		return { canvas, context }
	}
	const base = flat()
	if (!base) return undefined
	const image = material.map?.image as
		undefined | { width?: number; height?: number }
	const { width, height } = image ?? {}
	if (!material.map || !width || !height) return base.canvas.toDataURL()
	/*
	  The base color texture times its factor, as the material shades it. A
	  texture a 2D canvas cannot draw (a compressed one) throws here, and one
	  from another origin taints the canvas, which throws on reading it: both
	  keep the factor alone.
	*/
	try {
		const side = Math.min(width, height) * CROP
		const [u, v] = meanUv(mesh)
		const x = Math.min(Math.max(u * width - side / 2, 0), width - side)
		const y = (material.map.flipY ? 1 - v : v) * height - side / 2
		base.context.globalCompositeOperation = 'multiply'
		base.context.drawImage(
			image as CanvasImageSource,
			x,
			Math.min(Math.max(y, 0), height - side),
			side,
			side,
			0,
			0,
			size,
			size
		)
		return base.canvas.toDataURL()
	} catch {
		return flat()?.canvas.toDataURL()
	}
}

/**
 * Each material variant's swatch, `size` pixels square, as a data URL by the
 * variant's name: a crop of its base color texture where the mesh samples it,
 * times its base color factor, or the factor alone without a texture.
 *
 * The mesh a variant changes with the most vertices stands for it, so a chair
 * shows its fabric, not its legs. Sheen and other layers are not shown: a
 * crop of the base color cannot show them. A variant with no base color has
 * no swatch. Browser only: it draws on a 2D canvas.
 */
export function materialVariantSwatches(
	model: Object3D,
	size: number
): Record<string, string> {
	const meshes: { mesh: Mesh; entry: MeshVariants }[] = []
	model.traverse((node) => {
		const entry = variantsOf.get(node as Mesh)
		if (entry) meshes.push({ mesh: node as Mesh, entry })
	})
	const names = meshes[0]?.entry.names ?? []
	const swatches: Record<string, string> = {}
	for (const name of choosableVariantNames(names)) {
		const index = names.indexOf(name)
		let shown: undefined | { mesh: Mesh; material: Material }
		for (const { mesh, entry } of meshes) {
			const material = entry.byVariant.get(index)
			if (material && (!shown || vertexCount(mesh) > vertexCount(shown.mesh))) {
				shown = { mesh, material }
			}
		}
		const swatch = shown && drawSwatch(shown.material, shown.mesh, size)
		if (swatch) swatches[name] = swatch
	}
	return swatches
}
