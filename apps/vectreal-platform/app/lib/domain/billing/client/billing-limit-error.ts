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

	constructor(params: {
		reason: BillingLimitReason
		message: string
		status: number
		quota?: BillingQuotaPayload | null
		upgrade?: UpgradeAction | null
	}) {
		super(params.message)
		this.name = 'BillingLimitError'
		this.reason = params.reason
		this.status = params.status
		this.quota = params.quota ?? null
		this.upgrade = params.upgrade ?? null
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

export function toUpgradeModalPayload(error: BillingLimitError): {
	reason: 'feature_not_available' | 'plan_inactive' | 'quota_exceeded'
	message: string
	limitKey?: string
	currentValue?: number
	limit?: null | number
	plan?: Plan
	upgradeTo?: null | Plan
} {
	const plan = asPlan(error.quota?.plan)
	const upgradeTo = asPlan(error.quota?.upgradeTo)

	return {
		reason: error.reason,
		message: error.message,
		limitKey: error.quota?.limitKey,
		currentValue: error.quota?.currentValue,
		limit: error.quota?.limit,
		plan: plan ?? undefined,
		upgradeTo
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
	const quota = parseQuotaPayload(payload)
	if (!quota || !isLimitKey(quota.limitKey) || !isPlan(quota.plan)) {
		return null
	}
	const upgradeTo = asPlan(quota.upgradeTo)
	return {
		...describeLimitReached({
			limitKey: quota.limitKey,
			limit: quota.limit ?? null,
			plan: quota.plan,
			upgradeTo
		}),
		upgrade: parseUpgradeAction(payload),
		limitKey: quota.limitKey,
		plan: quota.plan
	}
}
