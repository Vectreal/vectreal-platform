/**
 * A full-bleed story fades in from the page as its stage pins and out as the
 * runway leaves, and shows whole between (`stageFade`).
 */
import { describe, expect, it } from 'vitest'

import { stageFade } from './use-scroll-stations'

describe('stageFade', () => {
	const TRAVEL = 2700
	const RAMP = 450

	it('is hidden until the stage is a ramp away from its pin, and whole once pinned', () => {
		expect(stageFade(900, TRAVEL, RAMP)).toBe(0)
		expect(stageFade(450, TRAVEL, RAMP)).toBe(0)
		expect(stageFade(225, TRAVEL, RAMP)).toBe(0.5)
		expect(stageFade(0, TRAVEL, RAMP)).toBe(1)
	})

	it('stays whole through the runway, then fades out over a ramp', () => {
		expect(stageFade(-TRAVEL, TRAVEL, RAMP)).toBe(1)
		expect(stageFade(-TRAVEL - 225, TRAVEL, RAMP)).toBe(0.5)
		expect(stageFade(-TRAVEL - 900, TRAVEL, RAMP)).toBe(0)
	})

	it('shows whole without a ramp', () => {
		expect(stageFade(900, TRAVEL, 0)).toBe(1)
	})
})
