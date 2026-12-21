/**
 * The library band pans its screens while the reader is looking at it: from
 * the project, when the panel's middle is three quarters down the screen, to
 * the scene, when it is a quarter down, and holds at either end outside that.
 */
import { describe, expect, it } from 'vitest'

import { libraryPanOffset, libraryPanProgress } from './library-band'

const SCREEN = 800
const PANEL = 400
/** The panel's top for its middle at `share` of the way down the screen. */
const topAt = (share: number) => share * SCREEN - PANEL / 2

describe('libraryPanProgress', () => {
	it('shows the project until the panel is three quarters up the screen', () => {
		expect(libraryPanProgress(topAt(1.2), PANEL, SCREEN)).toBe(0)
		expect(libraryPanProgress(topAt(0.75), PANEL, SCREEN)).toBe(0)
	})

	it('reaches the scene as the panel rises to a quarter down', () => {
		expect(libraryPanProgress(topAt(0.25), PANEL, SCREEN)).toBe(1)
	})

	it('rests on the middle screen, the team, half way', () => {
		const team = libraryPanProgress(topAt(0.5), PANEL, SCREEN)
		const justBefore = libraryPanProgress(topAt(0.52), PANEL, SCREEN)
		const between = libraryPanProgress(topAt(0.625), PANEL, SCREEN)
		expect(team).toBeCloseTo(0.5)
		// Near a screen it barely moves; between two it moves fastest.
		expect(team - justBefore).toBeLessThan(0.01)
		expect(between).toBeCloseTo(0.25)
	})

	it('holds on the scene once the panel has passed', () => {
		expect(libraryPanProgress(topAt(-0.3), PANEL, SCREEN)).toBe(1)
	})
})

describe('libraryPanOffset', () => {
	it('rests at the top of each screen when the window is one screen tall', () => {
		// Desktop: 16:10 screens in a 16:10 window.
		expect(libraryPanOffset(0, 1500, 500)).toBe(0)
		expect(libraryPanOffset(0.5, 1500, 500)).toBe(500)
		expect(libraryPanOffset(1, 1500, 500)).toBe(1000)
	})

	it('rests at the top of each screen in a window shorter than one', () => {
		// Phone: 390 x 844 screens in a 3:4 window, here 300 wide.
		const screen = (844 / 390) * 300
		const strip = screen * 3
		const window = 400
		expect(libraryPanOffset(0.5, strip, window)).toBeCloseTo(screen)
		expect(libraryPanOffset(1, strip, window)).toBeCloseTo(2 * screen)
	})

	it('never moves past the strip’s end', () => {
		expect(libraryPanOffset(1, 1200, 500)).toBe(700)
	})
})
