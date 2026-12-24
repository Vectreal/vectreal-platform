/**
 * What a write takes instead of an id: the project or scene, and the person
 * whose role allows one named operation on it.
 *
 * RLS is inert for app traffic, so the role table is the only authorization
 * there is. These objects can only be made here, by asking it, and each names
 * the operation it was made for: a service that needs `scene:publish` accepts
 * neither an id nor a `scene:read`.
 *
 * Every lookup answers null when the resource is not there for this person,
 * and throws `DashboardPermissionError` for a member whose role is too low.
 */

import { randomUUID } from 'node:crypto'

import { UUID_REGEX } from '../../../constants/utility-constants'
import {
	canPerformDashboardOperation,
	DashboardPermissionError,
	type DashboardOperation,
	type MembershipRole
} from '../dashboard/dashboard-operations'
import {
	resolveProjectMembership,
	resolveSceneMembership,
	type ResolvedMembership
} from '../dashboard/dashboard-permissions.server'

interface AccessRequest<Op extends DashboardOperation> {
	userId: string
	operation: Op
	/** Answers null outside this organization: an agent's grant names one. */
	organizationId?: string
}

function allow(
	membership: ResolvedMembership | null,
	{ operation, organizationId }: AccessRequest<DashboardOperation>
): ResolvedMembership | null {
	if (!membership) return null
	if (organizationId && membership.organizationId !== organizationId) {
		return null
	}
	if (!canPerformDashboardOperation(operation, membership)) {
		throw new DashboardPermissionError(operation, membership.role)
	}
	return membership
}

export class ProjectAccess<Op extends DashboardOperation = DashboardOperation> {
	/** Makes the type nominal: an object with the same fields is not one. */
	protected readonly checked = true

	private constructor(
		readonly operation: Op,
		readonly projectId: string,
		readonly organizationId: string,
		readonly userId: string
	) {}

	static async resolve<Op extends DashboardOperation>(
		projectId: string,
		request: AccessRequest<Op>
	): Promise<ProjectAccess<Op> | null> {
		if (!UUID_REGEX.test(projectId)) return null
		const membership = allow(
			await resolveProjectMembership(projectId, request.userId),
			request
		)
		return (
			membership &&
			new ProjectAccess(
				request.operation,
				projectId,
				membership.organizationId,
				request.userId
			)
		)
	}
}

export class SceneAccess<Op extends DashboardOperation = DashboardOperation> {
	/** Makes the type nominal: an object with the same fields is not one. */
	protected readonly checked = true

	private constructor(
		readonly operation: Op,
		readonly sceneId: string,
		/** Where the scene is once the operation is done. */
		readonly projectId: string,
		/** Where its row was when it was checked; null when it had none. */
		readonly storedProjectId: string | null,
		/** The organization that owns `projectId`. */
		readonly organizationId: string,
		readonly userId: string,
		private readonly role: MembershipRole | null
	) {}

	/** Whether the scene has no row yet. */
	get isNew(): boolean {
		return this.storedProjectId === null
	}

	/** Whether the operation takes the scene to another project. */
	get isMove(): boolean {
		return !this.isNew && this.storedProjectId !== this.projectId
	}

	static async resolve<Op extends DashboardOperation>(
		sceneId: string,
		request: AccessRequest<Op>
	): Promise<SceneAccess<Op> | null> {
		if (!UUID_REGEX.test(sceneId)) return null
		const membership = allow(
			await resolveSceneMembership(sceneId, request.userId),
			request
		)
		return (
			membership &&
			new SceneAccess(
				request.operation,
				sceneId,
				membership.projectId,
				membership.projectId,
				membership.organizationId,
				request.userId,
				membership.role
			)
		)
	}

	/**
	 * A scene about to be created in `project`. The write still refuses when a
	 * row with this id turns out to exist (`lockScene`).
	 */
	static startIn(
		project: ProjectAccess<'scene:create'>,
		sceneId: string = randomUUID()
	): SceneAccess<'scene:create'> {
		return new SceneAccess(
			project.operation,
			sceneId,
			project.projectId,
			null,
			project.organizationId,
			project.userId,
			null
		)
	}

	/**
	 * The same scene, on its way to `project`. A move within the organization
	 * needs `scene:move`; one out of it needs `scene:delete` too.
	 */
	moveTo(project: ProjectAccess<'scene:create'>): SceneAccess<Op> {
		if (project.projectId === this.projectId) return this
		if (project.userId !== this.userId || !this.role) {
			throw new Error(
				'Only a stored scene moves, by the person it was read for'
			)
		}

		const needed: DashboardOperation[] =
			project.organizationId === this.organizationId
				? ['scene:move']
				: ['scene:move', 'scene:delete']
		for (const operation of needed) {
			if (!canPerformDashboardOperation(operation, { role: this.role })) {
				throw new SceneMoveRefusedError(operation, this.role)
			}
		}

		return new SceneAccess(
			this.operation,
			this.sceneId,
			project.projectId,
			this.storedProjectId,
			project.organizationId,
			this.userId,
			this.role
		)
	}
}

/**
 * A move the role does not allow. The denial of the operation alone would talk
 * about deleting a scene to somebody who only picked another project.
 */
class SceneMoveRefusedError extends DashboardPermissionError {
	constructor(operation: DashboardOperation, role: MembershipRole) {
		super(operation, role)
		if (operation === 'scene:delete') {
			this.message = `Only organization owners and admins can move a scene to another organization. Your role is ${role}.`
		}
	}
}

/** What a save writes with: a stored scene, or one it creates. */
export type SceneSaveAccess = SceneAccess<'scene:update' | 'scene:create'>

/** What files are stored for: a save's, or the GLB a publish points at. */
export type SceneUploadAccess = SceneAccess<
	'scene:update' | 'scene:create' | 'scene:publish'
>
