/**
 * One price for a selection, and whether it can be bought.
 *
 * The page used to show the fallback on a card and "Pricing unavailable" in the
 * bar under it, for the same plan, at the same time.
 */

import { describe, expect, it } from 'vitest'

import {
	describeAnnualSaving,
	formatPrice,
	resolvePlanPrice
} from './plan-price'

import type { BillingCheckoutOptions } from '../dashboard/dashboard-types'

const NO_LIVE_PRICES: BillingCheckoutOptions = {
	business: { monthly: null, annual: null }
}

const LIVE: BillingCheckoutOptions = {
	business: {
		monthly: {
			priceId: 'price_team_m',
			amountCents: 2900,
			currency: 'usd',
			interval: 'month',
			intervalCount: 1,
			productName: 'Team'
		},
		annual: {
			priceId: 'price_team_y',
			amountCents: 27600,
			currency: 'usd',
			interval: 'year',
			intervalCount: 1,
			productName: 'Team'
		}
	}
}

describe('without a live Stripe price', () => {
	it('still shows what the plan costs', () => {
		expect(resolvePlanPrice('business', 'monthly', NO_LIVE_PRICES)).toEqual({
			perMonthLabel: '€79',
			billedLabel: null,
			priceId: null,
			perMonthCents: 7900,
			perYearCents: 94800,
			currency: 'eur',
			period: 'monthly'
		})
	})

	/*
	  €790 a year is not a whole number of cents a month. The yearly total is
	  what is billed, so it is printed as priced, never rebuilt from a rounded
	  monthly figure: that read "€789.96 billed yearly".
	*/
	it('shows the annual figure the way it is billed', () => {
		expect(resolvePlanPrice('business', 'annual', NO_LIVE_PRICES)).toEqual({
			perMonthLabel: '€65.83',
			billedLabel: '€790 billed yearly',
			priceId: null,
			perMonthCents: 6583,
			perYearCents: 79000,
			currency: 'eur',
			period: 'annual'
		})
	})

	it('still names the yearly saving, from the prices it shows', () => {
		/*
		  The saving used to read live prices only, so a page showing the fallback
		  price offered no saving beside it. Team: twelve months at €79 against
		  €790 for the year, the difference of what is charged rather than of two
		  rounded monthly figures.
		*/
		expect(describeAnnualSaving('business', NO_LIVE_PRICES)).toBe('€158')
	})

	it('offers nothing to buy', () => {
		/*
		  `/api/billing/checkout` requires a `price_` id and validates it against
		  Stripe. A fallback figure has none, so it is shown and never submitted.
		*/
		expect(
			resolvePlanPrice('business', 'annual', NO_LIVE_PRICES).priceId
		).toBeNull()
	})
})

describe('with a live Stripe price', () => {
	it('prefers it, and carries the id checkout needs', () => {
		expect(resolvePlanPrice('business', 'annual', LIVE)).toEqual({
			perMonthLabel: '$23',
			billedLabel: '$276 billed yearly',
			priceId: 'price_team_y',
			perMonthCents: 2300,
			perYearCents: 27600,
			currency: 'usd',
			period: 'annual'
		})
	})

	/*
	  A price that is not a whole number of dollars prints its cents. Both copies
	  of this formatter forced `maximumFractionDigits: 0`, which is right for the
	  $29 and $79 the plans cost today and shows a $29.99 Stripe price as "$30" -
	  a figure nobody would be charged.
	*/
	it('shows cents when the price has them, and not when it does not', () => {
		expect(formatPrice(2999, 'usd')).toBe('$29.99')
		expect(formatPrice(2900, 'usd')).toBe('$29')
	})

	it('sells a plan with a live monthly price and no yearly one monthly, on either toggle', () => {
		/*
		  The yearly toggle showed the documented figure instead of the live one,
		  and the upgrade page offered nothing to buy and no way back to monthly.
		  Checkout refuses a monthly id sent as yearly, so the period travels with
		  the price. The documented price has a yearly figure, and the live list
		  still decides.
		*/
		const monthlyOnly: BillingCheckoutOptions = {
			business: {
				monthly: {
					priceId: 'price_team_m',
					amountCents: 7900,
					currency: 'eur',
					interval: 'month',
					intervalCount: 1,
					productName: 'Team'
				},
				annual: null
			}
		}
		expect(resolvePlanPrice('business', 'annual', monthlyOnly)).toEqual({
			perMonthLabel: '€79',
			billedLabel: null,
			priceId: 'price_team_m',
			perMonthCents: 7900,
			perYearCents: 94800,
			currency: 'eur',
			period: 'monthly'
		})
		expect(describeAnnualSaving('business', monthlyOnly)).toBeNull()
	})

	it('names the yearly saving from the live figures', () => {
		expect(describeAnnualSaving('business', LIVE)).toBe('$72')
	})
})
