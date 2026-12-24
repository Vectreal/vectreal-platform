/**
 * Static plan entitlement and quota-limit configuration.
 *
 * This file is the source of truth for entitlement keys and numeric limits per
 * plan. It used to mirror a set of PRD documents; those were stale and have
 * been removed, so change plans here and nowhere else.
 *
 * Values are intentionally NOT hard-coded in guard logic - callers read them
 * through `hasEntitlement` and `getQuotaLimit` in `entitlement-service.server`.
 *
 * NOTE: Enterprise "Custom" / "Unlimited" values are expressed as
 *       `null` (= unlimited / set via org_limit_overrides).
 */

export type Plan = 'free' | 'pro' | 'business' | 'enterprise'

/*
  Every plan, in ladder order, and the predicate that recognizes one.

  Built the same way as the purchasable pair below, deliberately: two devices
  for one shape would be two things to learn. The same three properties are
  load-bearing here - a fresh annotated literal so excess-property checking can
  reject a non-plan, the literal `true` rather than `boolean` so a key cannot be
  listed and disabled, and key order, which is the order plans are compared in.

  `asPlan` in `billing-limit-error.ts` and a `Set` rebuilt on every call inside
  `resolvePlanFromSubscription` each restated this, and each then cast the
  result back to `Plan` because a comparison chain does not narrow an unknown
  string. The predicate narrows, so those casts are gone.
*/
const EVERY_PLAN: Record<Plan, true> = {
	free: true,
	pro: true,
	business: true,
	enterprise: true
}

/*
  A non-empty tuple, not `readonly Plan[]`, because `planEnum` in
  `db/schema/billing/subscriptions.ts` reads this and Drizzle's `pgEnum` takes
  `[string, ...string[]]`. One cast at the owner buys the database enum and the
  TypeScript union stating the ladder once between them; that schema used to
  carry a comment promising it was "kept in sync with plan-config.ts", which is
  a mirror rather than an owner.
*/
export const ALL_PLANS = Object.freeze(Object.keys(EVERY_PLAN)) as readonly [
	Plan,
	...Plan[]
]

const PLAN_LOOKUP: ReadonlySet<string> = new Set(ALL_PLANS)

/**
 * Whether an untrusted value names a plan.
 *
 * A `Set` for the same reason `isPaidPlan` uses one: `in` and plain property
 * access walk the prototype chain, so `'toString' in EVERY_PLAN` is true. That
 * is the hole #878 closed on the canceled page.
 */
export function isPlan(value: unknown): value is Plan {
	return typeof value === 'string' && PLAN_LOOKUP.has(value)
}

/**
 * The plans a customer can buy without talking to us.
 *
 * `enterprise` is a `Plan` and is deliberately absent: it is sales-led, and
 * checkout must refuse it.
 *
 * Fourteen places used to restate this pair, in six shapes - a Set, two arrays,
 * a return type, a `useState` parameter, five inline comparisons and a cast -
 * and three of them carried a comment saying they mirrored one of the others.
 * A mirror is not an owner. `enterprise` becoming self-serve had to be
 * remembered in fourteen places, and the cast in `pricing-cards-section` would
 * not have complained about being wrong.
 */
export type PaidPlan = Extract<Plan, 'business'>

