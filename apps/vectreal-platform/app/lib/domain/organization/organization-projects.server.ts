import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm'

import { getDbClient } from '../../../db/client'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { projectMembers } from '../../../db/schema/project/project-members'
import { projects } from '../../../db/schema/project/projects'
import { visibleProjects } from '../access/visible-projects.server'
import { rolesFor } from '../dashboard/dashboard-operations'

const db = getDbClient()

/** Somebody's project, for a list about people. */
export interface NamedProject {
	id: string
	name: string
}

/** Sorts projects by whose they are: a person's, or an invitation's. */
export function groupProjects(
	rows: Array<NamedProject & { of: string }>
): Map<string, NamedProject[]> {
	const found = new Map<string, NamedProject[]>()
	for (const { of, ...project } of rows) {
		const theirs = found.get(of)
		if (theirs) theirs.push(project)
		else found.set(of, [project])
	}
	return found
}

/**
 * The projects each external person was added to, as far as the reader can open
 * them. Somebody who may not read the people finds only their own.
 */
export async function getProjectsOfExternalPeople(
	organizationId: string,
	readerId: string
): Promise<Map<string, NamedProject[]>> {
	const visible = visibleProjects(db, readerId)
	return groupProjects(
		await db
			.select({
				of: projectMembers.userId,
				id: projects.id,
				name: projects.name
			})
			.from(projects)
			.innerJoin(visible, eq(visible.projectId, projects.id))
			.innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
			.innerJoin(
				organizationMemberships,
				and(
					eq(organizationMemberships.organizationId, projects.organizationId),
					eq(organizationMemberships.userId, projectMembers.userId)
				)
			)
			.where(
				and(
					eq(projects.organizationId, organizationId),
					eq(organizationMemberships.role, 'external'),
					or(
						inArray(visible.role, [...rolesFor('organization-member:read')]),
						eq(projectMembers.userId, readerId)
					)
				)
			)
			.orderBy(asc(projects.name), asc(projects.id))
	)
}

/**
 * The private projects each owner and admin opens only by that role, and would
 * not as a member. For whoever changes roles, and nobody else.
 */
export async function getProjectsOpenedByRole(
	organizationId: string,
	readerId: string
): Promise<Map<string, NamedProject[]>> {
	const visible = visibleProjects(db, readerId)
	return groupProjects(
		await db
			.select({
				of: organizationMemberships.userId,
				id: projects.id,
				name: projects.name
			})
			.from(projects)
			.innerJoin(visible, eq(visible.projectId, projects.id))
			.innerJoin(
				organizationMemberships,
				eq(organizationMemberships.organizationId, projects.organizationId)
			)
			.leftJoin(
				projectMembers,
				and(
					eq(projectMembers.projectId, projects.id),
					eq(projectMembers.userId, organizationMemberships.userId)
				)
			)
			.where(
				and(
					eq(projects.organizationId, organizationId),
					eq(projects.access, 'private'),
					inArray(visible.role, [...rolesFor('organization-member:update')]),
					inArray(organizationMemberships.role, [
						...rolesFor('project:open-any')
					]),
					isNull(projectMembers.userId)
				)
			)
			.orderBy(asc(projects.name), asc(projects.id))
	)
}
