import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EntitlementRequiredError } from './entitlement-required-error'
import { QuotaExceededError } from './quota-exceeded-error'
import { limitNoticeFor, resolveRefusalReader } from './upgrade-action.server'

const {
	findDefaultOrganizationId,
	getCheckoutOptions,
	getOrgStripeIds,
	getOrgSubscription,
	getOwnerNames,
	isFeatureEnabled,
	resolveOrganizationRole
} = vi.hoisted(() => ({
	findDefaultOrganizationId: vi.fn(),
	getCheckoutOptions: vi.fn(),
	getOrgStripeIds: vi.fn(),
	getOrgSubscription: vi.fn(),
	getOwnerNames: vi.fn(),
	isFeatureEnabled: vi.fn(),
	resolveOrganizationRole: vi.fn()
}))

vi.mock('../user/user-repository.server', () => ({ findDefaultOrganizationId }))
vi.mock('../dashboard/dashboard-permissions.server', () => ({
	resolveOrganizationRole
}))
vi.mock('../organization/organization-repository.server', () => ({
	getOwnerNames
}))
vi.mock('../../observability/report-server-error.server', () => ({
	reportServerError: vi.fn()
}))
vi.mock('./billing-dashboard-loader.server', () => ({ getCheckoutOptions }))
vi.mock('./stripe-subscription-sync.server', () => ({ getOrgStripeIds }))
vi.mock('./entitlement-service.server', () => ({ getOrgSubscription }))
vi.mock('../../posthog/posthog-client.server', () => ({
	getPosthogClient: () => ({ isFeatureEnabled })
}))

const quota = (upgradeTo: 'business' | 'enterprise' = 'business') =>
	new QuotaExceededError({
		organizationId: 'org-own',
		limitKey: 'scenes_total',
		currentValue: 10,
		limit: 10,
		plan: 'free',
		upgradeTo
	})

const monthly = { priceId: 'price_team_monthly' }

let clock = Date.now()

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.clearAllMocks()
	/*
	  Two minutes on per test: the module keeps Stripe's price list for one, so
	  each test starts with none cached.
	*/
	clock += 120_000
	vi.setSystemTime(clock)
	findDefaultOrganizationId.mockResolvedValue('org-own')
	resolveOrganizationRole.mockResolvedValue('owner')
	getOwnerNames.mockResolvedValue(['Lena Hoff'])
	isFeatureEnabled.mockResolvedValue(true)
	getCheckoutOptions.mockResolvedValue({
		business: { monthly, annual: null }
	})
	getOrgStripeIds.mockResolvedValue(undefined)
	getOrgSubscription.mockResolvedValue({ plan: 'free', billingState: 'none' })
})

const upgradeFor = async (error: unknown) => {
	const reader = await resolveRefusalReader(error, 'user-1')
	return reader.managesBilling ? reader.upgrade : null
}