/*
  Total by construction: a member added to `PaidPlan` and not listed here fails
  to compile, which is what keeps the type and the runtime list in step. This is
  the same device `DASHBOARD_OPERATION_ROLES` uses for the permission table.

  Three things about this literal are load-bearing, and none are obvious:

  1. It must stay a FRESH literal annotated in place. Excess-property checking is
     what rejects a key outside `PaidPlan`, and it only applies to a literal
     assigned directly to the annotation. Routing it through an intermediate
     variable, a spread, or `satisfies Partial<Record<Plan, true>>` all compile
     clean and would put `enterprise` into `PURCHASABLE_PLANS`, which is to say
     into what checkout agrees to sell. `purchasable-plans.spec.ts` asserts the
     exact contents, so the test is the backstop here, not the compiler.
  2. The value type is the literal `true`, not `boolean`. `Object.keys` returns a
     key whatever its value is, so under `boolean` someone could write
     `pro: false` meaning "not purchasable" and still have it sold.
  3. Key order is the order the plans render in. `PRICING_CARD_PLANS` spreads
     this list after `free`, so with more than one paid plan, listing a dearer
     one first reorders the pricing grid away from ascending price.

  `pro` is absent on purpose: Business, shown as Team, is the one plan sold
  here. Pro stays a `Plan`, because the Postgres enum is built from
  `EVERY_PLAN` in order and organizations already on it keep their limits.

  This module deliberately imports nothing. `PRICING_CARD_PLANS` spreads
  `PURCHASABLE_PLANS` at module scope, so putting `plan-config` into an import
  cycle turns that spread into a `ReferenceError` at module initialization,
  which is an SSR crash on /pricing rather than a type error.
*/
const PURCHASABLE: Record<PaidPlan, true> = {
	business: true
}

/*
  Frozen because `readonly` is erased at runtime. Without it this is a live
  array that a caller could push onto, leaving the list and the Set below
  disagreeing about the one fact this module exists to own.
*/
export const PURCHASABLE_PLANS = Object.freeze(
	Object.keys(PURCHASABLE)
) as readonly PaidPlan[]

/*
  A Set, not `in` and not the record itself.

  `in` and plain property access walk the prototype chain, so `'toString' in
  PURCHASABLE` is true. That is the exact hole #878 closed on the canceled page,
  where `?plan=toString` found a truthy label and rendered a function body. A
  Set has no prototype entries, so this stays a validator for untrusted input
  rather than becoming the same trap one layer down.
*/
const PURCHASABLE_LOOKUP: ReadonlySet<string> = new Set(PURCHASABLE_PLANS)

/**
 * Whether a value names a plan checkout sells.
 *
 * Takes `unknown` because most callers are validating something from outside
 * the app: a search parameter, a JSON body, Stripe price metadata.
 */
export function isPaidPlan(value: unknown): value is PaidPlan {
	return typeof value === 'string' && PURCHASABLE_LOOKUP.has(value)
}

export type BillingState =
	| 'none'
	| 'trialing'
	| 'active'
	| 'past_due'
	| 'unpaid'
	| 'canceled'
	| 'paused'
	| 'incomplete'
	| 'incomplete_expired'

/*
  Every billing state, the same device as `EVERY_PLAN` above and for the same
  reason: `billingStateEnum` in `db/schema/billing/subscriptions.ts` restated
  all nine under a comment saying it was "kept in sync" with this file, which is
  what a mirror says. A state added to the union and not to the enum compiles,
  and then Postgres rejects every row carrying it.

  Order is the Postgres enum's order, so it is not free to change.
*/
const EVERY_BILLING_STATE: Record<BillingState, true> = {
	none: true,
	trialing: true,
	active: true,
	past_due: true,
	unpaid: true,
	canceled: true,
	paused: true,
	incomplete: true,
	incomplete_expired: true
}

/** A non-empty tuple, because Drizzle's `pgEnum` takes `[string, ...string[]]`. */
export const ALL_BILLING_STATES = Object.freeze(
	Object.keys(EVERY_BILLING_STATE)
) as readonly [BillingState, ...BillingState[]]

// ---------------------------------------------------------------------------
// Entitlements
// ---------------------------------------------------------------------------

export type EntitlementKey =
	// Core Publishing
	| 'scene_upload'
	| 'scene_optimize'
	| 'scene_publish'
	| 'scene_embed'
	// Optimization
	| 'optimization_preset_low'
	| 'optimization_preset_high'
	| 'optimization_custom_params'
	// Embed & Viewer
	| 'embed_domain_allowlist'
	| 'embed_branding_removal'
	| 'embed_viewer_customisation'
	// Organisation & Collaboration
	| 'org_multi_member'
	| 'org_roles'
	| 'org_api_keys'
	// Support
	| 'support_community'
	| 'support_email'
	| 'support_priority'
	| 'support_dedicated'

