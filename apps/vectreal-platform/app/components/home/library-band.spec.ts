/**
 * The library band steps its screens by scroll stations: the project, the
 * team, the scene, and nothing between them. Which station the scroll has
 * reached is `scrollStation`'s, shared with the scene tour.
 */
import { describe, expect, it } from 'vitest'

import { libraryScreenOffset } from './library-band'
import { scrollStation } from './use-scroll-stations'

describe('scrollStation', () => {
	const TRAVEL = 900

	it('is the first station until the runway starts to pass', () => {
		expect(scrollStation(200, TRAVEL, 3)).toBe(0)
		expect(scrollStation(0, TRAVEL, 3)).toBe(0)
	})

	it('steps at each third of the travel, with nothing in between', () => {
		expect(scrollStation(-299, TRAVEL, 3)).toBe(0)
		expect(scrollStation(-300, TRAVEL, 3)).toBe(1)
		expect(scrollStation(-599, TRAVEL, 3)).toBe(1)
		expect(scrollStation(-600, TRAVEL, 3)).toBe(2)
	})

	it('holds on the last station once the runway has passed', () => {
		expect(scrollStation(-TRAVEL, TRAVEL, 3)).toBe(2)
		expect(scrollStation(-5000, TRAVEL, 3)).toBe(2)
	})

	it('stays on the first station when there is no travel', () => {
		expect(scrollStation(-100, 0, 3)).toBe(0)
	})
})

describe('libraryScreenOffset', () => {
	it('shows each whole screen when the window is one screen tall', () => {
		// Desktop: 16:10 screens in a 16:10 window.
		expect(libraryScreenOffset(0, 1500, 500)).toBe(0)
		expect(libraryScreenOffset(1, 1500, 500)).toBe(500)
		expect(libraryScreenOffset(2, 1500, 500)).toBe(1000)
	})

	it('shows the top of each screen in a window shorter than one', () => {
		// Phone: 390 x 844 screens in a 3:4 window, here 300 wide.
		const screen = (844 / 390) * 300
		const strip = screen * 3
		expect(libraryScreenOffset(1, strip, 400)).toBeCloseTo(screen)
		expect(libraryScreenOffset(2, strip, 400)).toBeCloseTo(2 * screen)
	})

	it('never moves past the strip’s end', () => {
		expect(libraryScreenOffset(2, 1200, 500)).toBe(700)
	})
})
