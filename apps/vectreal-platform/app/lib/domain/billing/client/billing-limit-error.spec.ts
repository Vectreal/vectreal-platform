import { describe, expect, it } from 'vitest'

import {
	BillingLimitError,
	createBillingLimitErrorFromResponse,
	limitNoticeFromRefusal,
	limitNoticeOf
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

describe('limitNoticeOf', () => {
	const billing = {
		kind: 'billing',
		plan: 'business',
		href: '/dashboard/billing'
	}

	it('says a refused save as the limit it reached', () => {
		const error = createBillingLimitErrorFromResponse(
			403,
			{
				success: false,
				error: 'Storage limit reached for your plan.',
				quota: {
					limitKey: 'storage_bytes_total',
					currentValue: 1,
					limit: 524_288_000,
					plan: 'free',
					upgradeTo: 'business'
				},
				upgrade: billing
			},
			'Refused'
		)

		expect(error && limitNoticeOf(error)).toMatchObject({
			title: 'Storage limit reached',
			upgrade: billing,
			limitKey: 'storage_bytes_total',
			plan: 'free'
		})
	})

	it('keeps the server sentence for a payment refusal, with its action', () => {
		const error = createBillingLimitErrorFromResponse(
			402,
			{
				success: false,
				error: 'Your subscription is unpaid. Update your payment method.',
				upgrade: billing
			},
			'Refused'
		)

		expect(error && limitNoticeOf(error)).toEqual({
			title: 'Payment required',
			body: 'Your subscription is unpaid. Update your payment method.',
			upgrade: billing,
			limitKey: null,
			plan: null
		})
	})

	it('says what else would let it through after the limit', () => {
		const notice = limitNoticeOf(
			new BillingLimitError({
				reason: 'quota_exceeded',
				status: 403,
				message: 'Storage limit reached.',
				quota: {
					limitKey: 'storage_bytes_total',
					currentValue: 1,
					limit: 500_000_000,
					plan: 'free',
					upgradeTo: 'business'
				},
				detail: 'Turn off "Keep the original" to save without it.'
			})
		)

		expect(notice?.body).toBe(
			'Free includes 500 MB of storage. Team gives you 100 GB of storage. Turn off "Keep the original" to save without it.'
		)
	})

	it('is null for a 403 that names no limit', () => {
		const error = createBillingLimitErrorFromResponse(
			403,
			{ success: false, error: 'Forbidden' },
			'Refused'
		)

		expect(error && limitNoticeOf(error)).toBeNull()
	})
})