/** Boolean entitlement matrix keyed by plan. */
export const PLAN_ENTITLEMENTS: Record<
	Plan,
	Record<EntitlementKey, boolean>
> = {
	free: {
		// Core Publishing
		scene_upload: true,
		scene_optimize: true,
		scene_publish: true,
		scene_embed: true,
		// Optimization
		optimization_preset_low: true,
		optimization_preset_high: true,
		optimization_custom_params: true,
		// Embed & Viewer
		embed_domain_allowlist: true,
		embed_branding_removal: false,
		embed_viewer_customisation: true,
		// Organisation & Collaboration
		org_multi_member: false,
		org_roles: false,
		org_api_keys: true,
		// Support
		support_community: true,
		support_email: true,
		support_priority: false,
		support_dedicated: false
	},
	pro: {
		// Core Publishing
		scene_upload: true,
		scene_optimize: true,
		scene_publish: true,
		scene_embed: true,
		// Optimization
		optimization_preset_low: true,
		optimization_preset_high: true,
		optimization_custom_params: true,
		// Embed & Viewer
		embed_domain_allowlist: true,
		embed_branding_removal: true,
		embed_viewer_customisation: true,
		// Organisation & Collaboration
		org_multi_member: false,
		org_roles: false,
		org_api_keys: true,
		// Support
		support_community: true,
		support_email: true,
		support_priority: false,
		support_dedicated: false
	},
	business: {
		// Core Publishing
		scene_upload: true,
		scene_optimize: true,
		scene_publish: true,
		scene_embed: true,
		// Optimization
		optimization_preset_low: true,
		optimization_preset_high: true,
		optimization_custom_params: true,
		// Embed & Viewer
		embed_domain_allowlist: true,
		embed_branding_removal: true,
		embed_viewer_customisation: true,
		// Organisation & Collaboration
		org_multi_member: true,
		org_roles: true,
		org_api_keys: true,
		// Support
		support_community: true,
		support_email: true,
		support_priority: true,
		support_dedicated: false
	},
	enterprise: {
		// Core Publishing
		scene_upload: true,
		scene_optimize: true,
		scene_publish: true,
		scene_embed: true,
		// Optimization
		optimization_preset_low: true,
		optimization_preset_high: true,
		optimization_custom_params: true,
		// Embed & Viewer
		embed_domain_allowlist: true,
		embed_branding_removal: true,
		embed_viewer_customisation: true,
		// Organisation & Collaboration
		org_multi_member: true,
		org_roles: true,
		org_api_keys: true,
		// Support
		support_community: true,
		support_email: true,
		support_priority: true,
		support_dedicated: true
	}
}

// ---------------------------------------------------------------------------
// Quota limits
// ---------------------------------------------------------------------------

export type LimitKey =
	| 'storage_bytes_total'
	| 'storage_bytes_per_scene'
	| 'scenes_total'
	| 'scenes_published_concurrent'
	| 'projects_total'
	| 'folders_total'
	| 'org_seats'
	| 'api_keys_per_org'

/*
  A total record over `LimitKey`, so a limit added to the union and not here
  fails to compile. A `Set` for the prototype reason `isPlan` gives.
*/
const LIMIT_LOOKUP: ReadonlySet<string> = new Set<string>(
	Object.keys({
		storage_bytes_total: true,
		storage_bytes_per_scene: true,
		scenes_total: true,
		scenes_published_concurrent: true,
		projects_total: true,
		folders_total: true,
		org_seats: true,
		api_keys_per_org: true
	} satisfies Record<LimitKey, true>)
)

/** Whether an untrusted value, such as a refusal body's `limitKey`, names a limit. */
export function isLimitKey(value: unknown): value is LimitKey {
	return typeof value === 'string' && LIMIT_LOOKUP.has(value)
}

/**
 * Numeric quota limits per plan.
 * `null` = unlimited (enterprise custom; read from org_limit_overrides).
 */
