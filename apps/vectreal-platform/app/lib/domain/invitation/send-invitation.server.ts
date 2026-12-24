import {
	and,
	desc,
	eq,
	gt,
	isNull,
	max,
	notExists,
	or,
	sql,
	sum
} from 'drizzle-orm'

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
import { users } from '../../../db/schema/core/users'
import { sendInvitationEmail } from '../../email/invitation-email-sender.server'
import { reportServerError } from '../../observability/report-server-error.server'
import { assertWithinQuota } from '../billing/quota-enforcement.server'
import { assertDashboardPermission } from '../dashboard/dashboard-permissions.server'
import { lockOrganizations } from '../organization/end-organization.server'
import {
	getOrganizationDetailForUser,
	OrganizationChangeError,
	updateOrganizationName
} from '../organization/organization-repository.server'
import { isUnnamedOrganization } from '../user/given-names'
import {
	findInvitation,
	getProjectsOfInvitations
} from './find-invitation.server'
import { mayAddPeople } from './invitation-access.server'
import { countSeats, isUnanswered } from './invitation-rows.server'
import {
	INVITATION_LIFETIME,
	INVITATION_LIMITS,
	invitationState,
	type ListedInvitation
} from './invitation-state'

import type { organizations } from '../../../db/schema/core/organizations'
import type {
	AssignableRole,
	MembershipRole
} from '../dashboard/dashboard-operations'

const db = getDbClient()

export type InvitedRole = Exclude<AssignableRole, 'owner'>

export interface SentInvitation {
	/** False when the invitation stands but its email did not go out. */
	emailSent: boolean
}

interface Sender {
	organizationId: string
	actorUserId: string
	/** Where the app runs, for the link. */
	appUrl: string
}

/**
 * Holds the organization, then reads the person's role in it, so somebody
 * being removed at this moment cannot slip an invitation in.
 */
export async function lockForInviting(
	tx: DbTransaction,
	organizationId: string,
	actorUserId: string
): Promise<typeof organizations.$inferSelect> {
	await lockOrganizations(tx, [organizationId])
	const { membership, organization } = await getOrganizationDetailForUser(
		organizationId,
		actorUserId,
		tx
	)
	assertDashboardPermission('organization-member:invite', membership)
	return organization
}

/** Nobody is invited to "My Organization". */
export function assertNamed({ name }: { name: string }): void {
	if (!isUnnamedOrganization(name)) return
	throw new OrganizationChangeError(
		'Give your organization a name before you invite people.',
		409
	)
}

export async function assertAddsPeople(
	organizationId: string,
	role: MembershipRole,
	executor?: DbExecutor
): Promise<void> {
	if (await mayAddPeople(organizationId, role, executor)) return
	throw new OrganizationChangeError(
		"Your organization can't invite people right now.",
		403
	)
}

/** Invites an address, or sends the invitation it already has once more. */
export async function inviteToOrganization({
	email,
	role,
	organizationName,
	...sender
}: Sender & {
	email: string
	role: InvitedRole
	/** Its first proper name, set together with the invitation or not at all. */
	organizationName?: string
}): Promise<SentInvitation> {
	const { organizationId, actorUserId } = sender
	const address = email.trim().toLowerCase()
	await assertAddsPeople(organizationId, role)

	const invitationId = await db.transaction(async (tx) => {
		const organization = await lockForInviting(tx, organizationId, actorUserId)
		assertNamed(
			organizationName && isUnnamedOrganization(organization.name)
				? await updateOrganizationName(
						organizationId,
						actorUserId,
						organizationName,
						tx
					)
				: organization
		)

		return renew(tx, { organizationId, actorUserId, address, role })
	})

	return sendEmail(invitationId, sender)
}

/** Sends an open or expired invitation again, which starts a new week. */
export async function resendInvitation({
	invitationId,
	...sender
}: Sender & { invitationId: string }): Promise<SentInvitation> {
	const { organizationId, actorUserId } = sender
	const { role } = await getUnanswered(db, organizationId, invitationId)
	await assertAddsPeople(organizationId, role)

	await db.transaction(async (tx) => {
		assertNamed(await lockForInviting(tx, organizationId, actorUserId))
		// Again: it may have been answered since.
		const { email } = await getUnanswered(tx, organizationId, invitationId)
		if (role === 'external') {
			const projectsOf = await getProjectsOfInvitations(tx, organizationId)
			if (!projectsOf.has(invitationId)) {
				throw new OrganizationChangeError(
					'The projects of this invitation are gone. Withdraw it, and invite them into another one.',
					409
				)
			}
		}
		await renew(tx, {
			organizationId,
			actorUserId,
			address: email,
			role,
			isResent: true
		})
	})

	return sendEmail(invitationId, sender)
}

