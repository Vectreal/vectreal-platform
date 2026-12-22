/**
 * Stripe subscription synchronisation service.
 *
 * Provides a single, authoritative write-path for updating the local
 * `org_subscriptions` table from Stripe subscription data.  All webhook
 * handlers and the reconciliation command delegate to these helpers so that
 * the mapping logic lives in one place.
 *
 * Design notes:
 *   - The canonical plan is derived from the Stripe price's metadata field
 *     `vectreal_plan` (e.g., `pro`).  If the metadata is absent the function
 *     falls back to the existing plan stored locally so that a misconfigured
 *     product does not silently downgrade a paying customer.
 *   - State mapping is defined by BillingState in app/constants/plan-config.ts.
 *   - All writes are upserts so the function is safe to call repeatedly
 *     (idempotent at the record level).
 */

import { and, eq, inArray, isNotNull, notInArray } from 'drizzle-orm'
import Stripe from 'stripe'

import {
	isPlan,
	type BillingState,
	type Plan
} from '../../../constants/plan-config'
import { getDbClient, type DbExecutor } from '../../../db/client'
import { orgSubscriptions } from '../../../db/schema/billing/subscriptions'
import { organizations } from '../../../db/schema/core/organizations'
import { reportServerError } from '../../observability/report-server-error.server'
import { getStripeClient } from '../../stripe.server'
import { resolvePlanMetadata } from './stripe-price-plan'

// ---------------------------------------------------------------------------
// Stripe status → local BillingState mapping
// ---------------------------------------------------------------------------

/**
 * Maps a Stripe subscription status to the platform's canonical BillingState.
 * Stripe statuses not listed here are treated as `incomplete`.
 */
export function mapStripeStatusToBillingState(
	status: Stripe.Subscription['status']
): BillingState {
	const map: Record<string, BillingState> = {
		trialing: 'trialing',
		active: 'active',
		past_due: 'past_due',
		unpaid: 'unpaid',
		canceled: 'canceled',
		paused: 'paused',
		incomplete: 'incomplete',
		incomplete_expired: 'incomplete_expired'
	}
	return map[status] ?? 'incomplete'
}

// ---------------------------------------------------------------------------
// Plan resolution
// ---------------------------------------------------------------------------

/**
 * Resolves the canonical plan identifier from a Stripe subscription.
 *
 * Resolution order:
 *   1. `vectreal_plan` metadata on the first subscription item's price.
 *   2. `vectreal_plan` metadata on the product attached to the price.
 *   3. Fall back to the provided `fallbackPlan` (existing DB value or `'free'`).
 */
function firstPrice(
	subscription: Stripe.Subscription
): Stripe.Price | undefined {
	return (
		(subscription.items?.data?.[0]?.price as Stripe.Price | undefined) ??
		undefined
	)
}

export function resolvePlanFromSubscription(
	subscription: Stripe.Subscription,
	fallbackPlan: Plan = 'free'
): Plan {
	const price = firstPrice(subscription)
	if (!price) return fallbackPlan

	/*
	  The search belongs to `stripe-price-plan`; only the acceptance rule is
	  this module's. It records the plan an organization is actually on, so it
	  takes any `Plan` - `free` and `enterprise` included - where checkout takes
	  only the two it can sell.

	  This used to be a third copy of that search, and reached the product
	  through `typeof product !== 'string'` and a cast. A deleted product is an
	  object, so it passed both and was read as a live one; nothing but the
	  optional chain on `.metadata` stopped it throwing inside the webhook.
	*/
	return resolvePlanMetadata(price, isPlan) ?? fallbackPlan
}

// ---------------------------------------------------------------------------
// Subscription upsert
// ---------------------------------------------------------------------------

export interface SyncSubscriptionParams {
	organizationId: string
	stripeCustomerId: string
	subscription: Stripe.Subscription
}

/**
 * Upserts the local subscription record to match the provided Stripe
 * subscription object.
 *
 * Returns the updated row.
 */
