// @vitest-environment jsdom
/**
 * Scroll stations work both ways: the scroll picks a station, and going to a
 * station is a scroll to where that same station is picked.
 */
import { act, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	scrollStation,
	stationOffset,
	useScrollStations
} from './use-scroll-stations'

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

it('rests every station where the scroll picks that station', () => {
	for (const stations of [2, 3, 5])
		for (let station = 0; station < stations; station++) {
			const at = stationOffset(station, 900, stations)
			expect(scrollStation(-at, 900, stations)).toBe(station)
			// And not on an edge, where a nudge would change it.
			expect(scrollStation(-at - 80, 900, stations)).toBe(station)
			expect(scrollStation(-at + 80, 900, stations)).toBe(station)
		}
})

describe('going to a station', () => {
	afterEach(() => vi.restoreAllMocks())

	it('scrolls the page to it, from wherever the page is', () => {
		const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
		vi.spyOn(window, 'scrollY', 'get').mockReturnValue(5000)
		let goTo: (station: number) => void = () => {}
		const Story = () => {
			const runwayRef = useRef<HTMLDivElement>(null)
			const stageRef = useRef<HTMLDivElement>(null)
			goTo = useScrollStations({
				runwayRef,
				stageRef,
				stations: 3,
				onStation: () => {}
			})
			return (
				<div ref={runwayRef} data-testid="runway">
					<div ref={stageRef} style={{ position: 'sticky', top: '80px' }} />
				</div>
			)
		}
		const { getByTestId } = render(<Story />)
		const runway = getByTestId('runway')
		// Pinned 200px ago, with 900px to travel past its 600px stage.
		runway.getBoundingClientRect = () => ({ top: -120 }) as DOMRect
		Object.defineProperty(runway, 'offsetHeight', { value: 1500 })
		Object.defineProperty(runway.firstElementChild, 'offsetHeight', {
			value: 600
		})

		act(() => goTo(2))
		expect(scrollTo).toHaveBeenCalledWith({
			top: 5000 - 200 + 750,
			behavior: 'smooth'
		})
	})
})
