// @vitest-environment jsdom
/**
 * We set it up with you: a scroll story (`ScrollStory`) beside a scene that
 * carries its own fabric picker, then one primary action and a quiet door.
 * The configured scene when there is one; the sample chair while there is not.
 * A phone scrolls stills of the scene, fabric chosen in its caption, and
 * loads the scene itself only when asked.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ServicesBand } from './services-band'
import { TOUR_STILLS } from './tour-stills-stage'

import type { HomeSceneTour } from './home-scene-tour'
import type { ComponentProps } from 'react'

const COPY = HOME_PAGE_COPY.services

const tour = vi.hoisted(() => ({
	scene: null as null | { embedPath: string },
	props: null as null | ComponentProps<typeof HomeSceneTour>,
	explored: null as null | { embedPath: string; title: string }
}))
vi.mock('./home-scene-tour', () => ({
	useHomeTour: () => tour.scene,
	fetchHomeTour: async () => tour.explored,
	TOUR_MOVE_MS: 1200,
	HomeSceneTour: (props: ComponentProps<typeof HomeSceneTour>) => {
		tour.props = props
		return <div data-testid="tour" />
	}
}))
vi.mock('../examples/example-scene', () => ({
	ExampleScene: ({ id }: { id: string }) => (
		<div data-testid="sample" data-id={id} />
	)
}))

beforeEach(() => {
	// A phone: no stations. The listeners are there for the motion preference readers.
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener() {},
		removeEventListener() {}
	}))
})
afterEach(() => {
	vi.unstubAllGlobals()
	tour.scene = null
	tour.props = null
	tour.explored = null
})

const renderBand = () =>
	render(
		<MemoryRouter>
			<ServicesBand />
		</MemoryRouter>
	)

it('opens a door for your own products and one for your clients', () => {
	renderBand()
	expect(
		screen.getByRole('link', { name: COPY.doors.own.cta }).getAttribute('href')
	).toBe('/contact')
	expect(
		screen
			.getByRole('link', { name: COPY.doors.clients.cta })
			.getAttribute('href')
	).toBe('/agencies')
})

it("makes Talk to us the band's one primary action", () => {
	renderBand()
	const primary = screen.getByRole('link', { name: COPY.doors.own.cta })
	const quiet = screen.getByRole('link', { name: COPY.doors.clients.cta })
	expect(primary.getAttribute('data-variant')).toBe('brand')
	expect(quiet.hasAttribute('data-variant')).toBe(false)
})

/** The still a phone shows: the one not faded out. */
const phoneStill = () =>
	screen
		.getByRole('img', { name: COPY.tourLabel })
		.querySelector('img.opacity-100')
		?.getAttribute('src')

it('stands the sample chair in on a wide screen while no scene is configured', () => {
	renderBand()
	const sample = screen.getByTestId('sample')
	expect(sample.getAttribute('data-id')).toBe('sheen-chair-compressed')
	expect(screen.queryByTestId('tour')).toBeNull()
	// Beside its captions, not under them: the sample's chair is centered.
	expect(sample.closest('.light')).toBeNull()
})

it('tours the configured scene by its stations on a wide screen', () => {
	tour.scene = { embedPath: '/embed/scene' }
	renderBand()
	expect(screen.queryByTestId('sample')).toBeNull()
	expect(tour.props?.stations).toBe(COPY.story.steps.length)
	expect(tour.props?.station).toBe(0)
	expect(screen.getByTestId('tour').closest('.light')).not.toBeNull()
})

it('shows a phone the first station’s still, and switches its fabric from the caption', () => {
	renderBand()
	expect(phoneStill()).toBe(TOUR_STILLS[0]['Mango Velvet'])

	fireEvent.click(
		screen.getByRole('radio', { name: 'Peacock Velvet', hidden: true })
	)
	expect(phoneStill()).toBe(TOUR_STILLS[0]['Peacock Velvet'])
})

it('loads the published scene to turn by hand when a phone asks to explore', async () => {
	tour.explored = { embedPath: '/embed/scene?x=1', title: 'Sheen Chair' }
	renderBand()
	await act(async () =>
		fireEvent.click(
			screen.getByRole('button', { name: COPY.story.explore, hidden: true })
		)
	)
	expect(screen.getByTitle('Sheen Chair').getAttribute('src')).toBe(
		'/embed/scene?x=1'
	)
	expect(screen.queryByRole('img', { name: COPY.tourLabel })).toBeNull()
	// The stills' controls go with them.
	expect(screen.queryByRole('radio', { hidden: true })).toBeNull()
})

it('loads the sample chair to explore where no scene is configured', async () => {
	renderBand()
	await act(async () =>
		fireEvent.click(
			screen.getByRole('button', { name: COPY.story.explore, hidden: true })
		)
	)
	// One on a wide screen, one where the stills were.
	expect(screen.getAllByTestId('sample')).toHaveLength(2)
})