export async function syncSubscriptionFromStripe(
	params: SyncSubscriptionParams
): Promise<void> {
	const { organizationId, stripeCustomerId, subscription } = params
	const db = getDbClient()

	// Fetch existing row so we can fall back to the stored plan if needed
	const [existing] = await db
		.select({ plan: orgSubscriptions.plan })
		.from(orgSubscriptions)
		.where(eq(orgSubscriptions.organizationId, organizationId))
		.limit(1)

	const resolvedPlan = resolvePlanFromSubscription(
		subscription,
		existing?.plan ?? 'free'
	)

	const billingState = mapStripeStatusToBillingState(subscription.status)
	const firstSubscriptionItem = subscription.items.data[0]

	const currentPeriodEnd =
		firstSubscriptionItem &&
		typeof firstSubscriptionItem.current_period_end === 'number'
			? new Date(firstSubscriptionItem.current_period_end * 1000)
			: null

	const trialEnd =
		typeof subscription.trial_end === 'number'
			? new Date(subscription.trial_end * 1000)
			: null

	await db
		.insert(orgSubscriptions)
		.values({
			organizationId,
			stripeCustomerId,
			stripeSubscriptionId: subscription.id,
			plan: resolvedPlan,
			billingState,
			currentPeriodEnd,
			trialEnd
		})
		.onConflictDoUpdate({
			target: orgSubscriptions.organizationId,
			set: {
				stripeCustomerId,
				stripeSubscriptionId: subscription.id,
				plan: resolvedPlan,
				billingState,
				currentPeriodEnd,
				trialEnd,
				updatedAt: new Date()
			}
		})
}

// ---------------------------------------------------------------------------
// Cancel helper
// ---------------------------------------------------------------------------

/**
 * Sets billing state to `canceled` for the organisation whose subscription
 * matches the provided Stripe subscription ID.
 */
export async function cancelSubscription(
	stripeSubscriptionId: string
): Promise<void> {
	const db = getDbClient()

	await db
		.update(orgSubscriptions)
		.set({ billingState: 'canceled', updatedAt: new Date() })
		.where(eq(orgSubscriptions.stripeSubscriptionId, stripeSubscriptionId))
}

// ---------------------------------------------------------------------------
// Customer ID lookup
// ---------------------------------------------------------------------------

/**
 * Finds the organization ID for a given Stripe customer ID.
 * Returns `null` when no matching subscription record is found.
 */
export async function findOrganizationByCustomerId(
	stripeCustomerId: string
): Promise<string | null> {
	const db = getDbClient()

	const [row] = await db
		.select({ organizationId: orgSubscriptions.organizationId })
		.from(orgSubscriptions)
		.where(eq(orgSubscriptions.stripeCustomerId, stripeCustomerId))
		.limit(1)

	return row?.organizationId ?? null
}

/**
 * Finds the organization ID for a given Stripe subscription ID.
 * Returns `null` when no matching subscription record is found.
 */
export async function findOrganizationBySubscriptionId(
	stripeSubscriptionId: string
): Promise<string | null> {
	const db = getDbClient()

	const [row] = await db
		.select({ organizationId: orgSubscriptions.organizationId })
		.from(orgSubscriptions)
		.where(eq(orgSubscriptions.stripeSubscriptionId, stripeSubscriptionId))
		.limit(1)

	return row?.organizationId ?? null
}

// ---------------------------------------------------------------------------
// Ending organizations
// ---------------------------------------------------------------------------

/** Not every subscription is confirmed to have ended. */
export class SubscriptionNotCanceledError extends Error {
	/** What was canceled before it went wrong. That is not undone. */
	readonly canceledIds: readonly string[]

	constructor(canceledIds: readonly string[] = [], cause?: unknown) {
		super(
			canceledIds.length > 0
				? 'A subscription was already canceled, but we could not confirm the rest, so nothing was deleted. Try again in a few minutes, or contact us if it keeps happening.'
				: 'We could not confirm that the subscription is canceled, so nothing was deleted. Try again in a few minutes, or contact us if it keeps happening.',
			{ cause }
		)
		this.name = 'SubscriptionNotCanceledError'
		this.canceledIds = canceledIds
	}
}

/** Stripe never bills these again, and refuses to cancel them. */
const ENDED_STATES = [
	'canceled',
	'incomplete_expired'
] as const satisfies readonly BillingState[]

function hasEnded({ status }: Stripe.Subscription): boolean {
	return ENDED_STATES.some((ended) => ended === status)
}

/** For each call: a person waits on it, and the SDK's own limit is 80 seconds. */
const WHILE_WAITING: Stripe.RequestOptions = {
	timeout: 10_000,
	maxNetworkRetries: 1
}

/**
 * Which of these organizations have a subscription that is not recorded as
 * ended. Reads only our own rows, never Stripe.
 */