describe('resolveRefusalReader', () => {
	it.each(['member', 'external', null])(
		'tells a %s that there is no room, and looks nothing else up',
		async (role) => {
			resolveOrganizationRole.mockResolvedValue(role)

			expect(await resolveRefusalReader(quota(), 'user-1')).toEqual({
				managesBilling: false,
				ask: 'Ask Lena Hoff.'
			})
			expect(getOrgSubscription).not.toHaveBeenCalled()
		}
	)

	it.each([
		[['Lena Hoff', 'Max Berg', 'Ida Ott'], 'Ask Lena Hoff or Max Berg.'],
		[[], 'Ask one of its owners or admins.']
	])('names whom to ask among %j', async (names, ask) => {
		resolveOrganizationRole.mockResolvedValue('member')
		getOwnerNames.mockResolvedValue(names)

		expect(await limitNoticeFor(quota(), 'user-1')).toEqual({
			title: 'No room left',
			body: `This organization has no room for more. ${ask}`,
			upgrade: null,
			limitKey: 'scenes_total',
			plan: null
		})
	})

	it('still answers when the owners cannot be read', async () => {
		resolveOrganizationRole.mockResolvedValue('member')
		getOwnerNames.mockRejectedValue(new Error('db down'))

		expect(await resolveRefusalReader(quota(), 'user-1')).toEqual({
			managesBilling: false,
			ask: 'Ask one of its owners or admins.'
		})
	})

	it('tells the least when the role cannot be read', async () => {
		resolveOrganizationRole.mockRejectedValue(new Error('db down'))

		expect(await resolveRefusalReader(quota(), 'user-1')).toEqual({
			managesBilling: false,
			ask: 'Ask Lena Hoff.'
		})
	})

	it('offers checkout on the reader’s own organization when Team is for sale', async () => {
		expect(await upgradeFor(quota())).toEqual({
			kind: 'checkout',
			plan: 'business',
			href: '/dashboard/billing/upgrade?plan=business'
		})
		expect(isFeatureEnabled).toHaveBeenCalledWith('billing-checkout', 'user-1')
	})

	it('offers the prorated confirm to an active subscriber', async () => {
		getOrgSubscription.mockResolvedValue({
			plan: 'pro',
			billingState: 'active'
		})
		getOrgStripeIds.mockResolvedValue({
			stripeCustomerId: 'cus_1',
			stripeSubscriptionId: 'sub_1'
		})

		expect(await upgradeFor(quota())).toMatchObject({
			kind: 'change'
		})
	})

	it('offers a conversation until a monthly Team price exists', async () => {
		getCheckoutOptions.mockResolvedValue({
			business: { monthly: null, annual: null }
		})

		expect(await upgradeFor(quota())).toMatchObject({
			kind: 'contact',
			plan: 'business'
		})
	})

	it('offers a conversation when Stripe cannot be reached', async () => {
		getCheckoutOptions.mockRejectedValue(new Error('stripe down'))

		expect(await upgradeFor(quota())).toMatchObject({
			kind: 'contact'
		})
	})

	it('offers a conversation while the checkout switch is shut', async () => {
		isFeatureEnabled.mockResolvedValue(false)

		expect(await upgradeFor(quota())).toMatchObject({
			kind: 'contact'
		})
	})

	it('offers nothing in someone else’s organization, and asks Stripe nothing', async () => {
		findDefaultOrganizationId.mockResolvedValue('org-elsewhere')

		expect(await upgradeFor(quota())).toBeNull()
		expect(getCheckoutOptions).not.toHaveBeenCalled()
		expect(isFeatureEnabled).not.toHaveBeenCalled()
	})

	it('offers a person to an Enterprise contract that reads as Free', async () => {
		getOrgSubscription.mockResolvedValue({
			plan: 'enterprise',
			billingState: 'canceled'
		})

		expect(await upgradeFor(quota())).toEqual({
			kind: 'contact',
			plan: 'enterprise',
			href: '/contact'
		})
		expect(getCheckoutOptions).not.toHaveBeenCalled()
	})

	it.each(['trialing', 'canceled'])(
		'sends a %s subscription to the upgrade page, not a second checkout',
		async (billingState) => {
			getOrgSubscription.mockResolvedValue({ plan: 'business', billingState })
			getOrgStripeIds.mockResolvedValue({
				stripeCustomerId: 'cus_1',
				stripeSubscriptionId: 'sub_1'
			})

			expect(await upgradeFor(quota())).toMatchObject({
				kind: 'change'
			})
		}
	)

	it('sends a past-due organization to billing', async () => {
		getOrgSubscription.mockResolvedValue({
			plan: 'business',
			billingState: 'past_due'
		})

		expect(await upgradeFor(quota())).toMatchObject({
			kind: 'billing'
		})
	})

	it('sends an unpaid organization to billing from a quota refusal too', async () => {
		getOrgSubscription.mockResolvedValue({
			plan: 'pro',
			billingState: 'unpaid'
		})

		expect(await upgradeFor(quota())).toMatchObject({
			kind: 'billing'
		})
	})

	it('still answers the refusal when a lookup fails', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined)
		getOrgSubscription.mockRejectedValue(new Error('db down'))

		expect(await upgradeFor(quota())).toBeNull()
		expect(console.warn).toHaveBeenCalled()
	})

	it('asks Stripe for prices once a minute, not once a refusal', async () => {
		await resolveRefusalReader(quota(), 'user-1')
		await resolveRefusalReader(quota(), 'user-1')

		expect(getCheckoutOptions).toHaveBeenCalledTimes(1)
	})

	it('sends a read-only organization to billing without pricing anything', async () => {
		const refusal = new EntitlementRequiredError({
			organizationId: 'org-own',
			entitlementKey: 'scene_publish',
			plan: 'business',
			billingState: 'unpaid',
			upgradeTo: 'enterprise',
			message: 'Payment required'
		})
		getOrgSubscription.mockResolvedValue({
			plan: 'business',
			billingState: 'unpaid'
		})

		expect(await upgradeFor(refusal)).toEqual({
			kind: 'billing',
			plan: null,
			href: '/dashboard/billing'
		})
		expect(getCheckoutOptions).not.toHaveBeenCalled()
	})

	it('reads nothing for an error that is not a billing refusal', async () => {
		expect(await upgradeFor(new Error('db'))).toBeNull()
		expect(resolveOrganizationRole).not.toHaveBeenCalled()
		expect(findDefaultOrganizationId).not.toHaveBeenCalled()
	})

	it('asks nothing more once the organization is not the reader’s own', async () => {
		findDefaultOrganizationId.mockResolvedValue(null)

		expect(await upgradeFor(quota())).toBeNull()
		expect(getOrgSubscription).not.toHaveBeenCalled()
	})
})
