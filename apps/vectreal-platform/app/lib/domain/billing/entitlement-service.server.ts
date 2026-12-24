/**
 * Entitlement resolution service.
 *
 * Resolves entitlements from app/constants/plan-config.ts (PLAN_ENTITLEMENTS):
 *
 *   hasEntitlement(orgId, entitlementKey):
 *     1. Resolve org's current plan (considering billing state)
 *     2. If billing state is read-only and entitlement is `scene_upload` or
 *        `scene_publish` → return false
 *     3. Look up entitlement key in plan_entitlements map
 *     4. Check for org-level overrides (enterprise add-ons) → merge
 *     5. Return resolved boolean
 *
 * And the quota limits from the same file (PLAN_LIMITS).
 */

import { and, eq } from 'drizzle-orm'

import {
	type BillingState,
	type EntitlementKey,
	type LimitKey,
	type Plan,
	isBillingStateDowngradedToFree,
	isBillingStateReadOnly,
	PLAN_ENTITLEMENTS,
	PLAN_LIMITS,
	RECOMMENDED_UPGRADE
} from '../../../constants/plan-config'
import { getDbClient, type DbExecutor } from '../../../db/client'
import { orgEntitlementOverrides } from '../../../db/schema/billing/org-entitlement-overrides'
import { orgLimitOverrides } from '../../../db/schema/billing/org-limit-overrides'
import { orgSubscriptions } from '../../../db/schema/billing/subscriptions'
import { toSafeNumberFromBigInt } from './number-utils.server'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OrgSubscriptionRecord {
	plan: Plan
	billingState: BillingState
}

export interface EntitlementDecision {
	/** Whether the feature is currently accessible. */
	granted: boolean
	/** The effective plan used for the decision (may differ from subscribed plan). */
	effectivePlan: Plan
	/** The current billing state. */
	billingState: BillingState
	/** True when an org-level override was applied. */
	overridden: boolean
}

export interface QuotaDecision {
	/**
	 * The resolved limit value.
	 * `null` = unlimited (enterprise custom or override without a value).
	 */
	limit: number | null
	/** True when an org-level override was applied. */
	overridden: boolean
	/** The effective plan used for the decision. */
	effectivePlan: Plan
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Resolves the effective plan considering the billing state.
 * Billing states that downgrade to free are treated as `free`.
 */
function resolveEffectivePlan(plan: Plan, billingState: BillingState): Plan {
	if (isBillingStateDowngradedToFree(billingState)) {
		return 'free'
	}
	return plan
}

const READ_ONLY_BLOCKED_ENTITLEMENTS: ReadonlySet<EntitlementKey> = new Set([
	'scene_upload',
	'scene_publish'
])

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Fetches an org's subscription record from the database.
 * Returns free/none defaults when no subscription row exists.
 */
export async function getOrgSubscription(
	organizationId: string,
	db: DbExecutor = getDbClient()
): Promise<OrgSubscriptionRecord> {
	const rows = await db
		.select({
			plan: orgSubscriptions.plan,
			billingState: orgSubscriptions.billingState
		})
		.from(orgSubscriptions)
		.where(eq(orgSubscriptions.organizationId, organizationId))
		.limit(1)

	if (rows.length === 0) {
		return { plan: 'free', billingState: 'none' }
	}

	return { plan: rows[0].plan, billingState: rows[0].billingState }
}

/**
 * Resolves whether an organisation has a specific entitlement.
 *
 * Resolution order:
 *   1. Determine effective plan (free-downgrade states → free)
 *   2. Look up plan baseline
 *   3. Merge org-level overrides
 */
export async function hasEntitlement(
	organizationId: string,
	entitlementKey: EntitlementKey,
	/** As for `getQuotaLimit`. */
	db: DbExecutor = getDbClient()
): Promise<EntitlementDecision> {
	const { plan, billingState } = await getOrgSubscription(organizationId, db)
	const effectivePlan = resolveEffectivePlan(plan, billingState)

	if (
		isBillingStateReadOnly(billingState) &&
		READ_ONLY_BLOCKED_ENTITLEMENTS.has(entitlementKey)
	) {
		return {
			granted: false,
			effectivePlan,
			billingState,
			overridden: false
		}
	}

	// Baseline from plan matrix
	const baseline = PLAN_ENTITLEMENTS[effectivePlan][entitlementKey]

	// Check for an org-level override for this specific key
	const [override] = await db
		.select({ granted: orgEntitlementOverrides.granted })
		.from(orgEntitlementOverrides)
		.where(
			and(
				eq(orgEntitlementOverrides.organizationId, organizationId),
				eq(orgEntitlementOverrides.entitlementKey, entitlementKey)
			)
		)
		.limit(1)

	const granted = override !== undefined ? override.granted : baseline
	const overridden = override !== undefined

	return { granted, effectivePlan, billingState, overridden }
}

/**
 * Resolves the numeric quota limit for a specific limit key.
 *
 * Resolution order:
 *   1. Determine effective plan
 *   2. Look up plan baseline limit
 *   3. Apply org-level override (if present)
 */
export async function getQuotaLimit(
	organizationId: string,
	limitKey: LimitKey,
	/** The caller's transaction, if any: a second pooled connection taken
	 * while a transaction holds one can starve the pool under load. */
	db: DbExecutor = getDbClient()
): Promise<QuotaDecision> {
	const { plan, billingState } = await getOrgSubscription(organizationId, db)
	const effectivePlan = resolveEffectivePlan(plan, billingState)

	// Baseline from plan limits matrix
	const baseline = PLAN_LIMITS[effectivePlan][limitKey]

	// Check for an org-level override for this specific key
	const [override] = await db
		.select({ limitValue: orgLimitOverrides.limitValue })
		.from(orgLimitOverrides)
		.where(
			and(
				eq(orgLimitOverrides.organizationId, organizationId),
				eq(orgLimitOverrides.limitKey, limitKey)
			)
		)
		.limit(1)

	if (override !== undefined) {
		const limit =
			override.limitValue === null
				? null
				: toSafeNumberFromBigInt(override.limitValue, 'limitValue')
		return { limit, overridden: true, effectivePlan }
	}

	return { limit: baseline, overridden: false, effectivePlan }
}

/**
 * Returns the recommended upgrade path from the current effective plan.
 * Returns null when already on enterprise. The ladder itself is
 * `RECOMMENDED_UPGRADE` in `plan-config.ts`, where a component can read it too.
 */
export function getRecommendedUpgrade(currentPlan: Plan): Plan | null {
	return RECOMMENDED_UPGRADE[currentPlan]
}
