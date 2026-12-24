import { describe, expect, it } from 'vitest'

import {
	decideUpgradeAction,
	parseUpgradeAction,
	type UpgradeActionInput
} from './upgrade-action'

const buyable: UpgradeActionInput = {
	upgradeTo: 'business',
	paymentRequired: false,
	canChangePlan: true,
	onContract: false,
	checkoutOpen: true,
	priced: true,
	hasSubscription: false
}

describe('decideUpgradeAction', () => {
	it('sends a new customer straight to checkout for the plan above', () => {
		expect(decideUpgradeAction(buyable)).toEqual({
			kind: 'checkout',
			plan: 'business',
			href: '/dashboard/billing/upgrade?plan=business'
		})
	})

	it('sends an organization with a subscription to the upgrade page, never a second checkout', () => {
		expect(
			decideUpgradeAction({ ...buyable, hasSubscription: true })
		).toMatchObject({ kind: 'change', plan: 'business' })
	})

	it.each([
		['the checkout switch is shut', { checkoutOpen: false }],
		['Stripe has no live price', { priced: false }]
	])('offers a conversation when %s', (_label, change) => {
		expect(decideUpgradeAction({ ...buyable, ...change })).toEqual({
			kind: 'contact',
			plan: 'business',
			href: '/contact'
		})
	})

	it('offers a conversation for Enterprise, which checkout never sells', () => {
		expect(
			decideUpgradeAction({ ...buyable, upgradeTo: 'enterprise' })
		).toEqual({ kind: 'contact', plan: 'enterprise', href: '/contact' })
	})

	it('sends an Enterprise contract to a person, whatever it reads as', () => {
		expect(decideUpgradeAction({ ...buyable, onContract: true })).toEqual({
			kind: 'contact',
			plan: 'enterprise',
			href: '/contact'
		})
	})

	it('sends a payment problem to billing, whatever the plan above', () => {
		expect(decideUpgradeAction({ ...buyable, paymentRequired: true })).toEqual({
			kind: 'billing',
			plan: null,
			href: '/dashboard/billing'
		})
	})

	it('offers nothing to a reader who cannot change the plan', () => {
		expect(
			decideUpgradeAction({
				...buyable,
				canChangePlan: false,
				paymentRequired: true
			})
		).toBeNull()
	})

	it('offers nothing at the top of the ladder', () => {
		expect(decideUpgradeAction({ ...buyable, upgradeTo: null })).toBeNull()
	})
})

describe('parseUpgradeAction', () => {
	const action = { kind: 'checkout', plan: 'business', href: '/dashboard' }

	it('reads the action a refusal body carries', () => {
		expect(parseUpgradeAction({ upgrade: action })).toEqual(action)
		expect(
			parseUpgradeAction({
				upgrade: { kind: 'billing', plan: null, href: '/dashboard/billing' }
			})
		).toEqual({ kind: 'billing', plan: null, href: '/dashboard/billing' })
	})

	it.each([
		['no upgrade field', {}],
		['an unknown kind', { upgrade: { ...action, kind: 'buy' } }],
		['an unknown plan', { upgrade: { ...action, plan: 'gold' } }],
		['another origin', { upgrade: { ...action, href: '//evil.test/x' } }],
		[
			'a backslash browsers read as another origin',
			{ upgrade: { ...action, href: '/\\evil.test' } }
		],
		['an absolute URL', { upgrade: { ...action, href: 'https://evil.test' } }],
		['a body that is not an object', 'refused']
	])('ignores %s', (_label, payload) => {
		expect(parseUpgradeAction(payload)).toBeNull()
	})
})
