import { and, eq } from 'drizzle-orm'

import {
	getDbClient,
	type DbExecutor,
	type DbTransaction
} from '../../../db/client'
import {
	organizationInvitationProjects,
	organizationInvitations
} from '../../../db/schema/core/organization-invitations'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { projectMembers } from '../../../db/schema/project/project-members'
import { getQuotaLimit } from '../billing/entitlement-service.server'
import { lockOrganizations } from '../organization/end-organization.server'
import { findInvitation } from './find-invitation.server'
import { mayAddPeople } from './invitation-access.server'
import { countPeople, senderMayStillInvite } from './invitation-rows.server'
import { invitationState } from './invitation-state'

import type { InvitationView } from './invitation-copy'
import type { User } from '@supabase/supabase-js'

const db = getDbClient()

type Invitation = typeof organizationInvitations.$inferSelect

const isId = (value: string) =>
	/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)

/** Only the invited address answers, and only once it is confirmed theirs. */
const isInvited = (invitation: Pick<Invitation, 'email'>, user: User) =>
	Boolean(user.email_confirmed_at) &&
	user.email?.toLowerCase() === invitation.email

/** What the page shows this person, or the organization they are in already. */
export async function viewInvitation(
	invitationId: string,
	user: User
): Promise<InvitationView | { kind: 'joined'; organizationId: string }> {
	if (!isId(invitationId)) return { kind: 'not-valid' }

	// First, and whatever became of whoever sent it: they are in.
	const [joined] = await db
		.select({ organizationId: organizationMemberships.organizationId })
		.from(organizationInvitations)
		.innerJoin(
			organizationMemberships,
			and(
				eq(
					organizationMemberships.organizationId,
					organizationInvitations.organizationId
				),
				eq(organizationMemberships.userId, organizationInvitations.acceptedBy)
			)
		)
		.where(
			and(
				eq(organizationInvitations.id, invitationId),
				eq(organizationInvitations.acceptedBy, user.id)
			)
		)
		.limit(1)
	if (joined) return { kind: 'joined', ...joined }

	const found = await findInvitation(db, invitationId)
	if (!found) return { kind: 'not-valid' }

	const { invitation, offer } = found
	if (invitationState(invitation) !== 'open') return { kind: 'not-valid' }

	const email = user.email ?? ''
	if (!isInvited(invitation, user)) return { kind: 'other-address', email }

	const canJoin =
		(await mayAddPeople(invitation.organizationId, invitation.role)) &&
		(await hasFreeSeat(db, invitation.organizationId))
	return { kind: 'offer', offer, email, canJoin }
}

/**
 * Adds the person to the organization, or answers false and leaves the
 * invitation as it is. The page then says why, by looking again.
 */
export async function joinOrganization(
	invitationId: string,
	user: User
): Promise<{ organizationId: string } | null> {
	const open = await getOpenInvitation(db, invitationId, user)
	// Before the transaction, which reads on a connection of its own.
	if (!open || !(await mayAddPeople(open.organizationId, open.role)))
		return null

	return answer(invitationId, user, async (tx, invitation) => {
		const { organizationId, role, invitedBy, createdAt } = invitation

		if (!(await hasFreeSeat(tx, organizationId))) return null

		const invitedTo = await tx
			.select()
			.from(organizationInvitationProjects)
			.where(eq(organizationInvitationProjects.invitationId, invitation.id))
		if (role === 'external' && invitedTo.length === 0) return null

		await tx
			.insert(organizationMemberships)
			.values({
				organizationId,
				userId: user.id,
				role,
				invitedAt: createdAt,
				invitedBy
			})
			// Added another way meanwhile: then their role there stays.
			.onConflictDoNothing({
				target: [
					organizationMemberships.userId,
					organizationMemberships.organizationId
				]
			})

		if (role === 'external') {
			await tx
				.insert(projectMembers)
				.values(
					invitedTo.map(({ projectId }) => ({
						projectId,
						organizationId,
						userId: user.id
					}))
				)
				.onConflictDoNothing()
		}

		await tx
			.update(organizationInvitations)
			.set({ acceptedAt: new Date(), acceptedBy: user.id })
			.where(eq(organizationInvitations.id, invitation.id))
		return { organizationId }
	})
}

/** Works whatever the organization pays for, and with the switch off. */
export async function declineInvitation(
	invitationId: string,
	user: User
): Promise<void> {
	await answer(invitationId, user, async (tx, invitation) => {
		await tx
			.update(organizationInvitations)
			.set({ declinedAt: new Date() })
			.where(eq(organizationInvitations.id, invitation.id))
		return null
	})
}

/**
 * Runs an answer to an open invitation, if this person may give one. The
 * organization is held first, as in every other step: two people cannot take
 * the last seat, and nobody joins through an invitation being withdrawn.
 */
async function answer<T>(
	invitationId: string,
	user: User,
	apply: (tx: DbTransaction, invitation: Invitation) => Promise<T>
): Promise<T | null> {
	const before = await getOpenInvitation(db, invitationId, user)
	if (!before) return null

	return db.transaction(async (tx) => {
		await lockOrganizations(tx, [before.organizationId])
		const invitation = await getOpenInvitation(tx, invitationId, user)
		return invitation && apply(tx, invitation)
	})
}

async function getOpenInvitation(
	executor: DbExecutor,
	invitationId: string,
	user: User
): Promise<Invitation | null> {
	if (!isId(invitationId)) return null
	const [row] = await executor
		.select({ invitation: organizationInvitations })
		.from(organizationInvitations)
		.innerJoin(organizationMemberships, senderMayStillInvite())
		.where(eq(organizationInvitations.id, invitationId))
		.limit(1)

	return row &&
		isInvited(row.invitation, user) &&
		invitationState(row.invitation) === 'open'
		? row.invitation
		: null
}

async function hasFreeSeat(
	executor: DbExecutor,
	organizationId: string
): Promise<boolean> {
	const { limit } = await getQuotaLimit(organizationId, 'org_seats', executor)
	return limit === null || (await countPeople(executor, organizationId)) < limit
}
