import { and, asc, eq, inArray } from 'drizzle-orm'

import {
	getDbClient,
	type DbExecutor,
	type DbTransaction
} from '../../../db/client'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'
import { users } from '../../../db/schema/core/users'
import { projectMembers } from '../../../db/schema/project/project-members'
import { projects } from '../../../db/schema/project/projects'
import { isServerSwitchOn } from '../../server-switches.server'
import { visibleProjects } from '../access/visible-projects.server'
import {
	canPerformDashboardOperation,
	rolesFor,
	type DashboardActorContext,
	type MembershipRole
} from '../dashboard/dashboard-operations'
import { assertDashboardPermission } from '../dashboard/dashboard-permissions.server'
import { mayAddPeople } from '../invitation/invitation-access.server'
import {
	externalInvitationsTo,
	inviteToProject,
	listProjectInvitations,
	takeProjectOutOfInvitations
} from '../invitation/project-invitations.server'
import { lockOrganizations } from '../organization/end-organization.server'
import { lockProject } from './project-lock.server'
import { addPeople } from './project-members.server'
import {
	hasProjectPeoplePage,
	type ProjectVisibility
} from './project-visibility'

const db = getDbClient()

/** Its message is written for the person who asked. */
export class ProjectPeopleError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'ProjectPeopleError'
	}
}

/** Refuses to share less widely or with more people while the switch is off. */
export function assertProjectSharing(): void {
	if (!isServerSwitchOn('PROJECT_SHARING_ENABLED')) {
		throw new ProjectPeopleError('This is not available yet.')
	}
}

/** The project with the person's role, asserted to choose its people. */
async function findManagedProject(
	executor: DbExecutor,
	projectId: string,
	userId: string
) {
	const visible = visibleProjects(executor, userId)
	const [found] = await executor
		.select({
			project: {
				id: projects.id,
				name: projects.name,
				access: projects.access,
				createdBy: projects.createdBy
			},
			organization: { id: organizations.id, name: organizations.name },
			role: visible.role,
			isResourceOwner: visible.isCreator
		})
		.from(projects)
		.innerJoin(visible, eq(visible.projectId, projects.id))
		.innerJoin(organizations, eq(organizations.id, projects.organizationId))
		.where(eq(projects.id, projectId))
	if (!found) return null

	assertDashboardPermission('project-member:manage', found)
	return found
}

/** The external people added to a project, for `exists` or a first row. */
export const externalPeopleOn = (
	executor: DbExecutor,
	projectId: string | typeof projects.id
) =>
	executor
		.select({ userId: projectMembers.userId })
		.from(projectMembers)
		.innerJoin(
			organizationMemberships,
			and(
				eq(
					organizationMemberships.organizationId,
					projectMembers.organizationId
				),
				eq(organizationMemberships.userId, projectMembers.userId),
				eq(organizationMemberships.role, 'external')
			)
		)
		.where(eq(projectMembers.projectId, projectId))

/** Whether to offer this person the page about who can open a project. */
export async function offersProjectPeople(
	project: { id: string; access: ProjectVisibility },
	membership: DashboardActorContext | null
): Promise<boolean> {
	if (
		!membership ||
		!canPerformDashboardOperation('project-member:manage', membership)
	) {
		return false
	}
	const external = await externalPeopleOn(db, project.id).limit(1)
	const invited = canPerformDashboardOperation(
		'organization-member:invite',
		membership
	)
		? await externalInvitationsTo(db, project.id).limit(1)
		: []
	return hasProjectPeoplePage(
		{
			access: project.access,
			hasExternalPeople: external.length + invited.length > 0
		},
		isServerSwitchOn('PROJECT_SHARING_ENABLED')
	)
}

/** Everybody a project depends on for who can open it, for whoever decides that. */
export async function getProjectPeople(projectId: string, userId: string) {
	const found = await findManagedProject(db, projectId, userId)
	if (!found) return null

	const { project, organization, role } = found
	const rows = await db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
			role: organizationMemberships.role,
			addedAt: projectMembers.addedAt
		})
		.from(organizationMemberships)
		.innerJoin(users, eq(users.id, organizationMemberships.userId))
		.leftJoin(
			projectMembers,
			and(
				eq(projectMembers.projectId, projectId),
				eq(projectMembers.userId, organizationMemberships.userId)
			)
		)
		.where(eq(organizationMemberships.organizationId, organization.id))
		.orderBy(asc(organizationMemberships.role), asc(users.name))

	const canAddExternal = canPerformDashboardOperation(
		'organization-member:invite',
		{ role }
	)
	const everybody = rows.map(({ addedAt, ...person }) => ({
		...person,
		isAdded: addedAt !== null,
		isCreator: person.id === project.createdBy && person.role === 'member'
	}))
	const canShare = isServerSwitchOn('PROJECT_SHARING_ENABLED')
	return {
		project: { id: project.id, name: project.name, access: project.access },
		organization,
		viewer: { id: userId, role },
		canShare,
		canInvite:
			canShare &&
			canAddExternal &&
			(await mayAddPeople(organization.id, 'external')),
		invitations: canAddExternal ? await listProjectInvitations(projectId) : [],
		alwaysOpen: everybody
			.filter((person) => opensAnyProject(person.role))
			.map(({ id, name, email, role }) => ({ id, name, email, role })),
		people: everybody.filter(
			(person) =>
				!opensAnyProject(person.role) &&
				(person.role !== 'external' || person.isAdded || canAddExternal)
		)
	}
}

