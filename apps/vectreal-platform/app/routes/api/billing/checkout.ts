/**
 * POST /api/billing/checkout
 *
 * Creates a Stripe Checkout Session for the requesting organisation.
 *
 * Request body (JSON):
 *   {
 *     planId: PaidPlan,           // target plan
 *     priceId?: string,            // Stripe Price ID for the selected plan/period
 *     billingPeriod: 'monthly' | 'annual'
 *   }
 *
 *   Without `priceId` the live price for the plan and period is looked up
 *   here. That is what lets a limit notice start checkout in one press: it
 *   knows the plan it offers, and only this route needs to know Stripe's id.
 *
 * Response (201):
 *   {
 *     redirectUrl: string   // Redirect the client here.
 *                           // For new subscribers: Stripe-hosted checkout page.
 *                           // For existing subscribers: success page (subscription updated in-place).
 *   }
 *
 * Response (402), when a payment is outstanding or the subscription is paused:
 *   { success: false, error: string, upgrade: { kind: 'billing', ... } }
 *   A new checkout would open a second subscription beside the live one.
 *
 * Security:
 *   - Requires authenticated session (Supabase JWT).
 *   - Validates organisation membership (owner or admin only).
 *   - Success / cancel URLs are constructed server-side; no client-supplied
 *     redirect URL is accepted to prevent open-redirect attacks.
 *   - Organization ID is stored in checkout session metadata so the webhook
 *     handler can reliably resolve it without relying on Stripe customer lookup.
 */

import { ApiResponse } from '@shared/utils'
import Stripe from 'stripe'

import { DASHBOARD_ROUTES } from '../../../constants/dashboard'
import { isPaidPlan, PURCHASABLE_PLANS } from '../../../constants/plan-config'
import { PLAN_DISPLAY_NAMES } from '../../../constants/product-copy'
import { loadAuthenticatedUser } from '../../../lib/domain/auth/auth-loader.server'
import { getCheckoutOptions } from '../../../lib/domain/billing/billing-dashboard-loader.server'
import { routePlanChange } from '../../../lib/domain/billing/billing-situation'
import {
	CHECKOUT_GATE_DENIAL,
	resolveCheckoutGate
} from '../../../lib/domain/billing/checkout-kill-switch'
import { getOrgSubscription } from '../../../lib/domain/billing/entitlement-service.server'
import {
	getBillingPeriod,
	resolvePlanFromPrice
} from '../../../lib/domain/billing/stripe-price-plan'
import {
	getOrgStripeIds,
	mapStripeStatusToBillingState,
	syncSubscriptionFromStripe
} from '../../../lib/domain/billing/stripe-subscription-sync.server'
import { canPerformDashboardOperation } from '../../../lib/domain/dashboard/dashboard-operations'
import { getUserOrganizations } from '../../../lib/domain/user/user-repository.server'
import { ensureSameOriginMutation } from '../../../lib/http/csrf.server'
import { reportServerError } from '../../../lib/observability/report-server-error.server'
import { getStripeClient } from '../../../lib/stripe.server'
import { Route } from './+types/checkout'

import type { BillingPeriod } from '../../../lib/domain/billing/plan-price'
import type { UpgradeAction } from '../../../lib/domain/billing/upgrade-action'
import type { PostHogContext } from '../../../lib/posthog/posthog-middleware'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ALLOWED_BILLING_PERIODS: ReadonlySet<string> = new Set([
	'monthly',
	'annual'
])

/**
 * The stored subscription as Stripe has it now, or `null` when Stripe has no
 * such subscription (a row copied across accounts, or a test-mode id). There
 * is then nothing live to duplicate, so checkout opens a new session as it
 * did before it asked Stripe. Every other failure propagates.
 */
async function retrieveLiveSubscription(
	subscriptionId: string
): Promise<Stripe.Subscription | null> {
	try {
		return await getStripeClient().subscriptions.retrieve(subscriptionId)
	} catch (error) {
		if (
			error instanceof Stripe.errors.StripeInvalidRequestError &&
			error.code === 'resource_missing'
		) {
			return null
		}
		throw error
	}
}

// ---------------------------------------------------------------------------
// Action
// ---------------------------------------------------------------------------

