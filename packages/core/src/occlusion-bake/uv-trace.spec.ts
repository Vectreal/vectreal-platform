/**
 * A UV set laid out for the bake holds only the materials whose own UVs could
 * not take one, often a single small part such as a lens. Its map is sized by
 * how many materials it holds, so one part gets one material's map rather
 * than one sixteen times its size.
 */
import { Document } from '@gltf-transform/core'
import { BufferAttribute, BufferGeometry } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { describe, expect, it } from 'vitest'

import { MIN_SHEET_SIZE } from './sheet-size'
import { layoutMapSize, sheetsOf, sizedSheets } from './uv-trace'

import type { OcclusionBakeTarget } from './plan'

const targets = (onOwnUvs: number, onLayout: number): OcclusionBakeTarget[] => {
	const document = new Document()
	const target = (texCoord: number) => ({
		material: document.createMaterial(),
		primitives: [],
		texCoord
	})
	return [
		...Array.from({ length: onOwnUvs }, () => target(0)),
		...Array.from({ length: onLayout }, () => target(1))
	]
}

describe('the maps a bake draws', () => {
	it('gives a layout that holds one material one material’s map', () => {
		const sheets = sheetsOf(targets(3, 1), 512)
		expect(sheets.map(({ texCoord, size }) => [texCoord, size])).toEqual([
			[0, 512],
			[0, 512],
			[0, 512],
			[1, 512]
		])
	})

	it('grows a layout’s map with the materials on it, up to four times a side', () => {
		const layoutSize = (materials: number) =>
			sheetsOf(targets(0, materials), 512).map(({ size }) => size)
		expect(layoutSize(2)).toEqual([1024])
		expect(layoutSize(4)).toEqual([1024])
		expect(layoutSize(5)).toEqual([2048])
		expect(layoutSize(40)).toEqual([2048])
	})

	it('keeps every material on a layout on its one map', () => {
		const [sheet] = sheetsOf(targets(0, 3), 512)
		expect(sheet.materials).toHaveLength(3)
	})

	it('halves a layout’s map with the material’s map when a bake recovers at lower detail', () => {
		expect(layoutMapSize(256, 1)).toBe(256)
		expect(layoutMapSize(256, 16)).toBe(1024)
	})
})

/** A square of `side` world units at the origin, on the whole UV square. */
function square(document: Document, side: number) {
	const vec = (type: 'VEC2' | 'VEC3', values: number[]) =>
		document.createAccessor().setType(type).setArray(new Float32Array(values))
	return document
		.createPrimitive()
		.setAttribute(
			'POSITION',
			vec('VEC3', [0, 0, 0, side, 0, 0, side, side, 0, 0, side, 0])
		)
		.setAttribute('TEXCOORD_0', vec('VEC2', [0, 0, 1, 0, 1, 1, 0, 1]))
		.setIndices(
			document
				.createAccessor()
				.setType('SCALAR')
				.setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
		)
}

describe('the size each map is drawn at, by texel density', () => {
	it('gives a panel the density it asks for and a bolt the smallest map', () => {
		const document = new Document()
		const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
		const sheet = (side: number): OcclusionBakeTarget => {
			const material = document.createMaterial()
			const primitive = square(document, side).setMaterial(material)
			const mesh = document.createMesh().addPrimitive(primitive)
			return {
				material,
				texCoord: 0,
				primitives: [
					{
						node: document.createNode().setMesh(mesh),
						mesh,
						primitive,
						material,
						worldMatrix: identity,
						animated: false
					}
				]
			}
		}
		// Nothing blocks: the occluders are one far-off triangle.
		const far = new BufferGeometry().setAttribute(
			'position',
			new BufferAttribute(
				new Float32Array([90, 90, 90, 91, 90, 90, 90, 91, 90]),
				3
			)
		)
		const [panel, bolt] = sizedSheets(
			sheetsOf([sheet(1), sheet(0.01)], 512),
			512,
			1,
			new MeshBVH(far)
		)
		expect(panel.size).toBe(512)
		expect(bolt.size).toBe(MIN_SHEET_SIZE)
	})
})
