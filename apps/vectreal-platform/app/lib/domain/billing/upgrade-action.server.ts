import {
	isBillingStateReadOnly,
	isPaidPlan,
	type Plan
} from '../../../constants/plan-config'
import { describeLimitReached } from '../../../constants/product-copy'
import { getPosthogClient } from '../../posthog/posthog-client.server'
import { findDefaultOrganizationId } from '../user/user-repository.server'
import { getCheckoutOptions } from './billing-dashboard-loader.server'
import { resolveCheckoutGate } from './checkout-kill-switch'
import { EntitlementRequiredError } from './entitlement-required-error'
import { getOrgSubscription } from './entitlement-service.server'
import { QuotaExceededError } from './quota-exceeded-error'
import { getOrgStripeIds } from './stripe-subscription-sync.server'
import {
	decideUpgradeAction,
	JUMP_OFF_BILLING_PERIOD,
	type LimitNoticeData,
	type UpgradeAction,
	type UpgradeActionInput
} from './upgrade-action'

import type { BillingCheckoutOptions } from '../dashboard/dashboard-types'

/*
  Stripe's price list, kept for a minute. A refusal can be built inside an
  idempotency transaction (the v1 routes), which holds a pooled connection, so
  the list is not fetched per refusal. A price created or archived in Stripe
  reaches the refusals within the minute; checkout itself always asks Stripe.
*/
const PRICE_LIST_TTL_MS = 60_000
let priceList: {
	at: number
	options: Promise<BillingCheckoutOptions | null>
} | null = null

function cachedCheckoutOptions(): Promise<BillingCheckoutOptions | null> {
	const now = Date.now()
	if (!priceList || now - priceList.at > PRICE_LIST_TTL_MS) {
		/*
		  Stripe unreachable reads as "no price", which offers the conversation
		  rather than failing the refusal; the upgrade page does the same. Not
		  kept, so the next refusal asks again: only this entry is dropped, since
		  a newer one may have replaced it while this one waited.
		*/
		const options: Promise<BillingCheckoutOptions | null> =
			getCheckoutOptions().catch(() => {
				if (priceList?.options === options) priceList = null
				return null
			})
		priceList = { at: now, options }
	}
	return priceList.options
}

/**
 * The action a billing refusal offers this reader, or `null` when the error is
 * not a billing refusal or the reader has nothing to press.
 *
 * Runs only on a refusal, so its cost lands on the rare request: one lookup of
 * the reader's own organization and, only when that is the refused one, its
 * subscription, the checkout switch and the price list.
 *
 * Every input is read the way `/api/billing/checkout` reads it, so the action
 * offered is the one checkout will carry out: the same organization (the
 * reader's own), the same Enterprise refusal, the same switch, the same live
 * price. One press to hosted checkout is offered only where checkout cannot
 * open a second subscription: an organization that has none.
 *
 * It never fails the refusal it decorates. A refusal without an action still
 * tells the reader what was refused; a refusal that becomes a 500 tells them
 * nothing, and inside an idempotent run it would also roll back and release
 * the key.
 */
export async function resolveRefusalUpgrade(
	error: unknown,
	actorUserId: string
): Promise<UpgradeAction | null> {
	if (
		!(error instanceof QuotaExceededError) &&
		!(error instanceof EntitlementRequiredError)
	) {
		return null
	}
	return resolveUpgradeAction({
		organizationId: error.organizationId,
		actorUserId,
		upgradeTo: error.upgradeTo
	})
}

/** A quota refusal as the notice a page action returns for it. */
export async function limitNoticeFor(
	error: QuotaExceededError,
	actorUserId: string
): Promise<LimitNoticeData> {
	return {
		...describeLimitReached(error),
		upgrade: await resolveRefusalUpgrade(error, actorUserId),
		limitKey: error.limitKey,
		plan: error.plan
	}
}

/**
 * The same answer for a limit a page already knows is reached, before anyone
 * presses anything: a loader that draws the limit notice in place of a form.
 */
export async function resolveUpgradeAction(input: {
	organizationId: string
	actorUserId: string
	upgradeTo: Plan | null
}): Promise<UpgradeAction | null> {
	try {
		return await resolve(input)
	} catch (cause) {
		console.warn('[upgrade-action] limit shown without an action', {
			organizationId: input.organizationId,
			cause: cause instanceof Error ? cause.message : String(cause)
		})
		return null
	}
}

async function resolve({
	organizationId,
	actorUserId,
	upgradeTo
}: {
	organizationId: string
	actorUserId: string
	upgradeTo: Plan | null
}): Promise<UpgradeAction | null> {
	const ownOrganizationId = await findDefaultOrganizationId(actorUserId)
	// Checkout sells only to the reader's own organization.
	if (ownOrganizationId !== organizationId) return null

	const subscription = await getOrgSubscription(organizationId)
	const base = {
		...NOTHING_TO_SELL,
		upgradeTo,
		/*
		  From the subscription, not from the refusal's type: a quota refusal in
		  an unpaid or past-due organization is a payment problem too, and
		  checkout would open a second subscription beside the one owed.
		*/
		paymentRequired:
			isBillingStateReadOnly(subscription.billingState) ||
			subscription.billingState === 'past_due',
		onContract: subscription.plan === 'enterprise'
	}

	// Nothing below changes the answer for these, so no Stripe or flag call.
	if (base.paymentRequired || base.onContract || !isPaidPlan(upgradeTo)) {
		return decideUpgradeAction(base)
	}

	const [gate, options, stripeIds] = await Promise.all([
		resolveCheckoutGate(getPosthogClient() ?? undefined, actorUserId),
		cachedCheckoutOptions(),
		getOrgStripeIds(organizationId)
	])

	return decideUpgradeAction({
		...base,
		checkoutOpen: gate.allowed,
		priced: options?.[upgradeTo][JUMP_OFF_BILLING_PERIOD]?.priceId != null,
		hasSubscription: stripeIds?.stripeSubscriptionId != null
	})
}

const NOTHING_TO_SELL = {
	upgradeTo: null,
	paymentRequired: false,
	canChangePlan: true,
	onContract: false,
	checkoutOpen: false,
	priced: false,
	hasSubscription: false
} satisfies UpgradeActionInput
