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

function stubCanvas(drawImage?: () => void) {
	const canvases: Drawn[] = []
	vi.stubGlobal('document', {
		createElement: () => {
			const drawn: Drawn = { fill: '' }
			canvases.push(drawn)
			const context = {
				fillStyle: '',
				globalCompositeOperation: 'source-over',
				fillRect() {
					drawn.fill = context.fillStyle
				},
				drawImage(_image: unknown, ...crop: number[]) {
					drawImage?.()
					drawn.crop = crop.slice(0, 4)
				}
			}
			return {
				width: 0,
				height: 0,
				getContext: () => context,
				toDataURL: () => JSON.stringify(drawn)
			}
		}
	})
	return canvases
}

/** A mesh of `count` vertices, every UV at (u, v). */
function meshOf(count: number, [u, v]: [number, number]) {
	const geometry = new BufferGeometry()
	geometry.setAttribute(
		'position',
		new Float32BufferAttribute(new Array(count * 3).fill(0), 3)
	)
	geometry.setAttribute(
		'uv',
		new Float32BufferAttribute(new Array(count).fill([u, v]).flat(), 2)
	)
	return new Mesh(geometry, new MeshStandardMaterial())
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
		stubCanvas(() => {
			throw new TypeError('compressed')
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

	it('has nothing for a model without variants', () => {
		stubCanvas()
		expect(materialVariantSwatches(meshOf(3, [0, 0]), 32)).toEqual({})
	})
})