export async function findSubscribedOrganizations(
	organizationIds: readonly string[],
	executor: DbExecutor = getDbClient()
): Promise<string[]> {
	const rows = await executor
		.select({ organizationId: orgSubscriptions.organizationId })
		.from(orgSubscriptions)
		.where(
			and(
				inArray(orgSubscriptions.organizationId, [...organizationIds]),
				isNotNull(orgSubscriptions.stripeSubscriptionId),
				notInArray(orgSubscriptions.billingState, [...ENDED_STATES])
			)
		)
	return rows.map(({ organizationId }) => organizationId)
}

/**
 * Cancels every subscription of organizations that are about to be deleted,
 * and returns only once Stripe has confirmed that none is left running. Each
 * organization's row then says `canceled`, which `deleteOrganizationRows`
 * asks for.
 *
 * Never call it inside a transaction: a slow Stripe would hold the locks, and
 * a rollback does not undo a cancellation. Do whatever can still refuse the
 * deletion first.
 *
 * All of them are read before the first is canceled, so an outage or a wrong
 * key usually shows while nothing has changed. An id Stripe does not know is
 * such a failure, not an ended subscription: Stripe keeps those, so it means
 * this is not the account that bills for it. One that has ended counts as
 * confirmed, so a retry finishes what an earlier call began.
 *
 * @returns the ids this call canceled.
 * @throws {SubscriptionNotCanceledError} already reported.
 */
export async function cancelOrganizationSubscriptions(
	organizationIds: readonly string[]
): Promise<string[]> {
	const db = getDbClient()
	const rows = await db
		.select({
			organizationId: organizations.id,
			stripeCustomerId: orgSubscriptions.stripeCustomerId,
			stripeSubscriptionId: orgSubscriptions.stripeSubscriptionId
		})
		.from(organizations)
		.leftJoin(
			orgSubscriptions,
			eq(orgSubscriptions.organizationId, organizations.id)
		)
		.where(inArray(organizations.id, [...organizationIds]))

	const canceledIds: string[] = []
	try {
		const running = new Map<string, Stripe.Subscription[]>()
		for (const row of rows) {
			running.set(row.organizationId, await findRunningSubscriptions(row))
		}

		// A label settles whose it is. Without one, whoever stored it has it.
		const unlabeled = [...running.values()]
			.flat()
			.filter(({ metadata }) => !metadata.organization_id)
		const storedElsewhere = await db
			.select({ id: orgSubscriptions.stripeSubscriptionId })
			.from(orgSubscriptions)
			.where(
				and(
					inArray(
						orgSubscriptions.stripeSubscriptionId,
						unlabeled.map(({ id }) => id)
					),
					notInArray(orgSubscriptions.organizationId, [...organizationIds])
				)
			)
		const keep = new Set(storedElsewhere.map(({ id }) => id))
		const contested = rows.find(
			({ stripeSubscriptionId }) =>
				stripeSubscriptionId && keep.has(stripeSubscriptionId)
		)
		if (contested) {
			throw new Error(
				`Subscription ${contested.stripeSubscriptionId} is stored for more than one organization`
			)
		}

		for (const { organizationId, stripeSubscriptionId } of rows) {
			for (const { id } of running.get(organizationId) ?? []) {
				// The lookups overlap, and two of them can share a customer.
				if (keep.has(id) || canceledIds.includes(id)) continue
				if (await cancelAndConfirm(id)) canceledIds.push(id)
			}
			if (!stripeSubscriptionId) continue
			// Only the subscription that was read: a newer one is not confirmed.
			await db
				.update(orgSubscriptions)
				.set({ billingState: 'canceled', updatedAt: new Date() })
				.where(
					and(
						eq(orgSubscriptions.organizationId, organizationId),
						eq(orgSubscriptions.stripeSubscriptionId, stripeSubscriptionId)
					)
				)
		}
	} catch (error) {
		reportServerError(error, {
			properties: {
				organizationIds: organizationIds.join(','),
				canceledIds: canceledIds.join(',')
			}
		})
		throw new SubscriptionNotCanceledError(canceledIds, error)
	}
	return canceledIds
}

/**
 * The stored row names one subscription. Two checkouts at once, or a plan
 * change that failed to cancel the old one, can leave others: on the same
 * customer, or on a second customer that only the label ties to the
 * organization. An organization that stored nothing is searched for too: its
 * first checkout may be paid and not have reached us. Search lags by up to a
 * minute, so it adds to the exact lookups and replaces neither.
 */
