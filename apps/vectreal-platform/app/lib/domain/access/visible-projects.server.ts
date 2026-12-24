import { and, eq } from 'drizzle-orm'

import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { projects } from '../../../db/schema/project/projects'

import type { DbExecutor } from '../../../db/client'

/**
 * The projects a person can open, one row each, with their role there.
 *
 * The only place that decides it. RLS is inert for app traffic, so a lookup
 * of projects, scenes or folders for a person joins this on the project, and
 * finds nothing in the ones that person cannot open.
 */
export function visibleProjects(executor: DbExecutor, userId: string) {
	return executor
		.select({
			projectId: projects.id,
			organizationId: projects.organizationId,
			role: organizationMemberships.role
		})
		.from(projects)
		.innerJoin(
			organizationMemberships,
			and(
				eq(organizationMemberships.organizationId, projects.organizationId),
				eq(organizationMemberships.userId, userId)
			)
		)
		.as('visible_projects')
}
