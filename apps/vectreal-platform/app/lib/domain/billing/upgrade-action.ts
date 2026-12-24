import { DASHBOARD_ROUTES } from '../../../constants/dashboard'
import {
	isPaidPlan,
	isPlan,
	type LimitKey,
	type Plan
} from '../../../constants/plan-config'

/**
 * Where a refusal sends the reader, decided once on the server.
 *
 * A refusal used to name only the plan above, and every client turned that
 * into a dialog, which linked to the upgrade page, which linked to Stripe:
 * three presses from "you hit a limit" to paying for more. The refusal now
 * says what its one action does, so the surface that shows it can do that
 * directly.
 *
 * - `checkout`: a new subscription. The client posts the plan to
 *   `/api/billing/checkout` and follows its redirect to Stripe.
 * - `change`: the organization already has a Stripe subscription. `href` opens
 *   the upgrade page: an active one is changed in place and billed at once
 *   with proration, so that page's confirm is the charge, and any other one
 *   needs the reader to see what they hold before buying again.
 * - `contact`: Enterprise, or a plan that cannot be bought here right now (the
 *   checkout switch is shut, or Stripe has no live monthly price for it).
 * - `billing`: a payment problem (read-only or past due). A bigger plan does
 *   not fix it, and buying one would open a second subscription.
 *
 * `href` is always a page a person can open, so an agent or the CLI can print
 * it. For `checkout` it is the upgrade page, the same purchase one press later.
 */
export type UpgradeActionKind = 'checkout' | 'change' | 'contact' | 'billing'

export interface UpgradeAction {
	kind: UpgradeActionKind
	/** The plan the action moves to; `null` for `billing`. */
	plan: Plan | null
	href: string
}

/**
 * Who a billing refusal is told to, and what they can do about it. Somebody
 * who does not manage the organization's billing learns whom to ask, and
 * neither the count, the limit, the plan nor the billing state.
 */
export type RefusalReader =
	| {
			managesBilling: true
			/** Null when they have nothing to press. */
			upgrade: UpgradeAction | null
	  }
	| {
			managesBilling: false
			/** A sentence, from `describeWhomToAsk`. */
			ask: string
	  }

/**
 * Everything the limit notice draws for a refusal the server already has:
 * the words and the action. Built by `limitNoticeFor`, read by `LimitNotice`.
 */
export interface LimitNoticeData {
	title: string
	body: string
	upgrade: UpgradeAction | null
	/** `null` for a payment refusal, which is about billing, not a limit. */
	limitKey: LimitKey | null
	plan: Plan | null
}

/** The billing period a jump-off buys. Annual is chosen on the upgrade page. */
export const JUMP_OFF_BILLING_PERIOD = 'monthly' as const

export interface UpgradeActionInput {
	/** The plan above, from `RECOMMENDED_UPGRADE`. */
	upgradeTo: Plan | null
	/** The refusal is about payment (read-only or past due), not the plan. */
	paymentRequired: boolean
	/**
	 * The reader can change this organization's plan. Checkout sells to the
	 * reader's own default organization only, so a member of someone else's
	 * organization has nothing to press.
	 */
	canChangePlan: boolean
	/**
	 * The organization holds an Enterprise contract. It may read as Free while
	 * a contract lapses, but checkout refuses it, so the answer is a person.
	 */
	onContract: boolean
	/** The checkout kill switch is open for this reader. */
	checkoutOpen: boolean
	/** Stripe has a live monthly price for `upgradeTo`. */
	priced: boolean
	/**
	 * The organization has a Stripe subscription in any state. One press
	 * straight to hosted checkout is only for an organization with none,
	 * because checkout opens a new subscription for anything not `active`.
	 */
	hasSubscription: boolean
}

export function decideUpgradeAction(
	input: UpgradeActionInput
): UpgradeAction | null {
	if (!input.canChangePlan) return null

	if (input.paymentRequired) {
		return { kind: 'billing', plan: null, href: DASHBOARD_ROUTES.BILLING }
	}

	const { upgradeTo } = input
	if (input.onContract) {
		return { kind: 'contact', plan: 'enterprise', href: '/contact' }
	}
	if (upgradeTo === 'enterprise') {
		return { kind: 'contact', plan: upgradeTo, href: '/contact' }
	}
	if (!isPaidPlan(upgradeTo)) return null

	if (!input.checkoutOpen || !input.priced) {
		return { kind: 'contact', plan: upgradeTo, href: '/contact' }
	}

	return {
		kind: input.hasSubscription ? 'change' : 'checkout',
		plan: upgradeTo,
		href: `${DASHBOARD_ROUTES.BILLING_UPGRADE}?plan=${upgradeTo}`
	}
}

const KINDS: ReadonlySet<string> = new Set<UpgradeActionKind>([
	'checkout',
	'change',
	'contact',
	'billing'
])

/**
 * Reads the `upgrade` field of a refusal body, or `null` when it is absent or
 * not one this client understands. The body comes over the network, so every
 * field is checked rather than cast.
 */
export function parseUpgradeAction(payload: unknown): UpgradeAction | null {
	if (!payload || typeof payload !== 'object' || !('upgrade' in payload)) {
		return null
	}
	const upgrade = (payload as { upgrade?: unknown }).upgrade
	if (!upgrade || typeof upgrade !== 'object') return null

	const { kind, plan, href } = upgrade as Record<string, unknown>
	if (typeof kind !== 'string' || !KINDS.has(kind)) return null
	/*
	  Same-origin paths only. A browser reads `//host` as another origin, and
	  normalizes `/\host` to it, so a second slash or any backslash is refused.
	*/
	if (
		typeof href !== 'string' ||
		!href.startsWith('/') ||
		href.startsWith('//') ||
		href.includes('\\')
	) {
		return null
	}
	if (plan !== null && !isPlan(plan)) return null

	return { kind: kind as UpgradeActionKind, plan, href }
}
