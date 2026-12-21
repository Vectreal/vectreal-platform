// @vitest-environment jsdom
/**
 * A scroll story shows one caption at a time while its media is pinned, and
 * every caption at once where motion is reduced. A caption not on show is
 * inert, so a control inside it cannot take focus while it cannot be seen.
 */
import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { ScrollStory } from './scroll-story'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('../../lib/motion/motion-tokens', () => ({
	prefersReducedMotion: () => motion.reduced
}))
/* The scroll itself is `useScrollStations`'s, tested with it; here the story is told a station. */
const stations = vi.hoisted(() => ({
	onStation: null as null | ((station: number) => void),
	enabled: false
}))
vi.mock('./use-scroll-stations', () => ({
	useScrollStations: (options: {
		onStation: (station: number) => void
		enabled: boolean
	}) => {
		stations.onStation = options.onStation
		stations.enabled = options.enabled
		return { current: -1 }
	}
}))

afterEach(() => {
	motion.reduced = false
})

const renderStory = () =>
	render(
		<ScrollStory
			label="Story"
			stage={(station) => <p data-testid="stage">{`at ${station}`}</p>}
			captions={['First', 'Second', 'Third'].map((text) => (
				<button key={text} type="button">
					{text}
				</button>
			))}
		/>
	)

/** jsdom has no `inert` property; the attribute is what React writes. */
const captionOf = (text: string) =>
	screen.getByText(text).closest('li') as HTMLElement

it('shows the caption of the station the scroll reached, and tells the stage', () => {
	renderStory()
	expect(stations.enabled).toBe(true)
	expect(captionOf('First').hasAttribute('inert')).toBe(false)
	expect(captionOf('Second').hasAttribute('inert')).toBe(true)

	act(() => stations.onStation?.(1))
	expect(screen.getByTestId('stage').textContent).toBe('at 1')
	expect(captionOf('First').hasAttribute('inert')).toBe(true)
	expect(captionOf('Second').hasAttribute('inert')).toBe(false)
	expect(captionOf('Second').getAttribute('aria-current')).toBe('step')
})

it('lists every caption on the first station where motion is reduced', () => {
	motion.reduced = true
	renderStory()
	expect(stations.enabled).toBe(false)
	expect(screen.getByTestId('stage').textContent).toBe('at 0')
	for (const text of ['First', 'Second', 'Third'])
		expect(captionOf(text).hasAttribute('inert')).toBe(false)
})
