/**
 * Resolves the acting user's role for a given dashboard resource, and enforces
 * the permission table against it.
 *
 * Deliberately a leaf in the import graph: it reaches for `db/client` and the
 * schema directly rather than calling `getScene`/`getProject`/`getSceneFolder`,
 * so repositories can depend on it without a cycle.
 *
 * Each resolver answers "which organization owns this, and what is my role
 * there" in one round trip. `null` means either the resource does not exist or
 * the user cannot open it - deliberately indistinguishable, so a probe cannot
 * be used to enumerate resource ids.
 */

import { and, eq } from 'drizzle-orm'

import { getDbClient, type DbExecutor } from '../../../db/client'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { sceneFolders } from '../../../db/schema/project/scene-folders'
import { scenes } from '../../../db/schema/project/scenes'
import { visibleProjects } from '../access/visible-projects.server'
import {
	canPerformDashboardOperation,
	DashboardPermissionError,
	type DashboardActorContext,
	type DashboardOperation,
	type MembershipRole
} from './dashboard-operations'

const db = getDbClient()

export interface ResolvedMembership {
	organizationId: string
	projectId: string
	role: MembershipRole
	/** True when the acting user created the project or folder. */
	isResourceOwner: boolean
}

/** The person's role in an organization, for what no project owns yet. */
export async function resolveOrganizationRole(
	organizationId: string,
	userId: string,
	executor: DbExecutor = db
): Promise<MembershipRole | null> {
	const [membership] = await executor
		.select({ role: organizationMemberships.role })
		.from(organizationMemberships)
		.where(
			and(
				eq(organizationMemberships.organizationId, organizationId),
				eq(organizationMemberships.userId, userId)
			)
		)
		.limit(1)

	return membership?.role ?? null
}

export async function resolveProjectMembership(
	projectId: string,
	userId: string
): Promise<ResolvedMembership | null> {
	const visible = visibleProjects(db, userId)
	const [row] = await db
		.select()
		.from(visible)
		.where(eq(visible.projectId, projectId))
		.limit(1)

	if (!row) {
		return null
	}

	return {
		organizationId: row.organizationId,
		projectId,
		role: row.role,
		isResourceOwner: row.isCreator
	}
}

export async function resolveSceneMembership(
	sceneId: string,
	userId: string
): Promise<ResolvedMembership | null> {
	const visible = visibleProjects(db, userId)
	const [row] = await db
		.select({
			organizationId: visible.organizationId,
			projectId: visible.projectId,
			role: visible.role
		})
		.from(scenes)
		.innerJoin(visible, eq(visible.projectId, scenes.projectId))
		.where(eq(scenes.id, sceneId))
		.limit(1)

	if (!row) {
		return null
	}

	return {
		organizationId: row.organizationId,
		projectId: row.projectId,
		role: row.role,
		isResourceOwner: false
	}
}

export async function resolveSceneFolderMembership(
	folderId: string,
	userId: string
): Promise<ResolvedMembership | null> {
	const visible = visibleProjects(db, userId)
	const [row] = await db
		.select({
			organizationId: visible.organizationId,
			projectId: visible.projectId,
			role: visible.role,
			ownerId: sceneFolders.ownerId
		})
		.from(sceneFolders)
		.innerJoin(visible, eq(visible.projectId, sceneFolders.projectId))
		.where(eq(sceneFolders.id, folderId))
		.limit(1)

	if (!row) {
		return null
	}

	return {
		organizationId: row.organizationId,
		projectId: row.projectId,
		role: row.role,
		// Reproduces the `or isUserSelf(owner_id)` half of the folder RLS
		// policies: a member who created a folder keeps control of it.
		isResourceOwner: row.ownerId === userId
	}
}

/**
 * Throws unless the actor may perform the operation.
 *
 * @throws {DashboardPermissionError} when the role is insufficient.
 */
export function assertDashboardPermission(
	operation: DashboardOperation,
	actor: DashboardActorContext
): void {
	if (!canPerformDashboardOperation(operation, actor)) {
		throw new DashboardPermissionError(operation, actor.role)
	}
}
