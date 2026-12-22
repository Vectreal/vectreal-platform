/**
 * What `POST /api/billing/checkout` does with an organization that already
 * has a Stripe subscription, with Stripe and the database stubbed out.
 *
 * The rule this holds: checkout never opens a second subscription beside a
 * live one. It used to change a subscription in place only when the stored
 * row read `active`, so a trialing, past-due, unpaid or paused organization
 * was sent to hosted checkout and came back holding two subscriptions. The
 * route now asks Stripe for the live status, so each case below sets the
 * stored row and Stripe's answer separately.
 *
 * No network: `getStripeClient` returns the stub below, and nothing here
 * creates a product, a price or a subscription anywhere.
 */

import Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ORG_ID = 'org-1'
const PRICE_ID = 'price_team_monthly'
const SUBSCRIPTION_ID = 'sub_1'
const CUSTOMER_ID = 'cus_1'

const stripe = {
	subscriptions: {
		retrieve: vi.fn(),
		update: vi.fn()
	},
	prices: { retrieve: vi.fn() },
	checkout: { sessions: { create: vi.fn() } }
}

vi.mock('../app/lib/stripe.server', () => ({ getStripeClient: () => stripe }))
vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))

vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: vi.fn(async () => ({
		user: { id: 'user-1', email: 'owner@example.test' },
		userWithDefaults: { organization: { id: ORG_ID } }
	}))
}))

vi.mock('../app/lib/domain/billing/checkout-kill-switch', async (original) => ({
	...(await original<
		typeof import('../app/lib/domain/billing/checkout-kill-switch')
	>()),
	resolveCheckoutGate: vi.fn(async () => ({ allowed: true }))
}))

vi.mock('../app/lib/http/csrf.server', () => ({
	ensureSameOriginMutation: vi.fn(() => null)
}))

vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	getUserOrganizations: vi.fn(async () => [
		{ organization: { id: ORG_ID }, membership: { role: 'owner' } }
	])
}))

vi.mock('../app/lib/domain/billing/entitlement-service.server', () => ({
	getOrgSubscription: vi.fn()
}))

vi.mock('../app/lib/domain/billing/billing-dashboard-loader.server', () => ({
	getCheckoutOptions: vi.fn()
}))

vi.mock(
	'../app/lib/domain/billing/stripe-subscription-sync.server',
	async (original) => ({
		...(await original<
			typeof import('../app/lib/domain/billing/stripe-subscription-sync.server')
		>()),
		getOrgStripeIds: vi.fn(),
		syncSubscriptionFromStripe: vi.fn(async () => undefined)
	})
)

vi.mock('../app/lib/observability/report-server-error.server', () => ({
	reportServerError: vi.fn()
}))

import { getOrgSubscription } from '../app/lib/domain/billing/entitlement-service.server'
import {
	getOrgStripeIds,
	syncSubscriptionFromStripe
} from '../app/lib/domain/billing/stripe-subscription-sync.server'
import { action } from '../app/routes/api/billing/checkout'

import type { BillingState, Plan } from '../app/constants/plan-config'
import type { Route } from '../app/routes/api/billing/+types/checkout'

function post(): Route.ActionArgs {
	const request = new Request('https://app.example.test/api/billing/checkout', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			planId: 'business',
			priceId: PRICE_ID,
			billingPeriod: 'monthly'
		})
	})
	return { request, context: {}, params: {} } as unknown as Route.ActionArgs
}

/** The stored row, as `org_subscriptions` holds it. */
function storedAs(
	billingState: BillingState,
	ids: { subscription: string | null; customer: string | null } = {
		subscription: SUBSCRIPTION_ID,
		customer: CUSTOMER_ID
	},
	plan: Plan = 'pro'
) {
	vi.mocked(getOrgSubscription).mockResolvedValue({
		plan,
		billingState
	} as Awaited<ReturnType<typeof getOrgSubscription>>)
	vi.mocked(getOrgStripeIds).mockResolvedValue({
		stripeSubscriptionId: ids.subscription,
		stripeCustomerId: ids.customer
	})
}

/** What Stripe says about the subscription right now. */
function stripeSays(
	status: string,
	schedule: { cancel_at_period_end?: boolean; cancel_at?: number | null } = {}
) {
	stripe.subscriptions.retrieve.mockResolvedValue({
		id: SUBSCRIPTION_ID,
		status,
		cancel_at_period_end: schedule.cancel_at_period_end ?? false,
		cancel_at: schedule.cancel_at ?? null,
		items: { data: [{ id: 'si_1' }] }
	})
}

beforeEach(() => {
	vi.clearAllMocks()
	stripe.prices.retrieve.mockResolvedValue({
		id: PRICE_ID,
		active: true,
		metadata: { vectreal_plan: 'business' },
		recurring: { interval: 'month', interval_count: 1 },
		product: { id: 'prod_1', metadata: {} }
	})
	stripe.subscriptions.update.mockImplementation(async (id: string) => ({
		id,
		status: 'active',
		items: { data: [] }
	}))
	stripe.checkout.sessions.create.mockResolvedValue({
		id: 'cs_1',
		url: 'https://checkout.stripe.test/cs_1'
	})
})

