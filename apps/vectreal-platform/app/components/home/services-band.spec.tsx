// @vitest-environment jsdom
/**
 * We set it up with you: a scroll story (`ScrollStory`) beside a scene that
 * carries its own fabric picker, then one primary action and a quiet door.
 * The configured scene when there is one; the sample chair while there is not.
 */
import { render, screen } from '@testing-library/react'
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

it("stands the sample chair in while no scene is configured, with the viewer's own fabric picker", () => {
	renderBand()
	const sample = screen.getByTestId('sample')
	expect(sample.getAttribute('data-id')).toBe('sheen-chair-compressed')
	// The fabric is picked in the scene, so the page draws no control of its own.
	expect(screen.queryByRole('radio')).toBeNull()
})

it('tours the configured scene by its stations, with no fabric control of the page', () => {
	tour.scene = { embedPath: '/embed/scene' }
	renderBand()
	expect(screen.queryByTestId('sample')).toBeNull()
	expect(tour.props?.stations).toBe(COPY.story.steps.length)
	expect(tour.props?.station).toBe(0)
	expect(screen.queryByRole('radio')).toBeNull()
})
