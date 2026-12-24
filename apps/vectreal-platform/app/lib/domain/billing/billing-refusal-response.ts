import { ApiResponse } from '@shared/utils'

import { isBillingStateReadOnly } from '../../../constants/plan-config'
import {
	describeNoRoom,
	describeNotPossible
} from '../../../constants/product-copy'
import { EntitlementRequiredError } from './entitlement-required-error'
import { QuotaExceededError } from './quota-exceeded-error'

import type { RefusalReader } from './upgrade-action'

/**
 * A quota refusal with the fields the upgrade prompt reads. Four routes built
 * this response field by field before it had an owner.
 *
 * The reader is resolved by the caller (`resolveRefusalReader`), because that
 * reads the role, Stripe and the checkout switch, and this stays pure.
 */
export function quotaExceededResponse(
	error: QuotaExceededError,
	reader: RefusalReader
): Response {
	if (!reader.managesBilling) {
		return ApiResponse.forbidden(describeNoRoom(reader.ask).body)
	}
	const { upgrade } = reader
	return ApiResponse.quotaExceeded(
		error.message,
		{
			limitKey: error.limitKey,
			currentValue: error.currentValue,
			limit: error.limit,
			plan: error.plan,
			upgradeTo: error.upgradeTo
		},
		upgrade
	)
}

/**
 * The response for a billing refusal, or `null` when `error` is not one.
 *
 * Read-only billing is a payment, not an upgrade: the plan still grants the
 * entitlement and the account has simply stopped paying for it. Sending 403
 * there tells the owner to buy something they already own, so it is 402.
 */
export function billingRefusalResponse(
	error: unknown,
	reader: RefusalReader
): Response | null {
	if (error instanceof EntitlementRequiredError) {
		// The status would tell the billing state too.
		if (!reader.managesBilling) {
			return ApiResponse.forbidden(describeNotPossible(reader.ask))
		}
		return isBillingStateReadOnly(error.billingState)
			? ApiResponse.paymentRequired(error.message, undefined, reader.upgrade)
			: ApiResponse.forbidden(error.message)
	}
	if (error instanceof QuotaExceededError) {
		return quotaExceededResponse(error, reader)
	}
	return null
}
