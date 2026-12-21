// @vitest-environment jsdom
/**
 * What we build with you: two doors, and a still wherever the tour cannot
 * run, which is also what the prerendered page holds.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { ServicesBand } from './services-band'

const COPY = HOME_PAGE_COPY.services

vi.mock('./home-scene-tour', () => ({
	useHomeTour: () => null,
	HomeSceneTour: () => null
}))

it('opens a door for your own products and one for your clients', () => {
	render(
		<MemoryRouter>
			<ServicesBand />
		</MemoryRouter>
	)
	expect(
		screen.getByRole('link', { name: COPY.doors.own.cta }).getAttribute('href')
	).toBe('/contact')
	expect(
		screen
			.getByRole('link', { name: COPY.doors.clients.cta })
			.getAttribute('href')
	).toBe('/agenturen')
})

it('shows the still while no tour runs', () => {
	render(
		<MemoryRouter>
			<ServicesBand />
		</MemoryRouter>
	)
	expect(screen.getByRole('img', { name: COPY.stillAlt })).toBeTruthy()
})
