// @vitest-environment jsdom
/**
 * We set it up with you: a scroll story beside a scene whose fabric the
 * story's own control switches, then one primary action and a quiet door.
 * The configured scene when there is one; the sample chair while there is not.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ServicesBand } from './services-band'

import type { HomeSceneTour } from './home-scene-tour'
import type { ComponentProps } from 'react'

const COPY = HOME_PAGE_COPY.services

const tour = vi.hoisted(() => ({
	scene: null as null | { embedPath: string },
	props: null as null | ComponentProps<typeof HomeSceneTour>
}))
vi.mock('./home-scene-tour', () => ({
	useHomeTour: () => tour.scene,
	HomeSceneTour: (props: ComponentProps<typeof HomeSceneTour>) => {
		tour.props = props
		return <div data-testid="tour" />
	}
}))
vi.mock('../examples/example-scene', () => ({
	ExampleScene: ({ id, variant }: { id: string; variant?: string }) => (
		<div data-testid="sample" data-id={id} data-variant={variant} />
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

it('stands the sample chair in while no scene is configured, and its fabric follows the story', () => {
	renderBand()
	const sample = screen.getByTestId('sample')
	expect(sample.getAttribute('data-id')).toBe('sheen-chair-compressed')
	expect(sample.getAttribute('data-variant')).toBe('Mango Velvet')

	fireEvent.click(screen.getByRole('radio', { name: 'Peacock Velvet' }))
	expect(sample.getAttribute('data-variant')).toBe('Peacock Velvet')
})

it('tours the configured scene, offers its own variants and switches them', () => {
	tour.scene = { embedPath: '/embed/scene' }
	renderBand()
	expect(screen.queryByTestId('sample')).toBeNull()
	expect(tour.props?.stations).toBe(COPY.story.steps.length)

	act(() => tour.props?.onVariants?.(['Linen', 'Wool']))
	expect(tour.props?.variant).toBe('Linen')
	fireEvent.click(screen.getByRole('radio', { name: 'Wool' }))
	expect(tour.props?.variant).toBe('Wool')
})

it('marks the step the scene has reached', () => {
	tour.scene = { embedPath: '/embed/scene' }
	renderBand()
	act(() => tour.props?.onStation?.(2))
	const current = screen
		.getAllByRole('listitem')
		.filter((item) => item.getAttribute('aria-current') === 'step')
	expect(current).toHaveLength(1)
	expect(current[0].textContent).toContain(COPY.story.steps[2].title)
})
