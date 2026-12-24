import { and, asc, count, eq, sql } from 'drizzle-orm'

import { getDbClient, type DbExecutor } from '../../../db/client'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'
import { assets } from '../../../db/schema/project/assets'
import { folders } from '../../../db/schema/project/folders'
import { projects } from '../../../db/schema/project/projects'
import { deleteStorageObjects } from '../asset/asset-storage.server'
import { assertWithinQuota } from '../billing/quota-enforcement.server'
import {
	canPerformDashboardOperation,
	type DashboardOperation
} from '../dashboard/dashboard-operations'
import { assertDashboardPermission } from '../dashboard/dashboard-permissions.server'

const db = getDbClient()

async function verifyOrganizationAccess(
	dbClient: DbExecutor,
	organizationId: string,
	userId: string
) {
	const membership = await dbClient
		.select()
		.from(organizationMemberships)
		.where(
			and(
				eq(organizationMemberships.userId, userId),
				eq(organizationMemberships.organizationId, organizationId)
			)
		)
		.limit(1)

	if (membership.length === 0) {
		throw new Error('User does not have access to this organization')
	}

	return membership[0]
}

async function getProjectWithMembership(
	dbClient: DbExecutor,
	projectId: string,
	userId: string
) {
	const result = await dbClient
		.select({
			project: projects,
			membership: organizationMemberships
		})
		.from(projects)
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.organizationId, projects.organizationId)
		)
		.where(
			and(
				eq(projects.id, projectId),
				eq(organizationMemberships.userId, userId)
			)
		)
		.limit(1)

	return result[0]
}

/**
 * The organization's name, for someone in more than one, and null for anybody
 * else: with a single organization it tells no two projects apart.
 */
const organizationNameAmongSeveral = (userId: string) =>
	sql<string | null>`case when (
		select count(*) from ${organizationMemberships} as own
		where own.user_id = ${userId}
	) > 1 then ${organizations.name} end`

export async function getUserProjects(userId: string): Promise<
	Array<{
		project: typeof projects.$inferSelect
		organizationId: string
		organizationName: string | null
	}>
> {
	return await db
		.select({
			project: projects,
			organizationId: projects.organizationId,
			organizationName: organizationNameAmongSeveral(userId)
		})
		.from(projects)
		.innerJoin(organizations, eq(organizations.id, projects.organizationId))
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.organizationId, projects.organizationId)
		)
		.where(eq(organizationMemberships.userId, userId))
}

export async function getSidebarProjects(
	userId: string,
	limit = 3
): Promise<
	Array<{ id: string; name: string; organizationName: string | null }>
> {
	return await db
		.select({
			id: projects.id,
			name: projects.name,
			organizationName: organizationNameAmongSeveral(userId)
		})
		.from(projects)
		.innerJoin(organizations, eq(organizations.id, projects.organizationId))
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.organizationId, projects.organizationId)
		)
		.where(eq(organizationMemberships.userId, userId))
		.orderBy(asc(projects.name))
		.limit(limit)
}

export async function getProject(
	projectId: string,
	userId: string
): Promise<typeof projects.$inferSelect | null> {
	const result = await getProjectWithMembership(db, projectId, userId)
	return result &&
		canPerformDashboardOperation('project:read', result.membership)
		? result.project
		: null
}

/**
 * Every project in one organization, by name.
 *
 * No membership join: the caller has already established that the actor
 * belongs to this organization (an agent grant is resolved against a current
 * membership), and every member role may read its projects.
 */
export async function listOrganizationProjects(
	organizationId: string
): Promise<Array<{ id: string; name: string }>> {
	return await db
		.select({ id: projects.id, name: projects.name })
		.from(projects)
		.where(eq(projects.organizationId, organizationId))
		.orderBy(asc(projects.name))
}

export async function createProject(
	organizationId: string,
	name: string,
	userId: string,
	executor: DbExecutor = db
): Promise<typeof projects.$inferSelect> {
	const { role } = await verifyOrganizationAccess(
		executor,
		organizationId,
		userId
	)
	assertDashboardPermission('project:create', { role })

	await assertWithinQuota({
		organizationId,
		limitKey: 'projects_total',
		measure: async () => {
			const [row] = await executor
				.select({ total: count() })
				.from(projects)
				.where(eq(projects.organizationId, organizationId))
			return row?.total ?? 0
		},
		message: ({ limit }) =>
			limit === 1
				? 'Free plan limit reached: you can have one project. Delete an existing project or upgrade to create another.'
				: `Project limit reached for your plan (${limit}). Delete a project or upgrade to create more.`,
		executor
	})

	const [newProject] = await executor
		.insert(projects)
		.values({ organizationId, name })
		.returning()

	return newProject
}

/** Which operation lets an actor change each editable project field. */
const PROJECT_FIELD_OPERATIONS: Record<
	'name' | 'allowedEmbedDomains' | 'embedRestricted',
	DashboardOperation
> = {
	name: 'project:update',
	allowedEmbedDomains: 'project-embed-domains:update',
	embedRestricted: 'project-embed-domains:update'
}

export async function updateProject(
	projectId: string,
	updates: Partial<
		Pick<
			typeof projects.$inferSelect,
			'name' | 'allowedEmbedDomains' | 'embedRestricted'
		>
	>,
	userId: string,
	executor: DbExecutor = db
): Promise<typeof projects.$inferSelect> {
	const result = await getProjectWithMembership(executor, projectId, userId)
	const { project, membership } = result || {}

	if (!project || !membership) {
		throw new Error('Project not found or access denied')
	}

	// Every field answers to its own operation, and a field without one is
	// refused, so a field added to `updates` cannot skip the check.
	const fields = Object.keys(updates) as (keyof typeof updates)[]
	if (fields.length === 0) {
		throw new Error('Nothing to update')
	}
	for (const field of fields) {
		const operation = PROJECT_FIELD_OPERATIONS[field]
		if (!operation) {
			throw new Error(`Project field ${String(field)} cannot be updated`)
		}
		assertDashboardPermission(operation, { role: membership.role })
	}

	const [updatedProject] = await executor
		.update(projects)
		.set(updates)
		.where(eq(projects.id, projectId))
		.returning()

	return updatedProject
}

export async function deleteProject(
	projectId: string,
	userId: string
): Promise<void> {
	const result = await getProjectWithMembership(db, projectId, userId)
	const { project, membership } = result || {}

	if (!project || !membership) {
		throw new Error('Project not found or access denied')
	}

	assertDashboardPermission('project:delete', { role: membership.role })

	// Read before the delete, because there is nothing to read after it.
	// `projects -> folders -> assets` cascades, so the asset rows - and the
	// `file_path` on each of them - are gone the moment the project row is, and
	// the objects they name become unreachable: no query can find them again and
	// no later cleanup can name them.
	const assetPaths = await db
		.select({ filePath: assets.filePath })
		.from(assets)
		.innerJoin(folders, eq(folders.id, assets.folderId))
		.where(eq(folders.projectId, projectId))

	await db.delete(projects).where(eq(projects.id, projectId))

	// After the delete and outside any transaction: a storage failure must not
	// resurrect a project the user has already been told is gone. A stranded
	// object is recoverable, a half-deleted project is not.
	await deleteStorageObjects(assetPaths.map((row) => row.filePath))
}
