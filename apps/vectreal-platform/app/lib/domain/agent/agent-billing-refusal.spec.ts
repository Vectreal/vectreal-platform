import { describe, expect, it } from 'vitest'

import { EntitlementRequiredError } from '../billing/entitlement-required-error'
import { QuotaExceededError } from '../billing/quota-exceeded-error'
import { agentBillingRefusal } from './agent-api-response'

const request = new Request('https://vectreal.com/api/v1/projects')
const quota = new QuotaExceededError({
	organizationId: 'org-1',
	limitKey: 'scenes_total',
	currentValue: 3,
	limit: 3,
	plan: 'free',
	upgradeTo: 'pro',
	message: 'Free plan limit reached: you can have 3 scenes.'
})
const entitlement = (billingState: 'active' | 'unpaid') =>
	new EntitlementRequiredError({
		organizationId: 'org-1',
		entitlementKey: 'scene_publish',
		plan: 'pro',
		billingState,
		upgradeTo: null,
		message: 'Not on the Pro plan'
	})

describe('a refusal told to somebody who does not manage billing', () => {
	it.each([
		['a limit', quota, 'quota_exceeded'],
		['the plan', entitlement('active'), 'insufficient_plan'],
		['a payment', entitlement('unpaid'), 'insufficient_plan']
	])('says that %s refused, and nothing about it', async (_, error, code) => {
		const response = agentBillingRefusal(error, request, {
			managesBilling: false,
			ask: 'Ask Lena Hoff.'
		})

		expect(response?.status).toBe(403)
		expect(await response?.json()).toEqual({
			success: false,
			code,
			error: expect.stringContaining('Ask Lena Hoff.')
		})
	})

	it('leaves any other error to the caller', () => {
		expect(
			agentBillingRefusal(new Error('db'), request, {
				managesBilling: false,
				ask: 'Ask Lena Hoff.'
			})
		).toBeNull()
	})
})
