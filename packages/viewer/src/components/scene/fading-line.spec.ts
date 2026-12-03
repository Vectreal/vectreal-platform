import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { FADE_LIT, FADE_REST, fadedPath } from './fading-line'

const from = new Vector3(0, 0, 0)
const to = new Vector3(10, 0, 0)

describe('a whole guide', () => {
	it('draws all of its path with no fade', () => {
		const source = readFileSync(
			join(import.meta.dirname, 'fading-line.tsx'),
			'utf8'
		)
		expect(source).toMatch(
			/whole\s*\?\s*\{ points: \[\.\.\.path\], alphas: path\.map\(\(\) => 1\) \}\s*:\s*fadedPath\(path, reach\)/
		)
	})
})

describe('fadedPath', () => {
	it('draws from the start out to `reach` of the length', () => {
		const { points } = fadedPath([from, to], FADE_REST)
		expect(points[0].distanceTo(from)).toBe(0)
		expect(points.at(-1)!.x).toBeCloseTo(2.5)
	})

	it('is whole at the start and gone at its end, falling all the way', () => {
		const { alphas } = fadedPath([from, to], FADE_REST)
		expect(alphas[0]).toBe(1)
		expect(alphas.at(-1)).toBeCloseTo(0)
		for (let index = 1; index < alphas.length; index++) {
			expect(alphas[index]).toBeLessThan(alphas[index - 1])
		}
	})

	it('follows a bent path', () => {
		const corner = new Vector3(4, 0, 0)
		const end = new Vector3(4, 4, 0)
		const { points } = fadedPath([from, corner, end], 0.75)
		expect(points.at(-1)!.distanceTo(new Vector3(4, 2, 0))).toBeCloseTo(0)
		for (const point of points) {
			expect(point.y === 0 || point.x === 4).toBe(true)
		}
	})

	it('reaches farther while lit', () => {
		expect(FADE_LIT).toBeGreaterThan(FADE_REST)
		expect(fadedPath([from, to], FADE_LIT).points.at(-1)!.x).toBeCloseTo(4)
	})

	it('draws nothing for a line with no length', () => {
		expect(fadedPath([from, from.clone()], FADE_REST).points).toEqual([])
	})
})
