import { and, asc, eq, exists, gt, inArray, notExists } from 'drizzle-orm'

import {
	getDbClient,
	type DbExecutor,
	type DbTransaction
} from '../../../db/client'
import {
	organizationInvitationProjects,
	organizationInvitations
} from '../../../db/schema/core/organization-invitations'
import { projects } from '../../../db/schema/project/projects'
import { OrganizationChangeError } from '../organization/organization-repository.server'
import { addPeople } from '../project/project-members.server'
import { isUnanswered } from './invitation-rows.server'
import {
	assertAddsPeople,
	assertNamed,
	findMember,
	lockForInviting,
	renew
} from './send-invitation.server'

interface ProjectChange {
	organizationId: string
	projectId: string
	actorUserId: string
}

/**
 * Lets addresses into one project: all of them, or none. Somebody in the
 * organization already is added at once and keeps their role. Anybody else is
 * invited as external.
 *
 * It holds the organization, so lock the project only afterward. Give what it
 * returns to `sendInvitations` once the transaction is through.
 */
export async function inviteToProject(
	tx: DbTransaction,
	{ emails, ...change }: ProjectChange & { emails: readonly string[] }
): Promise<string[]> {
	const { organizationId, projectId, actorUserId } = change
	const organization = await lockForInviting(tx, organizationId, actorUserId)
	await assertAddsPeople(organizationId, 'external', tx)
	await assertProjectOf(tx, change)

	const toSend: string[] = []
	const addresses = emails.map((email) => email.trim().toLowerCase())
	for (const address of new Set(addresses)) {
		const member = await findMember(tx, organizationId, address)
		if (member) {
			await addPeople(tx, { projectId, organizationId }, [member.id])
			continue
		}

		assertNamed(organization)
		toSend.push(
			await renew(tx, {
				organizationId,
				actorUserId,
				address,
				role: 'external',
				projectId
			})
		)
	}
	return toSend
}

/**
 * Takes a project out of invitations. One for the organization stays, and an
 * external one with no project left is withdrawn. Works with the switch off.
 */
export async function takeProjectOutOfInvitations(
	tx: DbTransaction,
	{
		invitationIds,
		...change
	}: ProjectChange & { invitationIds: readonly string[] }
): Promise<void> {
	const { organizationId, projectId, actorUserId } = change
	await lockForInviting(tx, organizationId, actorUserId)
	const chosen = and(
		eq(organizationInvitations.organizationId, organizationId),
		inArray(organizationInvitations.id, [...invitationIds]),
		isUnanswered()
	)

	const taken = await tx
		.delete(organizationInvitationProjects)
		.where(
			and(
				eq(organizationInvitationProjects.projectId, projectId),
				inArray(
					organizationInvitationProjects.invitationId,
					tx
						.select({ id: organizationInvitations.id })
						.from(organizationInvitations)
						.where(chosen)
				)
			)
		)
		.returning({ id: organizationInvitationProjects.invitationId })
	if (taken.length < new Set(invitationIds).size) {
		// Or it would look withdrawn while the person is in.
		throw new OrganizationChangeError(
			'An invitation you withdrew was answered or withdrawn meanwhile. Check the list and save again.',
			409
		)
	}

	await tx
		.update(organizationInvitations)
		.set({ withdrawnAt: new Date() })
		.where(
			and(
				inArray(
					organizationInvitations.id,
					taken.map(({ id }) => id)
				),
				eq(organizationInvitations.role, 'external'),
				notExists(
					tx
						.select({ id: organizationInvitationProjects.invitationId })
						.from(organizationInvitationProjects)
						.where(
							eq(
								organizationInvitationProjects.invitationId,
								organizationInvitations.id
							)
						)
				)
			)
		)
}

/** The open invitations into a project as external, for `exists` or a first row. */
export const externalInvitationsTo = (
	executor: DbExecutor,
	projectId: string | typeof projects.id
) =>
	executor
		.select({ id: organizationInvitations.id })
		.from(organizationInvitationProjects)
		.innerJoin(
			organizationInvitations,
			eq(
				organizationInvitations.id,
				organizationInvitationProjects.invitationId
			)
		)
		.where(
			and(
				eq(organizationInvitationProjects.projectId, projectId),
				eq(organizationInvitations.role, 'external'),
				isUnanswered(),
				gt(organizationInvitations.expiresAt, new Date())
			)
		)

/** Who was invited into a project and can still accept, for whoever may invite. */
export async function listProjectInvitations(
	projectId: string,
	executor: DbExecutor = getDbClient()
) {
	const { id, email, role, emailFailed, expiresAt } = organizationInvitations
	const rows = await executor
		.select({ id, email, role, emailFailed, expiresAt })
		.from(organizationInvitations)
		.where(
			and(
				isUnanswered(),
				gt(expiresAt, new Date()),
				exists(
					executor
						.select({ id: organizationInvitationProjects.projectId })
						.from(organizationInvitationProjects)
						.where(
							and(
								eq(organizationInvitationProjects.invitationId, id),
								eq(organizationInvitationProjects.projectId, projectId)
							)
						)
				)
			)
		)
		.orderBy(asc(email))
	return rows.map((row) => ({ ...row, state: 'open' as const }))
}

async function assertProjectOf(
	tx: DbTransaction,
	{ organizationId, projectId }: ProjectChange
): Promise<void> {
	const found = await tx.$count(
		projects,
		and(eq(projects.id, projectId), eq(projects.organizationId, organizationId))
	)
	if (!found) throw new OrganizationChangeError('Project not found', 404)
}
