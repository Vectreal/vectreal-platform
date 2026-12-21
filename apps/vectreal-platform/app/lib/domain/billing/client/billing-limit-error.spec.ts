import { describe, expect, it } from 'vitest'

import { createBillingLimitErrorFromResponse } from './billing-limit-error'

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
