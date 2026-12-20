// @vitest-environment jsdom
/**
 * Until Stripe is live, a paid plan on /pricing is a conversation: its button
 * says so and opens the contact page, never checkout.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'

import {
	OFFERED_PLANS,
	PLAN_DISPLAY_NAMES,
	PLAN_HIGHLIGHTED
} from '../../constants/product-copy'
import { PricingCardsSection } from './pricing-cards-section'

import type { BillingCheckoutOptions } from '../../lib/domain/dashboard/dashboard-types'

const renderRow = (prices: BillingCheckoutOptions | null) =>
	render(
		<MemoryRouter>
			<PricingCardsSection prices={prices} />
		</MemoryRouter>
	)

it('sends Team and Enterprise to the contact page, not checkout', () => {
	renderRow(null)
	const talk = screen.getAllByRole('link', { name: 'Talk to us' })
	expect(talk.map((link) => link.getAttribute('href'))).toEqual([
		'/contact',
		'/contact'
	])
	expect(
		screen
			.getAllByRole('link')
			.some((link) => link.getAttribute('href')?.includes('/billing/upgrade'))
	).toBe(false)
})

it('marks only the highlighted plan as the brand action', () => {
	const { container } = renderRow(null)
	const highlighted = OFFERED_PLANS.filter(
		(plan) => PLAN_HIGHLIGHTED[plan]
	).map((plan) => PLAN_DISPLAY_NAMES[plan])
	// The plan a brand action belongs to: the name of the nearest plan around it.
	const planOf = (action: Element) => {
		let cell = action.parentElement
		while (cell && !cell.querySelector('h3')) cell = cell.parentElement
		return cell?.querySelector('h3')?.textContent
	}
	expect(
		[...container.querySelectorAll('[data-variant="brand"]')].map(planOf)
	).toEqual(highlighted)
})

/*
  The Stripe account sells in euros. The Free card was the literal "$0" and a
  missing price fell back to a literal "$", so the row read "$0" beside euro
  prices.
*/
const LIVE_EUR: BillingCheckoutOptions = {
	business: {
		monthly: {
			priceId: 'price_team_m',
			amountCents: 7900,
			currency: 'eur',
			interval: 'month',
			intervalCount: 1,
			productName: 'Team'
		},
		annual: {
			priceId: 'price_team_y',
			amountCents: 79000,
			currency: 'eur',
			interval: 'year',
			intervalCount: 1,
			productName: 'Team'
		}
	}
}

const figuresShown = (prices: BillingCheckoutOptions | null) => {
	const { container } = renderRow(prices)
	return {
		text: container.textContent ?? '',
		figures: Object.fromEntries(
			[...container.querySelectorAll('h3')].map((name) => {
				let cell = name.parentElement
				while (cell && !cell.querySelector('.text-h2'))
					cell = cell.parentElement
				return [name.textContent, cell?.querySelector('.text-h2')?.textContent]
			})
		)
	}
}

it.each([LIVE_EUR, null])(
	'prices every plan in euros, with the year under Team (%o)',
	(prices) => {
		const { text, figures } = figuresShown(prices)
		expect(text).not.toContain('$')
		expect(figures).toEqual({ Free: '€0', Team: '€79', Enterprise: '€390' })
		expect(text).toContain('or €790 a year')
	}
)

it('names no yearly figure for a plan Stripe sells monthly only', () => {
	const { text, figures } = figuresShown({
		business: { monthly: LIVE_EUR.business.monthly, annual: null }
	})
	expect(figures).toMatchObject({ Team: '€79' })
	expect(text).not.toContain('a year')
})

it('prices every plan in the currency Stripe priced them in', () => {
	const usd = JSON.parse(
		JSON.stringify(LIVE_EUR).replaceAll('"eur"', '"usd"')
	) as BillingCheckoutOptions
	const { text, figures } = figuresShown(usd)
	expect(text).not.toContain('€')
	expect(figures).toEqual({ Free: '$0', Team: '$79', Enterprise: '$390' })
})
