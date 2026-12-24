import { asc, eq } from 'drizzle-orm'

import {
	organizationInvitationProjects,
	organizationInvitations
} from '../../../db/schema/core/organization-invitations'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'
import { users } from '../../../db/schema/core/users'
import { projects } from '../../../db/schema/project/projects'
import {
	groupProjects,
	type NamedProject
} from '../organization/organization-projects.server'
import { personalName } from '../user/given-names'
import { senderMayStillInvite } from './invitation-rows.server'

import type { DbExecutor } from '../../../db/client'
import type { InvitationOffer } from './invitation-copy'

export interface FoundInvitation {
	invitation: typeof organizationInvitations.$inferSelect
	offer: InvitationOffer
	inviterEmail: string
}

/**
 * An invitation with everything its page and its email say, unless whoever
 * sent it may not invite anymore.
 */
export async function findInvitation(
	executor: DbExecutor,
	invitationId: string
): Promise<FoundInvitation | null> {
	const [row] = await executor
		.select({
			invitation: organizationInvitations,
			organization: organizations.name,
			inviterName: users.name,
			inviterEmail: users.email
		})
		.from(organizationInvitations)
		.innerJoin(
			organizations,
			eq(organizations.id, organizationInvitations.organizationId)
		)
		.innerJoin(users, eq(users.id, organizationInvitations.invitedBy))
		.innerJoin(organizationMemberships, senderMayStillInvite())
		.where(eq(organizationInvitations.id, invitationId))
		.limit(1)
	if (!row) return null

	const { invitation, organization, inviterEmail } = row
	const { role } = invitation
	const names = {
		inviter: personalName(row.inviterName) ?? inviterEmail,
		organization
	}
	if (role === 'member' || role === 'admin') {
		return { invitation, inviterEmail, offer: { ...names, role } }
	}

	const invitedTo = await executor
		.select({ name: projects.name })
		.from(organizationInvitationProjects)
		.innerJoin(
			projects,
			eq(projects.id, organizationInvitationProjects.projectId)
		)
		.where(eq(organizationInvitationProjects.invitationId, invitationId))
		.orderBy(asc(projects.name))
	// Every project they were invited to is gone, and so is the invitation.
	if (invitedTo.length === 0) return null

	return {
		invitation,
		inviterEmail,
		offer: {
			...names,
			role: 'external',
			projects: invitedTo.map(({ name }) => name)
		}
	}
}

/** The projects each invitation of an organization is for, by its id. */
export async function getProjectsOfInvitations(
	executor: DbExecutor,
	organizationId: string
): Promise<Map<string, NamedProject[]>> {
	const rows = await executor
		.select({
			of: organizationInvitationProjects.invitationId,
			id: projects.id,
			name: projects.name
		})
		.from(organizationInvitationProjects)
		.innerJoin(
			projects,
			eq(projects.id, organizationInvitationProjects.projectId)
		)
		.where(eq(organizationInvitationProjects.organizationId, organizationId))
		.orderBy(asc(projects.name), asc(projects.id))
	return groupProjects(rows)
}