export async function action({
	request,
	context
}: Route.ActionArgs): Promise<Response> {
	if (request.method !== 'POST') {
		return ApiResponse.methodNotAllowed()
	}

	const csrfCheck = ensureSameOriginMutation(request)
	if (csrfCheck) {
		return csrfCheck
	}

	const { user, userWithDefaults } = await loadAuthenticatedUser(request)

	/*
	  The kill switch, which now denies when it cannot be read rather than
	  skipping itself. See `checkout-kill-switch.ts` for why the old
	  `if (posthog)` meant checkout was never gated in production at all.
	*/
	const gate = await resolveCheckoutGate(
		(context as PostHogContext).posthog,
		user.id
	)
	if (!gate.allowed) {
		/*
		  Only the misconfigured case is reported. `not_enabled` is the expected
		  state while checkout is deliberately held shut, so reporting it would
		  file one exception per attempt; `unconfigured` means this deployment
		  lost its PostHog secrets and every checkout is now failing, which is
		  the outage nobody noticed last time. A returned response never reaches
		  `handleError`, so without this the sink sees nothing either way.
		*/
		if (gate.reason === 'unconfigured') {
			reportServerError(
				new Error(
					'Checkout refused: the billing-checkout kill switch cannot be evaluated because PostHog is not configured on this deployment.'
				),
				{ request, properties: { userId: user.id } }
			)
		}

		const denial = CHECKOUT_GATE_DENIAL[gate.reason]
		return ApiResponse.error(denial.message, denial.status)
	}

	let body: { planId?: unknown; priceId?: unknown; billingPeriod?: unknown }

	try {
		body = (await request.json()) as typeof body
	} catch {
		return ApiResponse.badRequest('Invalid JSON body')
	}

	const { planId, priceId, billingPeriod } = body

	// Validate inputs
	if (!isPaidPlan(planId)) {
		return ApiResponse.badRequest(
			`planId must be one of: ${PURCHASABLE_PLANS.join(', ')}`
		)
	}

	if (
		priceId !== undefined &&
		(typeof priceId !== 'string' || !priceId.startsWith('price_'))
	) {
		return ApiResponse.badRequest(
			'priceId must be a valid Stripe Price ID (starts with "price_")'
		)
	}

	if (
		typeof billingPeriod !== 'string' ||
		!ALLOWED_BILLING_PERIODS.has(billingPeriod)
	) {
		return ApiResponse.badRequest(
			`billingPeriod must be one of: ${[...ALLOWED_BILLING_PERIODS].join(', ')}`
		)
	}

	// Resolve organization - the user's primary (first-joined) organization
	const organizationId = userWithDefaults.organization.id

	// Validate the user is an owner or admin of the organization
	const memberships = await getUserOrganizations(user.id)
	const membership = memberships.find(
		(m) => m.organization.id === organizationId
	)

	if (
		!membership ||
		!canPerformDashboardOperation('billing:manage', {
			role: membership.membership.role
		})
	) {
		return ApiResponse.forbidden(
			'Only organization owners and admins can manage billing'
		)
	}

	// Fetch existing subscription to determine the current Stripe customer ID and current plan
	const existingSub = await getOrgStripeIds(organizationId)

	const { plan: currentPlan, billingState } =
		await getOrgSubscription(organizationId)

	/*
	  An enterprise organization cannot buy its way down from here.

	  Its plan is a contract, and it carries no Stripe subscription, so this
	  route would have taken the hosted-checkout branch and opened a SECOND
	  subscription beside the one that is invoiced off-platform. Checkout
	  validated only that the requested plan was purchasable, never against the
	  plan already held, so the page's offer was the only thing keeping this
	  shut - and a page is not a guard.
	*/
	if (currentPlan === 'enterprise') {
		return ApiResponse.badRequest(
			'Enterprise plans are changed by talking to us, not through checkout'
		)
	}

	const stripe = getStripeClient()

	/*
	  Stripe's live status decides, not the stored one. The row is written only
	  by the webhook and the checkout success page, so it can lag Stripe, and a
	  row that still read `canceled` or `incomplete` over a subscription that
	  had since gone live sent this route to open a second one.
	*/
	const liveSubscription = existingSub?.stripeSubscriptionId
		? await retrieveLiveSubscription(existingSub.stripeSubscriptionId)
		: null

	const route = routePlanChange({
		billingState: liveSubscription
			? mapStripeStatusToBillingState(liveSubscription.status)
			: billingState,
		stripeSubscriptionId: liveSubscription?.id,
		stripeCustomerId: existingSub?.stripeCustomerId
	})

	/*
	  Before the price lookup, so the answer is the same whether or not the
	  plan asked for is on sale: a bigger plan does not settle an invoice.
	*/
	if (route === 'settle_first') {
		const settle: UpgradeAction = {
			kind: 'billing',
			plan: null,
			href: DASHBOARD_ROUTES.BILLING
		}
		return ApiResponse.paymentRequired(
			'Settle this organization’s billing before changing plans.',
			undefined,
			settle
		)
	}

	/*
	  The lookup the upgrade page's loader does, so the price sold here is the
	  one it would have shown. No live price is a state, not a fault: Team can
	  be listed before Stripe sells it, and the reader is told so.
	*/
	const resolvedPriceId =
		typeof priceId === 'string'
			? priceId
			: (await getCheckoutOptions())[planId][billingPeriod as BillingPeriod]
					?.priceId
	if (!resolvedPriceId) {
		return ApiResponse.error(
			`${PLAN_DISPLAY_NAMES[planId]} can’t be bought here right now.`,
			409
		)
	}

	const selectedPrice = await stripe.prices.retrieve(resolvedPriceId, {
		expand: ['product']
	})

	if (!selectedPrice.active) {
		return ApiResponse.badRequest('Selected Stripe price is not active')
	}

	const resolvedPlan = resolvePlanFromPrice(selectedPrice)
	if (resolvedPlan !== planId) {
		return ApiResponse.badRequest(
			'Selected Stripe price does not match the requested plan'
		)
	}

	const resolvedBillingPeriod = getBillingPeriod(selectedPrice)
	if (resolvedBillingPeriod !== billingPeriod) {
		return ApiResponse.badRequest(
			'Selected Stripe price does not match the requested billing period'
		)
	}

	// Build the absolute base URL from the incoming request
	const requestUrl = new URL(request.url)
	const baseUrl = `${requestUrl.protocol}//${requestUrl.host}`

	/*
	  A live subscription, trialing included, is changed in place with
	  proration rather than replaced, which is what kept a second Stripe
	  subscription (and double billing) from opening beside it.
	*/
	if (route === 'in_place' && liveSubscription) {
		const itemId = liveSubscription.items.data[0]?.id
		if (!itemId) {
			return ApiResponse.serverError('Existing subscription has no items')
		}

		// Swap price in-place. Expand price+product so syncSubscriptionFromStripe
		// can resolve the plan via metadata without a second round-trip.
		const updatedSubscription = await stripe.subscriptions.update(
			liveSubscription.id,
			{
				items: [{ id: itemId, price: resolvedPriceId }],
				proration_behavior: 'create_prorations',
				/*
				  Buying a plan resumes a subscription set to end. Stripe keeps a
				  scheduled cancellation across a price change, so without this the
				  plan just bought lapsed at the end of the period anyway. Only the
				  field that is set is cleared: the two schedule the same thing.
				*/
				...(liveSubscription.cancel_at_period_end
					? { cancel_at_period_end: false }
					: liveSubscription.cancel_at != null
						? { cancel_at: '' as const }
						: {}),
				expand: ['items.data.price.product']
			}
		)

		// Sync DB immediately - the success page needs no further Stripe call.
		await syncSubscriptionFromStripe({
			organizationId,
			stripeCustomerId: existingSub!.stripeCustomerId!,
			subscription: updatedSubscription
		})

		const redirectUrl =
			`${baseUrl}/dashboard/billing/upgrade-success` +
			`?plan_id=${planId}&billing_period=${billingPeriod}&from_plan=${currentPlan}`

		console.info('[billing/checkout] updated existing subscription', {
			subscriptionId: existingSub!.stripeSubscriptionId,
			organizationId,
			planId,
			billingPeriod
		})

		return ApiResponse.created({ redirectUrl })
	}

	// New subscription - use Stripe-hosted Checkout.
	const session = await stripe.checkout.sessions.create({
		mode: 'subscription',
		customer: existingSub?.stripeCustomerId ?? undefined,
		customer_email: existingSub?.stripeCustomerId
			? undefined
			: (user.email ?? undefined),
		line_items: [{ price: resolvedPriceId, quantity: 1 }],
		success_url: `${baseUrl}/dashboard/billing/upgrade-success?session_id={CHECKOUT_SESSION_ID}`,
		cancel_url: `${baseUrl}/dashboard/billing/upgrade-canceled?plan=${planId}`,
		metadata: {
			organization_id: organizationId,
			plan_id: planId,
			billing_period: billingPeriod,
			from_plan: currentPlan
		},
		subscription_data: {
			metadata: {
				organization_id: organizationId
			}
		},
		allow_promotion_codes: true
	})

	if (!session.url) {
		return ApiResponse.serverError('Failed to create checkout session')
	}

	console.info('[billing/checkout] created checkout session', {
		sessionId: session.id,
		organizationId,
		planId,
		billingPeriod
	})

	return ApiResponse.created({ redirectUrl: session.url })
}
