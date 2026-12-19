import { describe, expect, it } from 'vitest'

import { smoothBake, type BakeGuide } from './smooth'

const SIZE = 32
/** Texel width on the model: 1 cm. */
const STEP = 0.01

/** A guide where `place` gives each covered texel's position and normal. */
function guide(
	place: (x: number, y: number) => { at: number[]; normal: number[] } | null
): BakeGuide {
	const positions = new Float32Array(SIZE * SIZE * 4)
	const normals = new Float32Array(SIZE * SIZE * 4)
	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) {
			const texel = place(x, y)
			if (!texel) continue
			const i = (y * SIZE + x) * 4
			positions.set([...texel.at, 1], i)
			normals.set([...texel.normal, 0], i)
		}
	}
	return { positions, normals }
}

const flat = guide((x, y) => ({
	at: [x * STEP, y * STEP, 0],
	normal: [0, 0, 1]
}))

/** Grey texels, `value(x, y)` in each channel, opaque. */
function pixels(value: (x: number, y: number) => number) {
	const out = new Uint8Array(SIZE * SIZE * 4)
	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) {
			const v = value(x, y)
			out.set([v, v, v, 255], (y * SIZE + x) * 4)
		}
	}
	return out
}

const at = (image: Uint8Array, x: number, y: number) =>
	image[(y * SIZE + x) * 4]

/** Standard deviation of the inner texels, away from the map's edge. */
function spread(image: Uint8Array) {
	const values: number[] = []
	for (let y = 4; y < SIZE - 4; y++) {
		for (let x = 4; x < SIZE - 4; x++) values.push(at(image, x, y))
	}
	const mean = values.reduce((a, b) => a + b, 0) / values.length
	return {
		mean,
		deviation: Math.sqrt(
			values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length
		)
	}
}

describe('smoothing a bake', () => {
	it('takes the grain out of a surface the rays saw as evenly open', async () => {
		let seed = 7
		const noise = () =>
			((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 80
		const noisy = pixels(() => Math.round(128 + noise()))
		const before = spread(noisy)
		const after = spread(await smoothBake(noisy, SIZE, flat))
		expect(after.deviation).toBeLessThan(before.deviation / 4)
		expect(Math.abs(after.mean - before.mean)).toBeLessThan(2)
	})

	it('keeps a crease: texels facing another way are not averaged in', async () => {
		// Left half the floor, right half a wall rising from its edge.
		const crease = guide((x, y) =>
			x < SIZE / 2
				? { at: [x * STEP, y * STEP, 0], normal: [0, 0, 1] }
				: {
						at: [(SIZE / 2) * STEP, y * STEP, (x - SIZE / 2) * STEP],
						normal: [-1, 0, 0]
					}
		)
		const image = await smoothBake(
			pixels((x) => (x < SIZE / 2 ? 0 : 255)),
			SIZE,
			crease
		)
		expect(at(image, SIZE / 2 - 1, 10)).toBe(0)
		expect(at(image, SIZE / 2, 10)).toBe(255)
	})

	it('keeps islands apart that only neighbor in the map', async () => {
		// The right half is another part, a meter away on the model.
		const islands = guide((x, y) => ({
			at: [x * STEP + (x < SIZE / 2 ? 0 : 1), y * STEP, 0],
			normal: [0, 0, 1]
		}))
		const image = await smoothBake(
			pixels((x) => (x < SIZE / 2 ? 0 : 255)),
			SIZE,
			islands
		)
		expect(at(image, SIZE / 2 - 1, 10)).toBe(0)
		expect(at(image, SIZE / 2, 10)).toBe(255)
	})

	it('keeps a step: a surface a few texels below is not averaged in', async () => {
		const step = guide((x, y) => ({
			at: [x * STEP, y * STEP, x < SIZE / 2 ? 0 : -3 * STEP],
			normal: [0, 0, 1]
		}))
		const image = await smoothBake(
			pixels((x) => (x < SIZE / 2 ? 255 : 0)),
			SIZE,
			step
		)
		expect(at(image, SIZE / 2 - 1, 10)).toBe(255)
		expect(at(image, SIZE / 2, 10)).toBe(0)
	})

	it('leaves texels no triangle covers as they are', async () => {
		const half = guide((x, y) =>
			x < SIZE / 2 ? { at: [x * STEP, y * STEP, 0], normal: [0, 0, 1] } : null
		)
		const image = pixels((x) => (x < SIZE / 2 ? 200 : 9))
		const smoothed = await smoothBake(image, SIZE, half)
		expect(at(smoothed, SIZE / 2 + 1, 10)).toBe(9)
		expect(at(smoothed, SIZE / 2 - 1, 10)).toBe(200)
	})

	it('keeps a texel whose normal is undefined as it was', async () => {
		const flatless = guide((x, y) => ({
			at: [x * STEP, y * STEP, 0],
			normal: x === 10 && y === 10 ? [0, 0, 0] : [0, 0, 1]
		}))
		const image = await smoothBake(
			pixels(() => 180),
			SIZE,
			flatless
		)
		expect(at(image, 10, 10)).toBe(180)
	})

	it('yields every few rows, so a large map reports as it goes', async () => {
		const side = 96
		const positions = new Float32Array(side * side * 4)
		const normals = new Float32Array(side * side * 4)
		for (let i = 0; i < side * side; i++) {
			positions.set(
				[(i % side) * STEP, Math.floor(i / side) * STEP, 0, 1],
				i * 4
			)
			normals.set([0, 0, 1, 0], i * 4)
		}
		let yields = 0
		await smoothBake(
			new Uint8Array(side * side * 4).fill(200),
			side,
			{ positions, normals },
			async () => {
				yields++
			}
		)
		// After rows 32 and 64.
		expect(yields).toBe(2)
	})
})
