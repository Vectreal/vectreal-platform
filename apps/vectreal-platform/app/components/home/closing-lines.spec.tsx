// @vitest-environment jsdom
/**
 * Pricing in one line, read from the owners, so the home page cannot quote a
 * price the pricing page has moved on from.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'

import {
	HOME_PAGE_COPY,
	PLAN_DISPLAY_NAMES,
	PLAN_FALLBACK_PRICES,
	SERVICE_PRICES
} from '../../constants/product-copy'
import { ClosingLines } from './closing-lines'

it('quotes Team and the starter project at the prices the owners hold', () => {
	const { line } = HOME_PAGE_COPY.pricing
	expect(line).toContain(PLAN_DISPLAY_NAMES.business)
	expect(line).toContain(`€${PLAN_FALLBACK_PRICES.business.monthly}`)
	expect(line).toContain(
		`€${SERVICE_PRICES.starterProject.toLocaleString('en-US')}`
	)
})

it('makes each whole cell its link: pricing to /pricing, the developers to the docs', () => {
	render(
		<MemoryRouter>
			<ClosingLines />
		</MemoryRouter>
	)
	const pricing = screen.getByRole('link', {
		name: new RegExp(HOME_PAGE_COPY.pricing.cta)
	})
	expect(pricing.getAttribute('href')).toBe('/pricing')
	expect(pricing.textContent).toContain(HOME_PAGE_COPY.pricing.line)
	const developers = screen.getByRole('link', {
		name: new RegExp(HOME_PAGE_COPY.developers.cta)
	})
	expect(developers.getAttribute('href')).toBe('/docs')
	expect(developers.textContent).toContain(HOME_PAGE_COPY.developers.line)
})
