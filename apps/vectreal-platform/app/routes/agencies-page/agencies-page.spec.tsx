// @vitest-environment jsdom
/**
 * The agencies page sells the platform for all of an agency's clients and the
 * services under its name, with no photo steps, and reads every number from
 * the owners.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'

import { PUBLISHED_COPY_LOCALE } from '../../constants/limit-format'
import {
	AGENCY_PAGE_COPY,
	PLAN_FALLBACK_PRICES,
	PRICING_PAGE_COPY
} from '../../constants/product-copy'
import AgenciesPage from './agencies-page'

/* The bands reveal on scroll; under reduced motion they render at once and never reach for IntersectionObserver, which jsdom lacks. */
beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: true,
		addEventListener: () => undefined,
		removeEventListener: () => undefined
	}))
})

const renderPage = () =>
	render(
		<MemoryRouter>
			<AgenciesPage />
		</MemoryRouter>
	)

it('opens with the agency heading and sends its one brand action to contact', () => {
	const { container } = renderPage()
	expect(
		screen.getByRole('heading', { level: 1, name: AGENCY_PAGE_COPY.heading })
	).toBeTruthy()
	const brand = [...container.querySelectorAll('[data-variant="brand"]')]
	expect(brand.map((action) => action.getAttribute('href'))).toEqual([
		'/contact'
	])
})

it('shows the services under its own heading, at the prices the owners hold', () => {
	renderPage()
	expect(
		screen.getByRole('heading', { name: AGENCY_PAGE_COPY.services.heading })
	).toBeTruthy()
	expect(screen.getByText(PRICING_PAGE_COPY.starterProject.price)).toBeTruthy()
	expect(screen.getByText(PRICING_PAGE_COPY.customWork.price)).toBeTruthy()
})

it('quotes the one plan from the owners and links pricing', () => {
	renderPage()
	expect(AGENCY_PAGE_COPY.plan.line).toContain(
		`€${PLAN_FALLBACK_PRICES.business.monthly.toLocaleString(PUBLISHED_COPY_LOCALE)}`
	)
	expect(
		screen
			.getAllByRole('link', { name: /See pricing/ })
			.every((link) => link.getAttribute('href') === '/pricing')
	).toBe(true)
})

it('offers no photo steps', () => {
	const { container } = renderPage()
	expect(container.textContent).not.toMatch(/photo/i)
})
