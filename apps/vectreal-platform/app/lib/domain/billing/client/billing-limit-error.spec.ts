import { describe, expect, it } from 'vitest'

import {
	createBillingLimitErrorFromResponse,
	limitNoticeFromRefusal
} from './billing-limit-error'

describe('createBillingLimitErrorFromResponse', () => {
	it('keeps the action the refusal offers', () => {
		const upgrade = {
			kind: 'checkout',
			plan: 'business',
			href: '/dashboard/billing/upgrade?plan=business'
		}

		const error = createBillingLimitErrorFromResponse(
			403,
			{ success: false, error: 'Scene limit reached', upgrade },
			'Refused'
		)

		expect(error?.upgrade).toEqual(upgrade)
		expect(error?.message).toBe('Scene limit reached')
	})

	it('has no action when the server sent none', () => {
		const error = createBillingLimitErrorFromResponse(
			402,
			{ success: false, error: 'Payment required' },
			'Refused'
		)

		expect(error?.upgrade).toBeNull()
	})
})

describe('limitNoticeFromRefusal', () => {
	it('turns a quota refusal body into the notice it draws', () => {
		const upgrade = { kind: 'contact', plan: 'business', href: '/contact' }

		expect(
			limitNoticeFromRefusal({
				success: false,
				error: 'Folder limit reached for your plan (25).',
				quota: {
					limitKey: 'folders_total',
					currentValue: 25,
					limit: 25,
					plan: 'free',
					upgradeTo: 'business'
				},
				upgrade
			})
		).toEqual({
			title: 'Folders limit reached',
			body: 'Free includes 25 folders. Team gives you 5,000 folders.',
			upgrade,
			limitKey: 'folders_total',
			plan: 'free'
		})
	})

	it.each([
		['no quota', { success: false, error: 'Mutation failed' }],
		[
			'an unknown limit',
			{ success: false, quota: { limitKey: 'gold', plan: 'free' } }
		]
	])('is null for %s', (_label, payload) => {
		expect(limitNoticeFromRefusal(payload)).toBeNull()
	})
})
