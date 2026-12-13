/**
 * The hand demo's one clock: the view swings out and back while the hand is
 * fully visible, and the hand fades in before and out after.
 */
import { describe, expect, it } from 'vitest'

import { DEMO_MS, demoFrame } from './interaction-demo-timeline'

describe('demoFrame', () => {
	it('starts at rest and invisible, and ends the same way', () => {
		expect(demoFrame(0)).toEqual({ swing: 0, opacity: 0 })
		expect(demoFrame(DEMO_MS)).toEqual({ swing: 0, opacity: 0 })
	})

	it('fades the hand in before the view moves', () => {
		expect(demoFrame(150)).toEqual({ swing: 0, opacity: 0.5 })
		expect(demoFrame(300)).toEqual({ swing: 0, opacity: 1 })
	})

	it('reaches the far end of the swing, then comes back to where it began', () => {
		expect(demoFrame(1100).swing).toBeCloseTo(1)
		expect(demoFrame(700).swing).toBeCloseTo(0.5)
		expect(demoFrame(1500).swing).toBeCloseTo(0.5)
		expect(demoFrame(1900).swing).toBeCloseTo(0)
		expect(demoFrame(1100).opacity).toBe(1)
	})

	it('fades the hand out once the view is back', () => {
		expect(demoFrame(2100)).toEqual({ swing: 0, opacity: 0.5 })
	})
})
