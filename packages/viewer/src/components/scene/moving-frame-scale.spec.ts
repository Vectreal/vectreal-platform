import { describe, expect, it } from 'vitest'

import { createMovingFrameScale } from './moving-frame-scale'

const FRAME = 1 / 60

/** Feeds `count` consecutive moving frames, each `interval` apart. */
const move = (
	scale: ReturnType<typeof createMovingFrameScale>,
	count: number,
	interval: number
) => {
	for (let i = 0; i < count; i++) scale.observe(interval, true)
}

describe('createMovingFrameScale', () => {
	it('stays sharp while moving frames keep the screen’s pace', () => {
		const scale = createMovingFrameScale(2)
		move(scale, 200, FRAME)
		expect(scale.scale).toBe(1)
	})

	it('steps down once moving frames keep missing it, one step at a time', () => {
		const scale = createMovingFrameScale(2)
		// The first moving frame follows a pause and is not timed.
		move(scale, 31, FRAME * 1.5)
		expect(scale.scale).toBe(0.75)
		move(scale, 30, FRAME * 1.5)
		expect(scale.scale).toBe(0.5)
		move(scale, 100, FRAME * 1.5)
		expect(scale.scale).toBe(0.5)
	})

	it('never steps down for a few slow frames, or one long stall', () => {
		const scale = createMovingFrameScale(2)
		move(scale, 10, FRAME)
		move(scale, 3, FRAME * 2)
		scale.observe(2, true)
		move(scale, 40, FRAME)
		expect(scale.scale).toBe(1)
	})

	it('steps down for a slowdown that comes after a long fast stretch', () => {
		const scale = createMovingFrameScale(2)
		move(scale, 600, FRAME)
		move(scale, 30, FRAME * 1.5)
		expect(scale.scale).toBe(0.75)
	})

	it('never times the pause before the first moving frame', () => {
		const scale = createMovingFrameScale(2)
		for (let i = 0; i < 60; i++) {
			// Each motion follows frames at rest, after a long pause.
			scale.observe(FRAME, false)
			scale.observe(1, true)
		}
		expect(scale.scale).toBe(1)
	})

	it('keeps a low pixel ratio from blurring further', () => {
		const one = createMovingFrameScale(1)
		move(one, 200, FRAME * 1.5)
		expect(one.scale).toBe(0.75)
		const low = createMovingFrameScale(0.75)
		move(low, 200, FRAME * 1.5)
		expect(low.scale).toBe(1)
	})
})
