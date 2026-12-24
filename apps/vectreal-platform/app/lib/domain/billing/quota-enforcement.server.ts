/**
 * Refuses an operation that would take an organization past a plan limit.
 *
 * Counts real rows rather than reading a usage counter, which is the whole
 * point of it. The `checkQuota` helper it replaced read `org_usage_counters`,
 * and nothing in the app ever called `incrementUsage` or `decrementUsage`, so
 * every counter sat at zero and it could not report an exceeded limit for any
 * organization. Four call sites routed their guard through it and enforced
 * nothing for the life of the product: a free organization could create its
 * second project by resubmitting the ordinary form. That helper and its module
 * are deleted; any counter nothing increments would recreate the same trap.
 *
 * `getQuotaLimit` is used as-is. The limit side reads plan config and per-org
 * overrides and works; only the usage side was inert.
 *
 * `measure` is a callback so the query stays next to the rows it counts and
 * runs only when a limit actually applies. `getQuotaLimit` has already merged
 * any per-org override by the time it returns, so a `null` here means unlimited
 * rather than "look somewhere else", and no count is issued.
 */

import {
	getQuotaLimit,
	getRecommendedUpgrade
} from './entitlement-service.server'
import { QuotaExceededError } from './quota-exceeded-error'

import type { LimitKey } from '../../../constants/plan-config'
import type { DbExecutor } from '../../../db/client'

export async function assertWithinQuota(params: {
	organizationId: string
	limitKey: LimitKey
	/** Current usage, measured from rows that exist. */
	measure: () => Promise<number>
	/** What this operation would add. Defaults to one row. */
	adds?: number
	/** Built only on refusal, so it can name the limit it hit. */
	message: (context: { limit: number; current: number }) => string
	/** The transaction `measure` runs in, so the limit is read there too. */
	executor?: DbExecutor
}): Promise<void> {
	const {
		organizationId,
		limitKey,
		measure,
		adds = 1,
		message,
		executor
	} = params

	const { limit, effectivePlan } = await getQuotaLimit(
		organizationId,
		limitKey,
		executor
	)
	if (limit === null) {
		return
	}

	const current = await measure()
	if (current + adds <= limit) {
		return
	}

	throw new QuotaExceededError({
		organizationId,
		limitKey,
		currentValue: current,
		limit,
		plan: effectivePlan,
		upgradeTo: getRecommendedUpgrade(effectivePlan),
		message: message({ limit, current })
	})
}