export const PLAN_LIMITS: Record<Plan, Record<LimitKey, number | null>> = {
	free: {
		storage_bytes_total: 500_000_000, // 500 MB
		storage_bytes_per_scene: 50_000_000, // 50 MB
		scenes_total: 10,
		scenes_published_concurrent: 3,
		projects_total: 1,
		folders_total: 25,
		org_seats: 1,
		api_keys_per_org: 2
	},
	pro: {
		storage_bytes_total: 10_000_000_000, // 10 GB
		storage_bytes_per_scene: 200_000_000, // 200 MB
		scenes_total: 200,
		scenes_published_concurrent: 50,
		projects_total: 20,
		folders_total: 500,
		org_seats: 1,
		api_keys_per_org: 10
	},
	business: {
		storage_bytes_total: 100_000_000_000, // 100 GB
		storage_bytes_per_scene: 500_000_000, // 500 MB
		scenes_total: 2_000,
		scenes_published_concurrent: 100,
		projects_total: null, // Unlimited
		folders_total: 5_000,
		org_seats: null, // Unlimited
		api_keys_per_org: 50
	},
	enterprise: {
		storage_bytes_total: null, // Custom
		storage_bytes_per_scene: null, // Custom
		scenes_total: null, // Unlimited
		scenes_published_concurrent: null, // Unlimited
		projects_total: null, // Unlimited
		folders_total: null, // Unlimited
		org_seats: null, // Custom
		api_keys_per_org: null // Unlimited
	}
}

/**
 * The plan each plan moves up to. One ladder for the whole product.
 *
 * There were two. `getRecommendedUpgrade` held this map inside
 * `entitlement-service.server.ts`, where no component could import it, so the
 * billing page wrote its own - first as `plan === 'pro' ? 'business' : 'pro'`,
 * which sent Business to Pro, and then as a second map that disagreed with the
 * first at Business. Every refusal the server raises names a plan from this one;
 * every button a page draws should too.
 */
export const RECOMMENDED_UPGRADE: Record<Plan, Plan | null> = {
	free: 'business',
	pro: 'business',
	business: 'enterprise',
	enterprise: null
}

/**
 * The next plan up, when it is one that can be bought here.
 *
 * `null` for Business, whose next plan is Enterprise: the reader is sent to talk
 * to someone rather than to a checkout that cannot sell it.
 *
 * `isPaidPlan` rather than a membership test on `PURCHASABLE_PLANS`, because it
 * narrows: the return type is `PaidPlan`, so a caller cannot pass the result to
 * checkout without the compiler having already agreed it is sellable. It also
 * absorbs the `null` case, since it tests for a string before anything else.
 */
export function getPurchasableUpgrade(plan: Plan): PaidPlan | null {
	const next = RECOMMENDED_UPGRADE[plan]
	return isPaidPlan(next) ? next : null
}

/** Billing states that downgrade effective access to free-tier plan baselines. */
export const BILLING_STATES_DOWNGRADED_TO_FREE: ReadonlySet<BillingState> =
	new Set(['canceled', 'incomplete', 'incomplete_expired'])

/**
 * Billing states with read-only access semantics.
 * These states keep the subscribed plan context but block mutation actions.
 */
export const READ_ONLY_BILLING_STATES: ReadonlySet<BillingState> = new Set([
	'unpaid',
	'paused'
])

/** Billing states that do not grant full plan access. */
export const BLOCKING_BILLING_STATES: ReadonlySet<BillingState> = new Set([
	...BILLING_STATES_DOWNGRADED_TO_FREE,
	...READ_ONLY_BILLING_STATES
])

/** Returns true when the billing state should be treated as free-tier. */
export function isBillingStateDowngradedToFree(state: BillingState): boolean {
	return BILLING_STATES_DOWNGRADED_TO_FREE.has(state)
}

/** Returns true when the billing state should be treated as read-only. */
export function isBillingStateReadOnly(state: BillingState): boolean {
	return READ_ONLY_BILLING_STATES.has(state)
}
