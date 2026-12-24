import { and, asc, count, eq, exists, inArray, or, sql } from 'drizzle-orm'

import { getDbClient, type DbExecutor } from '../../../db/client'
import { organizations } from '../../../db/schema/core/organizations'
import { assets } from '../../../db/schema/project/assets'
import { folders } from '../../../db/schema/project/folders'
import { projects } from '../../../db/schema/project/projects'
import {
	organizationNameAmongSeveral,
	visibleProjects
} from '../access/visible-projects.server'
import { deleteStorageObjects } from '../asset/asset-storage.server'
import { assertWithinQuota } from '../billing/quota-enforcement.server'
import {
	canPerformDashboardOperation,
	rolesFor,
	type DashboardOperation
} from '../dashboard/dashboard-operations'
import {
	assertDashboardPermission,
	resolveOrganizationRole
} from '../dashboard/dashboard-permissions.server'
import { externalInvitationsTo } from '../invitation/project-invitations.server'
import { addPeople } from './project-members.server'
import { assertProjectSharing, externalPeopleOn } from './project-people.server'

import type { ProjectVisibility } from './project-visibility'

const db = getDbClient()

async function findVisibleProject(
	dbClient: DbExecutor,
	projectId: string,
	userId: string
) {
	const visible = visibleProjects(dbClient, userId)
	const [found] = await dbClient
		.select({
			project: projects,
			role: visible.role,
			isResourceOwner: visible.isCreator
		})
		.from(projects)
		.innerJoin(visible, eq(visible.projectId, projects.id))
		.where(eq(projects.id, projectId))
		.limit(1)

	return found
}

export async function getUserProjects(userId: string): Promise<
	Array<{
		project: typeof projects.$inferSelect
		organizationId: string
		organizationName: string | null
		isCreator: boolean
		/** Or somebody invited, for whoever may invite. Nobody else learns of it. */
		hasExternalPeople: boolean
	}>
> {
	const visible = visibleProjects(db, userId)
	return await db
		.select({
			project: projects,
			isCreator: visible.isCreator,
			hasExternalPeople: sql<boolean>`${or(
				exists(externalPeopleOn(db, projects.id)),
				and(
					inArray(visible.role, [...rolesFor('organization-member:invite')]),
					exists(externalInvitationsTo(db, projects.id))
				)
			)}`,
			organizationId: projects.organizationId,
			organizationName: organizationNameAmongSeveral(userId)
		})
		.from(projects)
		.innerJoin(visible, eq(visible.projectId, projects.id))
		.innerJoin(organizations, eq(organizations.id, projects.organizationId))
}

export async function getSidebarProjects(
	userId: string,
	limit = 3
): Promise<
	Array<{ id: string; name: string; organizationName: string | null }>
> {
	const visible = visibleProjects(db, userId)
	return await db
		.select({
			id: projects.id,
			name: projects.name,
			organizationName: organizationNameAmongSeveral(userId)
		})
		.from(projects)
		.innerJoin(visible, eq(visible.projectId, projects.id))
		.innerJoin(organizations, eq(organizations.id, projects.organizationId))
		.orderBy(asc(projects.name))
		.limit(limit)
}

export async function getProject(
	projectId: string,
	userId: string
): Promise<typeof projects.$inferSelect | null> {
	const found = await findVisibleProject(db, projectId, userId)
	return found && canPerformDashboardOperation('project:read', found)
		? found.project
		: null
}

/** The projects this person can open in one organization, by name. */
export async function listOrganizationProjects(
	organizationId: string,
	userId: string
): Promise<Array<{ id: string; name: string }>> {
	const visible = visibleProjects(db, userId)
	return await db
		.select({ id: projects.id, name: projects.name })
		.from(projects)
		.innerJoin(visible, eq(visible.projectId, projects.id))
		.where(eq(projects.organizationId, organizationId))
		.orderBy(asc(projects.name))
}

/**
 * How many projects each organization has, which is what its plan limits. Not
 * how many a person can open: that would show room where there is none.
 */
export async function countOrganizationProjects(
	organizationIds: string[],
	executor: DbExecutor = db
): Promise<Map<string, number>> {
	const rows = await executor
		.select({ organizationId: projects.organizationId, total: count() })
		.from(projects)
		.where(inArray(projects.organizationId, organizationIds))
		.groupBy(projects.organizationId)

	return new Map(
		rows.map(({ organizationId, total }) => [organizationId, total])
	)
}

export async function createProject(
	organizationId: string,
	name: string,
	userId: string,
	executor: DbExecutor = db,
	access: ProjectVisibility = 'organization'
): Promise<typeof projects.$inferSelect> {
	if (access === 'private') assertProjectSharing()
	const role = await resolveOrganizationRole(organizationId, userId, executor)
	if (!role) {
		throw new Error('User does not have access to this organization')
	}
	assertDashboardPermission('project:create', { role })

	await assertWithinQuota({
		organizationId,
		limitKey: 'projects_total',
		measure: async () => {
			const totals = await countOrganizationProjects([organizationId], executor)
			return totals.get(organizationId) ?? 0
		},
		message: ({ limit }) =>
			limit === 1
				? 'Free plan limit reached: you can have one project. Delete an existing project or upgrade to create another.'
				: `Project limit reached for your plan (${limit}). Delete a project or upgrade to create more.`,
		executor
	})

	return executor.transaction(async (tx) => {
		const [newProject] = await tx
			.insert(projects)
			.values({ organizationId, name, access, createdBy: userId })
			.returning()
		if (access === 'private') {
			await addPeople(tx, { projectId: newProject.id, organizationId }, [
				userId
			])
		}
		return newProject
	})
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
	const found = await findVisibleProject(executor, projectId, userId)
	if (!found) {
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
		assertDashboardPermission(operation, found)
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
	const found = await findVisibleProject(db, projectId, userId)
	if (!found) {
		throw new Error('Project not found or access denied')
	}

	assertDashboardPermission('project:delete', found)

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
