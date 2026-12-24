import { describe, expect, it } from 'vitest'

import {
	billingRefusalResponse,
	quotaExceededResponse
} from './billing-refusal-response'
import { EntitlementRequiredError } from './entitlement-required-error'
import { QuotaExceededError } from './quota-exceeded-error'

import type { RefusalReader, UpgradeAction } from './upgrade-action'

const entitlementError = (billingState: 'active' | 'unpaid') =>
	new EntitlementRequiredError({
		organizationId: 'org-1',
		entitlementKey: 'scene_publish',
		plan: 'pro',
		billingState,
		upgradeTo: null,
		message: 'Not on this plan'
	})

const quotaError = new QuotaExceededError({
	organizationId: 'org-1',
	limitKey: 'scenes_total',
	currentValue: 3,
	limit: 3,
	plan: 'free',
	upgradeTo: 'pro',
	message: 'Scene limit reached'
})

const checkout = {
	kind: 'checkout',
	plan: 'business',
	href: '/dashboard/billing/upgrade?plan=business'
} as const

const manager = (upgrade: UpgradeAction | null = null): RefusalReader => ({
	managesBilling: true,
	upgrade
})

describe('somebody who does not manage billing', () => {
	it.each([
		['a limit', quotaError],
		['the plan', entitlementError('active')],
		['a payment', entitlementError('unpaid')]
	])('learns that %s refused, and nothing about it', async (_, error) => {
		const response = billingRefusalResponse(error, {
			managesBilling: false,
			ask: 'Ask Lena Hoff.'
		})

		expect(response?.status).toBe(403)
		expect(await response?.json()).toEqual({
			success: false,
			error: expect.stringContaining('Ask Lena Hoff.')
		})
	})
})

describe('billingRefusalResponse', () => {
	it('asks a lapsed account to pay, not to upgrade', async () => {
		const response = billingRefusalResponse(
			entitlementError('unpaid'),
			manager()
		)

		expect(response?.status).toBe(402)
		expect((await response?.json()).error).toBe('Not on this plan')
	})

	it('refuses a feature the plan lacks with 403', async () => {
		const response = billingRefusalResponse(
			entitlementError('active'),
			manager()
		)

		expect(response?.status).toBe(403)
		expect((await response?.json()).error).toBe('Not on this plan')
	})

	it('maps a quota refusal through quotaExceededResponse', async () => {
		const response = billingRefusalResponse(quotaError, manager(checkout))

		expect(response?.status).toBe(
			quotaExceededResponse(quotaError, manager(checkout)).status
		)
		expect(await response?.json()).toEqual(
			await quotaExceededResponse(quotaError, manager(checkout)).json()
		)
	})

	it('tells a lapsed account where to pay', async () => {
		const billing = {
			kind: 'billing',
			plan: null,
			href: '/dashboard/billing'
		} as const
		const response = billingRefusalResponse(
			entitlementError('unpaid'),
			manager(billing)
		)

		expect((await response?.json()).upgrade).toEqual(billing)
	})

	it('leaves any other error to the caller', () => {
		expect(billingRefusalResponse(new Error('db down'), manager())).toBeNull()
	})
})

describe('quotaExceededResponse', () => {
	it('carries every field the upgrade prompt reads', async () => {
		const body = await quotaExceededResponse(
			quotaError,
			manager(checkout)
		).json()

		expect(body).toMatchObject({
			success: false,
			error: 'Scene limit reached',
			quota: {
				limitKey: 'scenes_total',
				currentValue: 3,
				limit: 3,
				plan: 'free',
				upgradeTo: 'pro'
			},
			upgrade: checkout
		})
	})

	it('sends no upgrade field when the reader has nothing to press', async () => {
		const body = await quotaExceededResponse(quotaError, manager()).json()

		expect(body).not.toHaveProperty('upgrade')
	})
})