async function findRunningSubscriptions(row: {
	organizationId: string
	stripeCustomerId: string | null
	stripeSubscriptionId: string | null
}): Promise<Stripe.Subscription[]> {
	const found: Stripe.Subscription[] = []

	if (row.stripeSubscriptionId) {
		const stored = await getStripeClient().subscriptions.retrieve(
			row.stripeSubscriptionId,
			{},
			WHILE_WAITING
		)
		// Two organizations claim it, and this row may be the only one naming it.
		if (!hasEnded(stored) && !mayBelongTo(stored, row.organizationId)) {
			throw new Error(
				`Subscription ${stored.id} of organization ${row.organizationId} is labeled for another`
			)
		}
		found.push(stored)
	}
	if (row.stripeCustomerId) {
		const onCustomer = getStripeClient().subscriptions.list(
			{ customer: row.stripeCustomerId, limit: 100 },
			WHILE_WAITING
		)
		for await (const subscription of onCustomer) {
			found.push(subscription)
		}
	}
	const labeled = getStripeClient().subscriptions.search(
		{
			query: `metadata['organization_id']:'${row.organizationId}'`,
			limit: 100
		},
		WHILE_WAITING
	)
	for await (const subscription of labeled) {
		found.push(subscription)
	}

	return found.filter(
		(subscription) =>
			!hasEnded(subscription) && mayBelongTo(subscription, row.organizationId)
	)
}

/** Checkout labels each one. Never cancel what another organization pays for. */
function mayBelongTo(
	{ metadata }: Stripe.Subscription,
	organizationId: string
): boolean {
	return (
		!metadata.organization_id || metadata.organization_id === organizationId
	)
}

/** Whether this call canceled it, rather than someone else a moment before. */
async function cancelAndConfirm(subscriptionId: string): Promise<boolean> {
	const { subscriptions } = getStripeClient()
	let subscription: Stripe.Subscription
	let canceledHere = true
	try {
		/*
		  No retry by the SDK: after a lost answer it would be told that the
		  subscription is missing, as if someone else had canceled it.
		*/
		subscription = await subscriptions.cancel(
			subscriptionId,
			{},
			{ ...WHILE_WAITING, maxNetworkRetries: 0 }
		)
	} catch (error) {
		subscription = await subscriptions.retrieve(
			subscriptionId,
			{},
			WHILE_WAITING
		)
		if (!hasEnded(subscription)) throw error
		// Stripe's answer for one already canceled. Any other lost only the answer.
		canceledHere = !(
			error instanceof Stripe.errors.StripeError &&
			error.code === 'resource_missing'
		)
	}

	if (!hasEnded(subscription)) {
		throw new Error(
			`Stripe left subscription ${subscriptionId} ${subscription.status}`
		)
	}
	return canceledHere
}

// ---------------------------------------------------------------------------
// Account deletion helper
// ---------------------------------------------------------------------------

/**
 * Cancels the active Stripe subscription for an organisation as part of
 * account deletion.
 *
 * This must be called **before** the user / organisation DB row is deleted,
 * because the cascade will wipe `org_subscriptions` (losing the Stripe IDs)
 * without ever instructing Stripe to stop billing the customer's card.
 *
 * Error handling: Stripe errors are caught and logged but do NOT propagate -
 * account deletion must not be blocked by a transient Stripe outage.
 * Orphaned subscriptions can be identified and cleaned up via the
 * `/api/billing/reconcile` endpoint.
 */
export async function cancelStripeSubscriptionsForOrganization(
	organizationId: string
): Promise<void> {
	const db = getDbClient()

	const [row] = await db
		.select({ stripeSubscriptionId: orgSubscriptions.stripeSubscriptionId })
		.from(orgSubscriptions)
		.where(eq(orgSubscriptions.organizationId, organizationId))
		.limit(1)

	if (!row?.stripeSubscriptionId) {
		// No paid subscription recorded - nothing to cancel in Stripe.
		return
	}

	const stripe = getStripeClient()

	try {
		await stripe.subscriptions.cancel(row.stripeSubscriptionId)
		console.info(
			'[billing] Stripe subscription cancelled on account deletion',
			{ organizationId, stripeSubscriptionId: row.stripeSubscriptionId }
		)
	} catch (err) {
		/*
		  Non-blocking, and it needs a human: the account is gone while the Stripe
		  subscription keeps billing. This used to say "log the failure so
		  operators can reconcile manually" into a stream with no alerting on it,
		  which meant no operator was ever told.
		*/
		reportServerError(err, {
			properties: {
				organizationId,
				stripeSubscriptionId: row.stripeSubscriptionId
			}
		})
	}
}