describe('an organization whose subscription is live', () => {
	/*
	  Stripe keeps a trial running across a price change, so the trial is not
	  lost and nothing is opened beside it.
	*/
	it('changes a trialing subscription in place', async () => {
		storedAs('trialing')
		stripeSays('trialing')

		const response = await action(post())

		expect(response.status).toBe(201)
		expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
		expect(stripe.subscriptions.update).toHaveBeenCalledWith(
			SUBSCRIPTION_ID,
			expect.objectContaining({
				items: [{ id: 'si_1', price: PRICE_ID }]
			})
		)
		const [, params] = stripe.subscriptions.update.mock.calls[0]
		expect(params).not.toHaveProperty('trial_end')
		expect(syncSubscriptionFromStripe).toHaveBeenCalledOnce()
	})

	it('changes an active subscription in place, as before', async () => {
		storedAs('active')
		stripeSays('active')

		const response = await action(post())

		expect(response.status).toBe(201)
		expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
		const [, params] = stripe.subscriptions.update.mock.calls[0]
		expect(params).not.toHaveProperty('cancel_at_period_end')
		expect(params).not.toHaveProperty('cancel_at')
	})

	/*
	  The stored row lags Stripe: it is written only by the webhook and the
	  success page. A row still reading `incomplete` over a subscription that
	  has since gone live must not open a second one.
	*/
	it('decides from Stripe, not the stored row', async () => {
		storedAs('incomplete')
		stripeSays('active')

		const response = await action(post())

		expect(response.status).toBe(201)
		expect(stripe.subscriptions.retrieve.mock.calls[0][0]).toBe(SUBSCRIPTION_ID)
		expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
		expect(stripe.subscriptions.update).toHaveBeenCalledOnce()
	})
})

describe('a subscription set to end', () => {
	/*
	  Stripe keeps a scheduled cancellation across a price change, so the plan
	  just bought would lapse at the end of the period.
	*/
	it('is resumed when it ends at the period end', async () => {
		storedAs('active')
		stripeSays('active', {
			cancel_at_period_end: true,
			cancel_at: 1_900_000_000
		})

		await action(post())

		const [, params] = stripe.subscriptions.update.mock.calls[0]
		expect(params).toMatchObject({ cancel_at_period_end: false })
		expect(params).not.toHaveProperty('cancel_at')
	})

	it('is resumed when it ends on a set date', async () => {
		storedAs('active')
		stripeSays('active', { cancel_at: 1_900_000_000 })

		await action(post())

		const [, params] = stripe.subscriptions.update.mock.calls[0]
		expect(params).toMatchObject({ cancel_at: '' })
		expect(params).not.toHaveProperty('cancel_at_period_end')
	})
})

describe('an organization with something to settle', () => {
	it.each(['past_due', 'unpaid', 'paused'] as const)(
		'is sent to billing while its subscription is %s',
		async (status) => {
			storedAs(status)
			stripeSays(status)

			const response = await action(post())
			const body = await response.json()

			expect(response.status).toBe(402)
			expect(body).toMatchObject({
				success: false,
				upgrade: { kind: 'billing', plan: null, href: '/dashboard/billing' }
			})
			expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
			expect(stripe.subscriptions.update).not.toHaveBeenCalled()
		}
	)

	/*
	  The answer does not depend on the plan being on sale: a bigger plan does
	  not settle an invoice, and no price is looked up to say so.
	*/
	it('is sent to billing before any price is read', async () => {
		storedAs('active')
		stripeSays('past_due')

		const response = await action(post())

		expect(response.status).toBe(402)
		expect(stripe.prices.retrieve).not.toHaveBeenCalled()
	})
})

describe('an organization with nothing live to change', () => {
	it.each(['canceled', 'incomplete', 'incomplete_expired'] as const)(
		'opens hosted checkout when its subscription is %s',
		async (status) => {
			storedAs(status)
			stripeSays(status)

			const response = await action(post())

			expect(response.status).toBe(201)
			expect(stripe.subscriptions.update).not.toHaveBeenCalled()
			expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({ customer: CUSTOMER_ID })
			)
		}
	)

	/*
	  A stored id Stripe does not have (a row copied across accounts, or a
	  test-mode id) has nothing live to duplicate, and must not turn every
	  attempt to subscribe again into a 500.
	*/
	it('opens hosted checkout when Stripe has no such subscription', async () => {
		storedAs('past_due')
		stripe.subscriptions.retrieve.mockRejectedValue(
			new Stripe.errors.StripeInvalidRequestError({
				type: 'invalid_request_error',
				code: 'resource_missing',
				message: 'No such subscription'
			})
		)

		const response = await action(post())

		expect(response.status).toBe(201)
		expect(stripe.subscriptions.update).not.toHaveBeenCalled()
		expect(stripe.checkout.sessions.create).toHaveBeenCalledOnce()
	})

	it('does not open checkout when Stripe cannot be read', async () => {
		storedAs('active')
		stripe.subscriptions.retrieve.mockRejectedValue(new Error('Stripe down'))

		await expect(action(post())).rejects.toThrow('Stripe down')
		expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
	})

	it('opens hosted checkout when it has never subscribed', async () => {
		storedAs('none', { subscription: null, customer: null }, 'free')

		const response = await action(post())

		expect(response.status).toBe(201)
		expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled()
		expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
			expect.objectContaining({
				customer: undefined,
				customer_email: 'owner@example.test'
			})
		)
	})
})
