import { and, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm'

import {
	getDbClient,
	type DbExecutor,
	type DbTransaction
} from '../../../db/client'
import { organizationInvitations } from '../../../db/schema/core/organization-invitations'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { users } from '../../../db/schema/core/users'
import { rolesFor } from '../dashboard/dashboard-operations'
import { INVITATION_KEPT } from './invitation-state'

/** Neither accepted, declined nor withdrawn: open or expired. */
export const isUnanswered = () =>
	and(
		isNull(organizationInvitations.acceptedAt),
		isNull(organizationInvitations.declinedAt),
		isNull(organizationInvitations.withdrawnAt)
	)

/**
 * Joins the membership of whoever sent an invitation, and finds nothing once
 * they may not invite anymore. What they sent is withdrawn at that moment too;
 * this also holds when something else took their role, such as a server of the
 * release before, which knows no invitations.
 */
export const senderMayStillInvite = () =>
	and(
		eq(
			organizationMemberships.organizationId,
			organizationInvitations.organizationId
		),
		eq(organizationMemberships.userId, organizationInvitations.invitedBy),
		inArray(organizationMemberships.role, [
			...rolesFor('organization-member:invite')
		])
	)

/** Everybody in an organization, its owner and external people included. */
export async function countPeople(
	executor: DbExecutor,
	organizationId: string
): Promise<number> {
	return executor.$count(
		organizationMemberships,
		eq(organizationMemberships.organizationId, organizationId)
	)
}

/**
 * The seats taken: the people, and every open invitation, which holds one
 * until it is answered. `exceptInvitationId` is the one being sent again.
 *
 * For adding somebody new. Whoever accepts has their seat already, so there
 * only the people count: two open invitations would otherwise keep each other
 * out once the limit was lowered.
 */
export async function countSeats(
	organizationId: string,
	{
		exceptInvitationId,
		executor = getDbClient()
	}: { exceptInvitationId?: string; executor?: DbExecutor } = {}
): Promise<number> {
	const invited = await executor.$count(
		organizationInvitations,
		and(
			eq(organizationInvitations.organizationId, organizationId),
			isUnanswered(),
			gt(organizationInvitations.expiresAt, new Date()),
			exceptInvitationId
				? ne(organizationInvitations.id, exceptInvitationId)
				: undefined
		)
	)
	return (await countPeople(executor, organizationId)) + invited
}

/**
 * Withdraws what somebody sent, for when they leave or may no longer invite:
 * nobody comes in through a door of theirs. The caller holds the organizations.
 */
export async function withdrawInvitationsFrom(
	tx: DbTransaction,
	organizationIds: readonly string[],
	userId: string
): Promise<void> {
	await tx
		.update(organizationInvitations)
		.set({ withdrawnAt: new Date() })
		.where(
			and(
				inArray(organizationInvitations.organizationId, [...organizationIds]),
				eq(organizationInvitations.invitedBy, userId),
				isUnanswered()
			)
		)
}

/**
 * Settles the invitation of somebody who is being added directly, so it neither
 * holds a second seat nor can be sent again. The caller holds the organization.
 */
export async function settleInvitationOf(
	tx: DbTransaction,
	organizationId: string,
	userId: string
): Promise<void> {
	await tx
		.update(organizationInvitations)
		.set({ acceptedAt: new Date(), acceptedBy: userId })
		.where(
			and(
				eq(organizationInvitations.organizationId, organizationId),
				inArray(
					organizationInvitations.email,
					tx
						.select({ email: sql`lower(${users.email})` })
						.from(users)
						.where(eq(users.id, userId))
				),
				isUnanswered()
			)
		)
}

/** Hands what a former owner sent to the new one. The caller holds the organization. */
export async function handOverInvitations(
	tx: DbTransaction,
	organizationId: string,
	from: string,
	to: string
): Promise<void> {
	await tx
		.update(organizationInvitations)
		.set({ invitedBy: to })
		.where(
			and(
				eq(organizationInvitations.organizationId, organizationId),
				eq(organizationInvitations.invitedBy, from),
				isUnanswered()
			)
		)
}

/**
 * Deletes the invitations, and with them the addresses, nobody needs anymore.
 * It skips a row somebody else holds: two servers may do this at once, and
 * must not wait for each other.
 */
export async function deleteOldInvitations(
	executor: DbExecutor
): Promise<void> {
	const { id, acceptedAt, declinedAt, withdrawnAt, expiresAt } =
		organizationInvitations
	const old = executor
		.select({ id })
		.from(organizationInvitations)
		.where(
			lt(
				sql`coalesce(${acceptedAt}, ${declinedAt}, ${withdrawnAt}, ${expiresAt})`,
				new Date(Date.now() - INVITATION_KEPT).toISOString()
			)
		)
		.for('update', { skipLocked: true })

	await executor
		.delete(organizationInvitations)
		.where(inArray(organizationInvitations.id, old))
}
