// @vitest-environment jsdom
/**
 * A scroll story shows one caption at a time while its media is pinned, and
 * every caption at once where motion is reduced. A caption not on show is
 * inert, so a control inside it cannot take focus while it cannot be seen.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { ScrollStory } from './scroll-story'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('../../lib/motion/motion-tokens', () => ({
	prefersReducedMotion: () => motion.reduced
}))
/* The scroll itself is `useScrollStations`'s, tested with it; here the story is told a station. */
const stations = vi.hoisted(() => ({
	onStation: null as null | ((station: number) => void),
	enabled: false,
	goTo: vi.fn()
}))
vi.mock('./use-scroll-stations', () => ({
	useScrollStations: (options: {
		onStation: (station: number) => void
		enabled: boolean
	}) => {
		stations.onStation = options.onStation
		stations.enabled = options.enabled
		return stations.goTo
	}
}))

afterEach(() => {
	motion.reduced = false
	stations.goTo.mockClear()
})

const renderStory = (bleed = false) =>
	render(
		<ScrollStory
			label="Story"
			bleed={bleed}
			stage={(station) => <p data-testid="stage">{`at ${station}`}</p>}
			steps={['First', 'Second', 'Third'].map((text) => ({
				name: `${text} step`,
				caption: <button type="button">{text}</button>
			}))}
		/>
	)

/** jsdom has no `inert` property; the attribute is what React writes. */
const captionOf = (text: string) =>
	screen.getByText(text).closest('li') as HTMLElement

/** The one step the control marks as current. */
const currentStep = () => {
	const current = screen
		.getAllByRole('button')
		.filter((button) => button.getAttribute('aria-current') === 'step')
	expect(current).toHaveLength(1)
	return current[0].textContent
}
const step = (name: string) => screen.getByRole('button', { name })

it('shows the caption of the station the scroll reached, and tells the stage', () => {
	renderStory()
	expect(stations.enabled).toBe(true)
	expect(captionOf('First').hasAttribute('inert')).toBe(false)
	expect(captionOf('Second').hasAttribute('inert')).toBe(true)

	act(() => stations.onStation?.(1))
	expect(screen.getByTestId('stage').textContent).toBe('at 1')
	expect(captionOf('First').hasAttribute('inert')).toBe(true)
	expect(captionOf('Second').hasAttribute('inert')).toBe(false)
	expect(currentStep()).toBe('Second step')
})

it('lists every caption on the first station where motion is reduced', () => {
	motion.reduced = true
	renderStory()
	expect(stations.enabled).toBe(false)
	expect(screen.getByTestId('stage').textContent).toBe('at 0')
	for (const text of ['First', 'Second', 'Third'])
		expect(captionOf(text).hasAttribute('inert')).toBe(false)
})

const pinnedOf = (container: HTMLElement) =>
	container.querySelector('[role="group"] > div') as HTMLElement

it('runs a bleed story edge to edge from the top of the window, solid and light', () => {
	const { container } = renderStory(true)
	const pinned = pinnedOf(container)
	expect(pinned.classList).toContain('lg:w-screen')
	expect(pinned.classList).toContain('lg:top-0')
	expect(pinned.classList).toContain('light')
	expect(pinned.style.opacity).toBe('')
})

it('keeps a bleed story in the column and the page theme where motion is reduced', () => {
	motion.reduced = true
	const { container } = renderStory(true)
	const pinned = pinnedOf(container)
	expect(pinned.classList).not.toContain('lg:w-screen')
	expect(pinned.classList).not.toContain('light')
})

it('brings a caption in as moving media settles, and lets the last one go at once', () => {
	render(
		<ScrollStory
			label="Story"
			moveMs={1200}
			stage={() => null}
			steps={[
				{ name: 'One', caption: <p>First</p> },
				{ name: 'Two', caption: <p>Second</p> }
			]}
		/>
	)
	act(() => stations.onStation?.(1))
	expect(captionOf('First').style.transitionDelay).toBe('0ms')
	expect(captionOf('Second').style.transitionDelay).toBe('600ms')
})

it('goes to a step by scrolling, and leaves which one is current to the scroll', () => {
	renderStory()
	fireEvent.click(step('Third step'))
	expect(stations.goTo).toHaveBeenCalledWith(2)
	expect(currentStep()).toBe('First step')

	act(() => stations.onStation?.(2))
	expect(currentStep()).toBe('Third step')
	fireEvent.click(step('First step'))
	expect(stations.goTo).toHaveBeenLastCalledWith(0)
})

it('leads on step by step with the arrow, and after the last one to below the story', () => {
	const scrollIntoView = vi.fn()
	Element.prototype.scrollIntoView = scrollIntoView
	const { container } = renderStory()
	fireEvent.click(step('Next: Second step'))
	expect(stations.goTo).toHaveBeenCalledWith(1)

	act(() => stations.onStation?.(2))
	stations.goTo.mockClear()
	fireEvent.click(step('Continue down the page'))
	expect(stations.goTo).not.toHaveBeenCalled()
	const end = container.querySelector('[role="group"]')?.lastElementChild
	expect(scrollIntoView.mock.contexts).toEqual([end])
	expect(document.activeElement).toBe(end)
})

it('says the step reached after a press, and nothing while a reader scrolls', () => {
	const { container } = renderStory()
	const said = () => container.querySelector('[aria-live]')?.textContent
	act(() => stations.onStation?.(1))
	expect(said()).toBe('')

	fireEvent.click(step('Third step'))
	act(() => stations.onStation?.(2))
	expect(said()).toBe('Step 3 of 3: Third step')
})

it('comes after the caption for a keyboard, and is not there where motion is reduced', () => {
	const { container, unmount } = renderStory()
	const story = within(container.querySelector('[role="group"]') as HTMLElement)
	const order = story
		.getAllByRole('button')
		.filter((one) => !one.closest('[inert]'))
		.map((one) => one.textContent)
	expect(order.slice(0, 2)).toEqual(['First', 'First step'])
	unmount()

	motion.reduced = true
	renderStory()
	expect(screen.queryByRole('button', { name: 'First step' })).toBeNull()
})
