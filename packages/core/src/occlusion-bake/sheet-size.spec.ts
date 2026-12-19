import { BoxGeometry, DoubleSide, Ray, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { describe, expect, it } from 'vitest'

import {
	BAKE_FILE_BUDGET_BYTES,
	BAKE_GPU_BUDGET_BYTES,
	BAKE_TEXEL_BUDGET,
	MAX_SHEET_SIZE,
	MIN_SHEET_SIZE,
	sheetSide,
	sheetSurface,
	withinBudget,
	type SheetTriangles
} from './sheet-size'

const seen = { worldArea: 1, uvArea: 1, visibility: 0.5 }

describe("a bake map's side", () => {
	it('follows the surface it holds, at the density along the diagonal', () => {
		expect(sheetSide(seen, 512, 1)).toBe(512)
		// Four times the surface, twice the side.
		expect(sheetSide({ ...seen, worldArea: 4 }, 512, 1)).toBe(1024)
		// A bolt a hundredth of a panel takes the smallest map.
		expect(sheetSide({ ...seen, worldArea: 0.0001 }, 512, 1)).toBe(
			MIN_SHEET_SIZE
		)
		// The same surface in a larger scene is a smaller share of it.
		expect(sheetSide(seen, 512, 2)).toBe(256)
	})

	it('grows as its UVs cover less of the map', () => {
		expect(sheetSide({ ...seen, uvArea: 0.25 }, 512, 1)).toBe(1024)
	})

	it('gives a surface nothing outside sees a tenth of its texels', () => {
		const hidden = sheetSide({ ...seen, worldArea: 16, visibility: 0 }, 512, 1)
		const open = sheetSide({ ...seen, worldArea: 16 }, 512, 1)
		expect(open).toBe(2048)
		expect(hidden).toBe(512)
	})

	it('halves when a bake recovers at half the density', () => {
		expect(sheetSide(seen, 256, 1)).toBe(sheetSide(seen, 512, 1) / 2)
	})

	it('is a power of two within its bounds', () => {
		for (const worldArea of [0.3, 3, 30, 3000]) {
			const side = sheetSide({ ...seen, worldArea }, 512, 1)
			expect(Math.log2(side) % 1).toBe(0)
			expect(side).toBeLessThanOrEqual(MAX_SHEET_SIZE)
			expect(side).toBeGreaterThanOrEqual(MIN_SHEET_SIZE)
		}
		expect(sheetSide({ ...seen, worldArea: 0 }, 512, 1)).toBe(MIN_SHEET_SIZE)
	})
})

describe("a bake's budgets", () => {
	it('draws at most the texels its tighter budget allows', () => {
		// The file budget: 3 MB at 0.6 bytes a texel, under the GPU's 64 MB.
		expect(BAKE_TEXEL_BUDGET).toBeCloseTo(BAKE_FILE_BUDGET_BYTES / 0.6)
		expect(BAKE_TEXEL_BUDGET * ((4 * 4) / 3)).toBeLessThan(
			BAKE_GPU_BUDGET_BYTES
		)
	})

	it('halves the largest maps first until the bake fits', () => {
		// One largest map fits; with two more it is past the 5.2 M texels allowed.
		expect(withinBudget([MAX_SHEET_SIZE])).toEqual([MAX_SHEET_SIZE])
		expect(withinBudget([2048, 1024, 512])).toEqual([1024, 1024, 512])
		expect(withinBudget([2048, 2048, 512])).toEqual([1024, 1024, 512])
	})

	it('leaves a bake within it as it is', () => {
		expect(withinBudget([1024, 512])).toEqual([1024, 512])
	})

	it('stops at the smallest map', () => {
		expect(withinBudget([64, 64], 1)).toEqual([64, 64])
	})
})

/** A box's triangles, unit UVs per face, as a bake would read them. */
function box(size: number, at = new Vector3()): SheetTriangles {
	const geometry = new BoxGeometry(size, size, size).translate(at.x, at.y, at.z)
	return {
		positions: geometry.getAttribute('position').array,
		uvs: geometry.getAttribute('uv').array,
		indices: geometry.getIndex()!.array
	}
}

/** Whether a ray hits `geometry`, as the bake's BVH answers it. */
const blockedBy = (geometry: BoxGeometry) => {
	const bvh = new MeshBVH(geometry)
	const ray = new Ray()
	return (origin: number[], direction: number[]) => {
		ray.origin.fromArray(origin)
		ray.direction.fromArray(direction)
		return bvh.raycastFirst(ray, DoubleSide) !== null
	}
}

describe("a bake map's surface", () => {
	it('measures the world and UV area its triangles cover', () => {
		const surface = sheetSurface([box(1)], () => false, 1e-3)
		expect(surface.worldArea).toBeCloseTo(6)
		// Six faces each on the whole UV square overlap: at most 1.
		expect(surface.uvArea).toBe(1)
	})

	it('sees an open surface from about half the sphere, an enclosed one from none', () => {
		// The box's own faces block the rays that go into it.
		const open = sheetSurface(
			[box(1)],
			blockedBy(new BoxGeometry(1, 1, 1)),
			1e-3
		)
		expect(open.visibility).toBeGreaterThan(0.4)
		expect(open.visibility).toBeLessThan(0.6)

		const enclosed = sheetSurface(
			[box(1)],
			blockedBy(new BoxGeometry(10, 10, 10)),
			1e-3
		)
		expect(enclosed.visibility).toBe(0)

		expect(sheetSurface([box(1)], () => false, 1e-3).visibility).toBe(1)
	})
})
