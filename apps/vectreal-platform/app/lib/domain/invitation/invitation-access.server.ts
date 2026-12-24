import { isBillingStateReadOnly } from '../../../constants/plan-config'
import { isServerSwitchOn } from '../../server-switches.server'
import { hasEntitlement } from '../billing/entitlement-service.server'

import type { DbExecutor } from '../../../db/client'
import type { MembershipRole } from '../dashboard/dashboard-operations'

/**
 * Whether an organization can add people by invitation: the switch is on, its
 * plan has room for a team, and it is not read-only for an unpaid bill. Asked
 * when one is sent and again when it is accepted. Taking one back, or saying
 * no to it, never asks.
 */
export async function mayAddPeople(
	organizationId: string,
	role: MembershipRole,
	executor?: DbExecutor
): Promise<boolean> {
	if (!isServerSwitchOn('PROJECT_SHARING_ENABLED')) return false

	const team = await hasEntitlement(
		organizationId,
		'org_multi_member',
		executor
	)
	if (!team.granted || isBillingStateReadOnly(team.billingState)) return false

	return (
		role !== 'admin' ||
		(await hasEntitlement(organizationId, 'org_roles', executor)).granted
	)
}
