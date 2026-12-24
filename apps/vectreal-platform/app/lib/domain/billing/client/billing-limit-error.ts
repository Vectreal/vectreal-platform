import {
	isLimitKey,
	isPlan,
	type Plan
} from '../../../../constants/plan-config'
import { describeLimitReached } from '../../../../constants/product-copy'
import {
	parseUpgradeAction,
	type LimitNoticeData,
	type UpgradeAction
} from '../upgrade-action'

export interface BillingQuotaPayload {
	limitKey?: string
	currentValue?: number
	limit?: null | number
	plan?: string
	upgradeTo?: null | string
}

export type BillingLimitReason = 'quota_exceeded' | 'plan_inactive'

export class BillingLimitError extends Error {
	readonly reason: BillingLimitReason
	readonly status: number
	readonly quota: BillingQuotaPayload | null
	/** What the server says the reader can do about it, if anything. */
	readonly upgrade: UpgradeAction | null
	/**
	  What else would let it through, said after the limit: a sentence the
	  client adds, such as leaving the original out of a save.
	*/
	readonly detail: string | null

	constructor(params: {
		reason: BillingLimitReason
		message: string
		status: number
		quota?: BillingQuotaPayload | null
		upgrade?: UpgradeAction | null
		detail?: string | null
	}) {
		super(params.message)
		this.name = 'BillingLimitError'
		this.reason = params.reason
		this.status = params.status
		this.quota = params.quota ?? null
		this.upgrade = params.upgrade ?? null
		this.detail = params.detail ?? null
	}
}

export function isBillingLimitError(
	error: unknown
): error is BillingLimitError {
	return error instanceof BillingLimitError
}

function parseQuotaPayload(payload: unknown): BillingQuotaPayload | null {
	if (!payload || typeof payload !== 'object' || !('quota' in payload)) {
		return null
	}

	const quota = (payload as { quota?: unknown }).quota
	if (!quota || typeof quota !== 'object') {
		return null
	}

	const typed = quota as Record<string, unknown>
	return {
		limitKey: typeof typed.limitKey === 'string' ? typed.limitKey : undefined,
		currentValue:
			typeof typed.currentValue === 'number' ? typed.currentValue : undefined,
		limit:
			typed.limit === null || typeof typed.limit === 'number'
				? (typed.limit as null | number)
				: undefined,
		plan: typeof typed.plan === 'string' ? typed.plan : undefined,
		upgradeTo:
			typed.upgradeTo === null || typeof typed.upgradeTo === 'string'
				? (typed.upgradeTo as null | string)
				: undefined
	}
}

export function createBillingLimitErrorFromResponse(
	status: number,
	payload: unknown,
	fallbackMessage: string
): BillingLimitError | null {
	if (status !== 402 && status !== 403) {
		return null
	}

	const message =
		typeof payload === 'object' &&
		payload !== null &&
		'error' in payload &&
		typeof (payload as { error?: unknown }).error === 'string'
			? (payload as { error: string }).error
			: fallbackMessage

	return new BillingLimitError({
		reason: status === 402 ? 'plan_inactive' : 'quota_exceeded',
		message,
		status,
		quota: parseQuotaPayload(payload),
		upgrade: parseUpgradeAction(payload)
	})
}

function asPlan(value: string | null | undefined): Plan | null {
	return isPlan(value) ? value : null
}

/** The words payment refusals are drawn with: billing, not a limit. */
const PAYMENT_REQUIRED_TITLE = 'Payment required'

function noticeFromQuota(
	quota: BillingQuotaPayload | null,
	upgrade: UpgradeAction | null
): LimitNoticeData | null {
	if (!quota || !isLimitKey(quota.limitKey) || !isPlan(quota.plan)) {
		return null
	}
	return {
		...describeLimitReached({
			limitKey: quota.limitKey,
			limit: quota.limit ?? null,
			plan: quota.plan,
			upgradeTo: asPlan(quota.upgradeTo)
		}),
		upgrade,
		limitKey: quota.limitKey,
		plan: quota.plan
	}
}

/**
 * The notice for a refused save, publish or upload, or `null` when the
 * refusal says too little to draw one and its message is all there is.
 *
 * A limit is said the way every other reached limit is. A payment refusal
 * (402) keeps the server's own sentence, since it says what stopped; its
 * action opens billing.
 */
export function limitNoticeOf(
	error: BillingLimitError
): LimitNoticeData | null {
	const fromQuota = noticeFromQuota(error.quota, error.upgrade)
	if (fromQuota) {
		return error.detail
			? { ...fromQuota, body: `${fromQuota.body} ${error.detail}` }
			: fromQuota
	}
	if (error.reason !== 'plan_inactive') return null
	return {
		title: PAYMENT_REQUIRED_TITLE,
		body: error.message,
		upgrade: error.upgrade,
		limitKey: null,
		plan: null
	}
}

/**
 * The limit notice for a quota refusal body, or `null` when the body is not
 * one. For a client that reads the JSON itself, such as a fetcher, where the
 * status is not at hand; the words come from the same `describeLimitReached`
 * the server uses for its own notices.
 */
export function limitNoticeFromRefusal(
	payload: unknown
): LimitNoticeData | null {
	return noticeFromQuota(
		parseQuotaPayload(payload),
		parseUpgradeAction(payload)
	)
}
