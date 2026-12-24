/**
 * Each variant's swatch: which mesh stands for it, where its texture is
 * cropped, and the factor alone where no texture can be drawn. The canvas is
 * a recording stand-in, so the spec reads what would be drawn.
 */
import {
	BufferGeometry,
	Float32BufferAttribute,
	Group,
	Mesh,
	MeshStandardMaterial,
	Texture
} from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { variantsOf } from '../model-loader/material-variant-names'
import { materialVariantSwatches } from './material-swatches'

interface Drawn {
	fill: string
	crop?: number[]
}

/** `drawImage` stands in for a draw that throws; `taint` for another origin's image. */
function stubCanvas({
	drawImage,
	taint
}: { drawImage?: () => void; taint?: boolean } = {}) {
	const canvases: Drawn[] = []
	vi.stubGlobal('document', {
		createElement: () => {
			const drawn: Drawn = { fill: '' }
			let tainted = false
			canvases.push(drawn)
			const context = {
				fillStyle: '',
				globalCompositeOperation: 'source-over',
				fillRect() {
					drawn.fill = context.fillStyle
				},
				drawImage(_image: unknown, ...crop: number[]) {
					drawImage?.()
					tainted = Boolean(taint)
					drawn.crop = crop.slice(0, 4)
				}
			}
			return {
				width: 0,
				height: 0,
				getContext: () => context,
				toDataURL: () => {
					if (tainted) throw new DOMException('tainted', 'SecurityError')
					return JSON.stringify(drawn)
				}
			}
		}
	})
	return canvases
}

/** A mesh with a vertex at each UV, in the UV set named `set`. */
function meshAt(uvs: [number, number][], set = 'uv') {
	const geometry = new BufferGeometry()
	geometry.setAttribute(
		'position',
		new Float32BufferAttribute(new Array(uvs.length * 3).fill(0), 3)
	)
	geometry.setAttribute(set, new Float32BufferAttribute(uvs.flat(), 2))
	return new Mesh(geometry, new MeshStandardMaterial())
}

/** A mesh of `count` vertices, every UV at (u, v). */
const meshOf = (count: number, uv: [number, number]) =>
	meshAt(new Array(count).fill(uv))

/** The crop of a one-variant mesh's swatch. */
function cropOf(mesh: Mesh, material: MeshStandardMaterial) {
	variantsOf.set(mesh, {
		names,
		own: mesh.material,
		byVariant: new Map([[0, material]])
	})
	const { crop } = JSON.parse(materialVariantSwatches(mesh, 32)['Mango Velvet'])
	// UVs are float32: whole pixels are what the spec reads.
	return (crop as number[]).map(Math.round)
}

function textured(color: number, width = 800, height = 800) {
	const map = new Texture({ width, height })
	map.flipY = false
	return new MeshStandardMaterial({ color, map })
}

const names = ['Mango Velvet', 'Peacock Velvet']

afterEach(() => vi.unstubAllGlobals())

describe('materialVariantSwatches', () => {
	it('crops the texture of the mesh with the most vertices, where its UVs sit, times its factor', () => {
		stubCanvas()
		const fabric = meshOf(100, [0.25, 0.75])
		const legs = meshOf(10, [0.5, 0.5])
		variantsOf.set(fabric, {
			names,
			own: fabric.material,
			byVariant: new Map([
				[0, textured(0xffffff)],
				[1, textured(0x00ffff)]
			])
		})
		variantsOf.set(legs, {
			names,
			own: legs.material,
			byVariant: new Map([[0, textured(0x000000)]])
		})
		const model = new Group().add(legs, fabric)

		const swatches = materialVariantSwatches(model, 32)

		// A side of 100 (an eighth of 800) centered on (200, 600).
		expect(JSON.parse(swatches['Mango Velvet'])).toEqual({
			fill: '#ffffff',
			crop: [150, 550, 100, 100]
		})
		expect(JSON.parse(swatches['Peacock Velvet']).fill).toBe('#00ffff')
	})

	it('keeps the crop inside the texture, and reads a flipped texture from the bottom', () => {
		stubCanvas()
		const mesh = meshOf(3, [0.99, 0.99])
		const material = textured(0xffffff)
		material.map!.flipY = true
		variantsOf.set(mesh, {
			names,
			own: mesh.material,
			byVariant: new Map([[0, material]])
		})

		const swatch = materialVariantSwatches(mesh, 32)['Mango Velvet']

		// u at the right edge clamps; v of 0.99 flipped is the top.
		expect(JSON.parse(swatch).crop).toEqual([700, 0, 100, 100])
	})

	it('shows the factor alone without a texture, or with one a canvas cannot draw', () => {
		stubCanvas({
			drawImage: () => {
				throw new TypeError('compressed')
			}
		})
		const mesh = meshOf(3, [0.5, 0.5])
		variantsOf.set(mesh, {
			names,
			own: mesh.material,
			byVariant: new Map([
				[0, new MeshStandardMaterial({ color: 0xff0000 })],
				[1, textured(0x0000ff)]
			])
		})

		const swatches = materialVariantSwatches(mesh, 32)

		expect(JSON.parse(swatches['Mango Velvet'])).toEqual({ fill: '#ff0000' })
		expect(JSON.parse(swatches['Peacock Velvet'])).toEqual({ fill: '#0000ff' })
	})

	it('shows the factor alone for a texture from another origin, on a canvas it has not tainted', () => {
		stubCanvas({ taint: true })
		const mesh = meshOf(3, [0.5, 0.5])
		variantsOf.set(mesh, {
			names,
			own: mesh.material,
			byVariant: new Map([[0, textured(0x00ff00)]])
		})

		expect(
			JSON.parse(materialVariantSwatches(mesh, 32)['Mango Velvet'])
		).toEqual({ fill: '#00ff00' })
	})

	it('centers on a vertex of the mesh, never between its islands', () => {
		stubCanvas()
		// Two islands whose mean, (0.65, 0.65), the mesh never samples.
		const mesh = meshAt([
			[0.1, 0.1],
			[0.9, 0.9],
			[0.95, 0.95]
		])

		// The vertex nearest the mean is (0.9, 0.9): 720, less half a side.
		expect(cropOf(mesh, textured(0xffffff))).toEqual([670, 670, 100, 100])
	})

	it('reads the UV set the map names, through the map’s own transform', () => {
		stubCanvas()
		const mesh = meshAt([[0.2, 0.2]], 'uv1')
		const material = textured(0xffffff)
		material.map!.channel = 1
		material.map!.offset.set(0.25, 0.25)

		// (0.2, 0.2) moved by the offset is (0.45, 0.45): 360, less half a side.
		expect(cropOf(mesh, material)).toEqual([310, 310, 100, 100])
	})

	it('has nothing for a model without variants', () => {
		stubCanvas()
		expect(materialVariantSwatches(meshOf(3, [0, 0]), 32)).toEqual({})
	})
})
