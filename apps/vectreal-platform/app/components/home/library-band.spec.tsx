// @vitest-environment jsdom
/**
 * The library band steps its frames by scroll stations: the project, the
 * team, the scene, and nothing between them. Which station the scroll has
 * reached is `scrollStation`'s, shared with the scene tour.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { LIBRARY_FRAMES, LibraryFrames } from './library-band'
import { scrollStation } from './use-scroll-stations'

const SCREENS = HOME_PAGE_COPY.library.screens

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

describe('the frames', () => {
	it('are one per caption', () => {
		expect(LIBRARY_FRAMES).toHaveLength(SCREENS.length)
	})

	it("shows the reached station's frame, and hides the others from assistive tech", () => {
		render(<LibraryFrames station={1} />)
		// Light and dark, desktop and phone: four pictures of the one frame.
		expect(screen.getAllByRole('img', { name: SCREENS[1].alt })).toHaveLength(4)
		expect(screen.queryAllByRole('img', { name: SCREENS[0].alt })).toHaveLength(
			0
		)
		expect(screen.queryAllByRole('img', { name: SCREENS[2].alt })).toHaveLength(
			0
		)
	})
})