/**
 * The Stripe ids recorded for an organization, or `undefined` when it has no
 * subscription row yet. Checkout needs both, the billing portal the customer,
 * and a completed checkout the subscription it is about to replace.
 */
export async function getOrgStripeIds(organizationId: string): Promise<
	| {
			stripeCustomerId: string | null
			stripeSubscriptionId: string | null
	  }
	| undefined
> {
	const db = getDbClient()

	const [row] = await db
		.select({
			stripeCustomerId: orgSubscriptions.stripeCustomerId,
			stripeSubscriptionId: orgSubscriptions.stripeSubscriptionId
		})
		.from(orgSubscriptions)
		.where(eq(orgSubscriptions.organizationId, organizationId))
		.limit(1)

	return row
}

export interface CheckoutData {
	planId: string | null
	billingPeriod: string | null
	fromPlan: string | null
	/** True when the subscription was updated in-place (no Stripe Checkout
	 *  redirect) - the DB is already synced before the user lands here. */
	isDirectUpdate: boolean
}

/**
 * Retrieves the Stripe checkout session, verifies it belongs to the given org,
 * syncs the new subscription to the DB, and cancels any prior subscription that
 * was replaced - preventing double-billing on plan/price switches.
 */
export async function syncCompletedCheckout(
	sessionId: string,
	organizationId: string
): Promise<CheckoutData> {
	const stripe = getStripeClient()
	const session = await stripe.checkout.sessions.retrieve(sessionId, {
		expand: ['subscription']
	})

	const base: CheckoutData = {
		planId: session.metadata?.plan_id ?? null,
		billingPeriod: session.metadata?.billing_period ?? null,
		fromPlan: session.metadata?.from_plan ?? null,
		isDirectUpdate: false
	}

	// Security: reject sessions not issued for this org
	if (session.metadata?.organization_id !== organizationId) {
		return base
	}

	const isPaymentSettled =
		session.payment_status === 'paid' ||
		session.payment_status === 'no_payment_required'

	const subscription = session.subscription
	const isEligibleForSync =
		session.status === 'complete' &&
		isPaymentSettled &&
		session.mode === 'subscription' &&
		subscription != null &&
		typeof subscription !== 'string'

	if (!isEligibleForSync || typeof subscription === 'string') return base

	const customerId =
		typeof session.customer === 'string'
			? session.customer
			: (session.customer?.id ?? null)

	if (!customerId) return base

	// Capture the existing subscription ID before syncing overwrites it.
	// This is necessary to cancel the old subscription when the user switched
	// plans or billing period - Stripe creates a new subscription rather than
	// updating the existing one, so we must cancel the old one explicitly to
	// avoid double-billing.
	const existing = await getOrgStripeIds(organizationId)
	const oldSubscriptionId = existing?.stripeSubscriptionId ?? null

	// Retrieve the full subscription with price+product expanded so that
	// resolvePlanFromSubscription can read metadata (Stripe caps expansion at 4 levels).
	const expandedSubscription = await stripe.subscriptions.retrieve(
		subscription.id,
		{ expand: ['items.data.price.product'] }
	)

	await syncSubscriptionFromStripe({
		organizationId,
		stripeCustomerId: customerId,
		subscription: expandedSubscription
	})

	// Cancel the replaced subscription so the customer is not charged twice.
	// This safety net applies to edge cases where a second subscription was
	// created despite the direct-update path (e.g. stale DB state).
	if (oldSubscriptionId && oldSubscriptionId !== subscription.id) {
		try {
			await stripe.subscriptions.cancel(oldSubscriptionId)
		} catch (err) {
			/*
			  The customer now holds two live Stripe subscriptions and is billed
			  for both. No request in scope here - this runs from a helper - so
			  the report carries the ids instead.
			*/
			reportServerError(err, {
				properties: {
					oldSubscriptionId,
					newSubscriptionId: subscription.id
				}
			})
		}
	}

	return base
}
