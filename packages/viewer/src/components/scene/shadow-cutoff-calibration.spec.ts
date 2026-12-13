import { describe, expect, it } from 'vitest'

import { calibratedAlphaTest, litShare } from './shadow-cutoff-calibration'

describe('calibratedAlphaTest', () => {
	it('scales the lit brightness by the trim', () => {
		expect(calibratedAlphaTest(4, 0.5)).toBe(2)
	})

	it('clamps to the safe band', () => {
		expect(calibratedAlphaTest(0.2, 1)).toBe(1)
		expect(calibratedAlphaTest(20, 1)).toBe(6)
	})

	it('gives no value for a degenerate measurement', () => {
		expect(calibratedAlphaTest(0, 1)).toBeNull()
		expect(calibratedAlphaTest(-1, 1)).toBeNull()
	})
})

describe('litShare', () => {
	it('is the mean cosine of the lights to the zenith', () => {
		expect(litShare([[0, 5, 0]])).toBe(1)
		expect(litShare([[3, 4, 0]])).toBeCloseTo(0.8)
		expect(
			litShare([
				[0, 2, 0],
				[2, 0, 0]
			])
		).toBeCloseTo(0.5)
	})

	it('counts nothing from a light below the horizon or at the origin', () => {
		expect(
			litShare([
				[0, -3, 0],
				[0, 0, 0]
			])
		).toBe(0)
	})

	it('is zero with no lights', () => {
		expect(litShare([])).toBe(0)
	})
})