/** Takes an invitation back. Whoever may invite may, for anybody's. */
export async function withdrawInvitation({
	organizationId,
	actorUserId,
	invitationId
}: Omit<Sender, 'appUrl'> & { invitationId: string }): Promise<void> {
	await db.transaction(async (tx) => {
		await lockForInviting(tx, organizationId, actorUserId)
		const { id } = await getUnanswered(tx, organizationId, invitationId)
		await tx
			.update(organizationInvitations)
			.set({ withdrawnAt: new Date() })
			.where(eq(organizationInvitations.id, id))
	})
}

/** The invitations whoever may invite sees beside the people, newest first. */
export async function listInvitations(
	organizationId: string
): Promise<ListedInvitation[]> {
	const asMember = db
		.select({ id: users.id })
		.from(users)
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.userId, users.id)
		)
		.where(
			and(
				eq(organizationMemberships.organizationId, organizationId),
				eq(sql`lower(${users.email})`, organizationInvitations.email)
			)
		)
	const rows = await db
		.select()
		.from(organizationInvitations)
		.where(
			and(
				eq(organizationInvitations.organizationId, organizationId),
				// Declined, and then added by somebody: they are among the people.
				or(isNull(organizationInvitations.declinedAt), notExists(asMember))
			)
		)
		.orderBy(desc(organizationInvitations.createdAt))

	const projectsOf = await getProjectsOfInvitations(db, organizationId)
	const invited = new Set<string>()
	return rows.flatMap((row) => {
		const state = invitationState(row)
		// Only the last word on an address: one declined and invited again is open.
		const isOlder = invited.has(row.email)
		invited.add(row.email)
		if (isOlder || state === 'accepted' || state === 'withdrawn') return []

		const { id, email, role, emailFailed, expiresAt, invitedBy } = row
		const projects = projectsOf.get(id) ?? []
		return [
			{ id, email, role, state, emailFailed, expiresAt, invitedBy, projects }
		]
	})
}

async function getUnanswered(
	executor: DbExecutor,
	organizationId: string,
	invitationId: string
) {
	const [invitation] = await executor
		.select()
		.from(organizationInvitations)
		.where(
			and(
				eq(organizationInvitations.id, invitationId),
				eq(organizationInvitations.organizationId, organizationId),
				isUnanswered()
			)
		)
		.limit(1)
	if (!invitation) {
		throw new OrganizationChangeError(
			'This invitation was already answered or withdrawn.',
			404
		)
	}
	return invitation
}

export async function findMember(
	tx: DbTransaction,
	organizationId: string,
	address: string
): Promise<{ id: string } | undefined> {
	const [person] = await tx
		.select({ id: users.id })
		.from(users)
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.userId, users.id)
		)
		.where(
			and(
				eq(organizationMemberships.organizationId, organizationId),
				eq(sql`lower(${users.email})`, address)
			)
		)
		.limit(1)
	return person
}

/**
 * Writes the one unanswered invitation of an address, new or renewed.
 *
 * An open one is added to: into a project, somebody invited as a member stays
 * one, and into the organization, they keep the projects. An expired one starts
 * over, or a role from back then would return with it.
 */