export type ProjectPeople = NonNullable<
	Awaited<ReturnType<typeof getProjectPeople>>
>

const opensAnyProject = (role: MembershipRole) =>
	rolesFor('project:open-any').includes(role)

/** What differs from what the person was shown, so nobody's change is undone. */
export interface ProjectPeopleChange {
	access?: ProjectVisibility
	add: string[]
	remove: string[]
	/** Addresses to invite, and invitations that lose this project. */
	invite?: string[]
	withdraw?: string[]
}

/**
 * Changes who can open a project.
 *
 * The organization is locked first, as wherever somebody joins, leaves or
 * changes role, and everything read again behind the locks: somebody removed or
 * demoted a moment ago changes nothing.
 *
 * Returns the invitations to give to `sendInvitations`.
 */
export async function changeProjectPeople(
	projectId: string,
	userId: string,
	change: ProjectPeopleChange
): Promise<string[]> {
	return db.transaction(async (tx) => {
		const seen = await findManagedProject(tx, projectId, userId)
		if (!seen) throw new Error('Project not found or access denied')
		await lockOrganizations(tx, [seen.organization.id])
		await lockProject(tx, projectId)
		const found = await findManagedProject(tx, projectId, userId)
		if (!found) throw new Error('Project not found or access denied')

		const { project, organization, role } = found
		const becomesPrivate =
			change.access === 'private' && project.access !== 'private'
		const remove = change.remove.filter((id) => !change.add.includes(id))
		if (becomesPrivate || change.add.length > 0) assertProjectSharing()
		if (remove.includes(userId) && !opensAnyProject(role)) {
			throw new ProjectPeopleError(
				'You cannot take yourself off. An owner or admin can.'
			)
		}

		const added = await membersOf(tx, organization.id, change.add)
		if (added.size < new Set(change.add).size) {
			throw new ProjectPeopleError(
				'Somebody you chose is no longer in the organization.'
			)
		}
		if ([...added.values()].includes('external')) {
			assertDashboardPermission('organization-member:invite', { role })
		}

		if (remove.length > 0) {
			await tx
				.delete(projectMembers)
				.where(
					and(
						eq(projectMembers.projectId, projectId),
						inArray(projectMembers.userId, remove)
					)
				)
		}

		const losesCreator =
			project.createdBy !== null && remove.includes(project.createdBy)
		const joining = new Set(added.keys())
		if (becomesPrivate) {
			// Nobody makes a project private and is locked out, its creator included.
			joining.add(userId)
			const { createdBy } = project
			if (createdBy && !losesCreator) {
				const creator = await membersOf(tx, organization.id, [createdBy])
				const role = creator.get(createdBy)
				if (role && role !== 'external') joining.add(createdBy)
			}
		}
		await addPeople(tx, { projectId, organizationId: organization.id }, joining)

		if (change.access !== undefined || losesCreator) {
			await tx
				.update(projects)
				.set({
					...(change.access !== undefined && { access: change.access }),
					// Their right as creator ends with it, for good.
					...(losesCreator && { createdBy: null })
				})
				.where(eq(projects.id, projectId))
		}

		const target = {
			organizationId: organization.id,
			projectId,
			actorUserId: userId
		}
		const { invite = [], withdraw = [] } = change
		if (withdraw.length > 0) {
			await takeProjectOutOfInvitations(tx, {
				...target,
				invitationIds: withdraw
			})
		}
		return invite.length > 0
			? inviteToProject(tx, { ...target, emails: invite })
			: []
	})
}

/** Which of these people belong to the organization, with their role. */
async function membersOf(
	tx: DbTransaction,
	organizationId: string,
	userIds: string[]
): Promise<Map<string, MembershipRole>> {
	if (userIds.length === 0) return new Map()
	const rows = await tx
		.select({
			userId: organizationMemberships.userId,
			role: organizationMemberships.role
		})
		.from(organizationMemberships)
		.where(
			and(
				eq(organizationMemberships.organizationId, organizationId),
				inArray(organizationMemberships.userId, userIds)
			)
		)
	return new Map(rows.map(({ userId, role }) => [userId, role]))
}