export async function renew(
	tx: DbTransaction,
	{
		organizationId,
		actorUserId,
		address,
		role,
		projectId,
		isResent = false
	}: {
		organizationId: string
		actorUserId: string
		address: string
		role: MembershipRole
		projectId?: string
		/** Exactly as it was, also once expired. */
		isResent?: boolean
	}
): Promise<string> {
	if (await findMember(tx, organizationId, address)) {
		// They see everybody in the list anyway, so this gives nothing away.
		throw new OrganizationChangeError(
			'This person is already in the organization.',
			409
		)
	}

	await assertMaySend(tx, organizationId, address)

	const [current] = await tx
		.select()
		.from(organizationInvitations)
		.where(
			and(
				eq(organizationInvitations.organizationId, organizationId),
				eq(organizationInvitations.email, address),
				isUnanswered()
			)
		)
		.limit(1)

	await assertWithinQuota({
		organizationId,
		limitKey: 'org_seats',
		executor: tx,
		measure: () =>
			countSeats(organizationId, {
				executor: tx,
				exceptInvitationId: current?.id
			}),
		message: ({ limit }) =>
			`Seat limit reached for your plan (${limit}). Remove a person, withdraw an invitation or upgrade to invite more.`
	})

	const now = new Date()
	const startsOver = current && !isResent && invitationState(current) !== 'open'
	const values = {
		role:
			projectId && current && !startsOver && current.role !== 'external'
				? current.role
				: role,
		invitedBy: actorUserId,
		lastSentAt: now,
		expiresAt: new Date(now.getTime() + INVITATION_LIFETIME),
		emailFailed: false
	}

	const addProject = async (invitationId: string) => {
		if (!projectId) return
		await tx
			.insert(organizationInvitationProjects)
			.values({ invitationId, organizationId, projectId })
			.onConflictDoNothing()
	}

	if (!current) {
		const [created] = await tx
			.insert(organizationInvitations)
			.values({ ...values, organizationId, email: address })
			.returning({ id: organizationInvitations.id })
		await addProject(created.id)
		return created.id
	}

	const isRecent =
		now.getTime() - current.lastSentAt.getTime() <
		INVITATION_LIMITS.addressWindow
	await tx
		.update(organizationInvitations)
		.set({ ...values, sentCount: isRecent ? current.sentCount + 1 : 1 })
		.where(eq(organizationInvitations.id, current.id))
	if (startsOver) {
		await tx
			.delete(organizationInvitationProjects)
			.where(eq(organizationInvitationProjects.invitationId, current.id))
	}
	await addProject(current.id)
	return current.id
}

/**
 * Refuses the email that would be one too many. An invitation counts with all
 * its emails for as long as the last one falls into the window, so the counts
 * can only err on the side of fewer.
 */
async function assertMaySend(
	tx: DbTransaction,
	organizationId: string,
	address: string
): Promise<void> {
	const {
		pause,
		perAddress,
		addressWindow,
		perOrganization,
		organizationWindow
	} = INVITATION_LIMITS
	const refuse = (message: string) => {
		throw new OrganizationChangeError(message, 409)
	}

	const toAddress = await countEmails(
		tx,
		organizationId,
		addressWindow,
		address
	)
	if (toAddress.last && Date.now() - toAddress.last.getTime() < pause) {
		refuse(
			`${address} got an invitation just now. Wait a minute before you send another.`
		)
	}
	if (toAddress.total >= perAddress) {
		refuse(
			`${address} got ${perAddress} invitation emails already. Wait a week before you send another.`
		)
	}

	const today = await countEmails(tx, organizationId, organizationWindow)
	if (today.total >= perOrganization) {
		refuse(
			`Your organization sent ${perOrganization} invitation emails today. Try again tomorrow.`
		)
	}
}

async function countEmails(
	executor: DbExecutor,
	organizationId: string,
	window: number,
	address?: string
): Promise<{ total: number; last: Date | null }> {
	const { sentCount, lastSentAt, email } = organizationInvitations
	const [row] = await executor
		.select({ total: sum(sentCount).mapWith(Number), last: max(lastSentAt) })
		.from(organizationInvitations)
		.where(
			and(
				eq(organizationInvitations.organizationId, organizationId),
				gt(lastSentAt, new Date(Date.now() - window)),
				address ? eq(email, address) : undefined
			)
		)
	return { total: row.total ?? 0, last: row.last }
}

/** Several at once, and how many of them did not go out. */
export async function sendInvitations(
	invitationIds: readonly string[],
	appUrl: string
): Promise<{ failed: number }> {
	let failed = 0
	// One after another: all at once would pass what Resend takes in a second.
	for (const id of invitationIds) {
		const { emailSent } = await sendEmail(id, { appUrl })
		if (!emailSent) failed++
	}
	return { failed }
}

/** After the transaction: an email cannot be rolled back. */
async function sendEmail(
	invitationId: string,
	{ appUrl }: Pick<Sender, 'appUrl'>
): Promise<SentInvitation> {
	try {
		const found = await findInvitation(db, invitationId)
		// Withdrawn or gone in the moment since: then there is nothing to send.
		if (!found || invitationState(found.invitation) !== 'open') {
			return { emailSent: false }
		}
		await sendInvitationEmail({
			offer: found.offer,
			inviterEmail: found.inviterEmail,
			recipient: found.invitation.email,
			invitationUrl: new URL(`/invite/${invitationId}`, appUrl).toString(),
			expiresAt: found.invitation.expiresAt
		})
		return { emailSent: true }
	} catch (error) {
		reportServerError(error, { properties: { invitationId } })
		await db
			.update(organizationInvitations)
			.set({ emailFailed: true })
			.where(eq(organizationInvitations.id, invitationId))
		return { emailSent: false }
	}
}
