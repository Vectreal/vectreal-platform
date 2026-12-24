/**
 * The single source of truth for "which organization role may do what" in the
 * dashboard.
 *
 * This module is deliberately pure and client-safe. Route components need it to
 * decide whether to render a Delete affordance; repositories and the mutation
 * endpoint need it to enforce. Before this existed the same question was
 * answered in four places that had already drifted apart - TypeScript
 * predicates in a `.server.ts` file a component could not import, inline
 * `.includes(role)` throws scattered across four repositories, Postgres RLS
 * predicates, and booleans recomputed inside route components.
 *
 * Note that RLS is *not* a runtime backstop here: `db/client.ts` connects with
 * a plain connection string and no `set local role`, so `auth.uid()` is null
 * and every policy in `db/schema/` is inert for application traffic. What this
 * table says is what actually happens.
 */

/**
 * What a membership can say, highest first. The database reads it from here,
 * and so does everything that sorts people.
 *
 * `external` is somebody from outside, brought into single projects. Nobody
 * picks it: only joining through a project's invitation writes it.
 */
export const MEMBERSHIP_ROLES = [
	'owner',
	'admin',
	'member',
	'external'
] as const

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number]

/** The roles a person can be given, which is all a form or a function accepts. */
export const ASSIGNABLE_ROLES = [
	'owner',
	'admin',
	'member'
] as const satisfies readonly MembershipRole[]

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

export type DashboardEntityType = 'project' | 'folder' | 'scene'

export type DashboardOperation =
	| 'project:open-any'
	| 'project:open-shared'
	| 'project:read'
	| 'project:create'
	| 'project:update'
	| 'project-embed-domains:update'
	| 'project:delete'
	| 'project-member:manage'
	| 'scene-folder:create'
	| 'scene-folder:update'
	| 'scene-folder:move'
	| 'scene-folder:delete'
	| 'scene:read'
	| 'scene:create'
	| 'scene:publish'
	| 'scene:unpublish'
	| 'scene:update'
	| 'scene:move'
	| 'scene:delete'
	| 'organization:update'
	| 'organization:delete'
	| 'organization:hand-over'
	| 'organization-member:read'
	| 'organization-member:invite'
	| 'organization-member:update'
	| 'organization-member:remove'
	| 'api-key:create'
	| 'api-key:read'
	| 'api-key:update'
	| 'api-key:revoke'
	| 'api-key:rotate'
	| 'billing:manage'

/**
 * Operations a folder's creator may perform on it regardless of their role.
 *
 * This mirrors the `scene_folders_update_owner_or_admin` and
 * `scene_folders_delete_owner_or_admin` policies, which are
 * `canManageSceneFolder(id) or isUserSelf(owner_id)`. Without it, tightening
 * folder deletion to owner|admin would strand members: they can create a
 * folder and then be unable to remove it.
 *
 * Modelled as a set of operations rather than a fourth role, because "creator"
 * is a property of one resource, not of the membership.
 */
const RESOURCE_OWNER_OPERATION_LIST = [
	'scene-folder:update',
	'scene-folder:move',
	'scene-folder:delete'
] as const satisfies readonly DashboardOperation[]

const RESOURCE_OWNER_OPERATIONS: ReadonlySet<DashboardOperation> = new Set(
	RESOURCE_OWNER_OPERATION_LIST
)

/**
 * Operations a project's creator may perform on it, for as long as they are a
 * member. Unlike a folder's creator, whose right does not depend on the role:
 * somebody who left and came back as an external person manages no project.
 */
const PROJECT_CREATOR_OPERATION_LIST = [
	'project:update',
	'project-member:manage'
] as const satisfies readonly DashboardOperation[]

export const PROJECT_CREATOR_OPERATIONS: ReadonlySet<DashboardOperation> =
	new Set(PROJECT_CREATOR_OPERATION_LIST)

/**
 * Role -> operation table.
 *
 * Declared as a total `Record` so that adding a `DashboardOperation` without
 * giving it a rule is a compile error rather than a silent denial.
 */
export const DASHBOARD_OPERATION_ROLES: Record<
	DashboardOperation,
	readonly MembershipRole[]
> = {
	/**
	 * Which projects somebody opens without being added to them: every one of
	 * the organization, or the ones it shares with its members. Asked in one
	 * place, `visibleProjects`; everything else here is about a project the
	 * person can open already.
	 */
	'project:open-any': ['owner', 'admin'],
	'project:open-shared': ['owner', 'admin', 'member'],
	'project:read': ['owner', 'admin', 'member', 'external'],
	'project:create': ['owner', 'admin', 'member'],
	'project:update': ['owner', 'admin'],
	/**
	 * Which sites may show the project's embeds. Its own operation, apart from
	 * `project:update`, so an agent scoped to embeds can set it without being
	 * able to rename the project.
	 */
	'project-embed-domains:update': ['owner', 'admin'],
	/**
	 * Owner-only, which diverges from the `canManageProject` RLS predicate
	 * (owner|admin). The divergence is deliberate and inert - see the module
	 * comment on RLS - and deleting a project cascades every scene, folder and
	 * published embed beneath it, so the stricter of the two rules wins.
	 */
	'project:delete': ['owner'],
	/** Who opens a project, among the people of its organization. */
	'project-member:manage': ['owner', 'admin'],

	'scene-folder:create': ['owner', 'admin', 'member', 'external'],
	'scene-folder:update': ['owner', 'admin'],
	'scene-folder:move': ['owner', 'admin', 'member', 'external'],
	'scene-folder:delete': ['owner', 'admin'],

	'scene:read': ['owner', 'admin', 'member', 'external'],
	'scene:create': ['owner', 'admin', 'member', 'external'],
	/** Whoever works in a project may publish from it. */
	'scene:publish': ['owner', 'admin', 'member', 'external'],
	'scene:unpublish': ['owner', 'admin', 'member', 'external'],
	'scene:update': ['owner', 'admin', 'member', 'external'],
	/** Moving is reorganization, not destruction - members organize their own work. */
	'scene:move': ['owner', 'admin', 'member', 'external'],
	'scene:delete': ['owner', 'admin'],

	'organization:update': ['owner', 'admin'],
	'organization:delete': ['owner'],
	/** Making someone else the owner and stepping down, in one step. */
	'organization:hand-over': ['owner'],

	/**
	 * Its people with their addresses, and what else is the organization's own:
	 * how large it is and which plan it has.
	 */
	'organization-member:read': ['owner', 'admin', 'member'],
	'organization-member:invite': ['owner', 'admin'],
	'organization-member:update': ['owner', 'admin'],
	'organization-member:remove': ['owner', 'admin'],

	'api-key:create': ['owner', 'admin'],
	'api-key:read': ['owner', 'admin'],
	'api-key:update': ['owner', 'admin'],
	'api-key:revoke': ['owner', 'admin'],
	/**
	 * Same roles as revoke, and for the same reason: rotating replaces the
	 * secret, so every embed still carrying the old one stops working. It is
	 * revoke plus a replacement, not a lesser action.
	 */
	'api-key:rotate': ['owner', 'admin'],

	/** Checkout, the billing portal, and confirming a completed checkout. */
	'billing:manage': ['owner', 'admin']
}

/**
 * The roles that may perform `operation`, for a filter that cannot call
 * `canPerformDashboardOperation` row by row: a SQL `where`, say.
 *
 * Refuses the operations a creator may perform too, at compile time. For
 * those, a role list under-grants: a member who created a folder may still
 * change it.
 */
export function rolesFor(
	operation: Exclude<
		DashboardOperation,
		| (typeof RESOURCE_OWNER_OPERATION_LIST)[number]
		| (typeof PROJECT_CREATOR_OPERATION_LIST)[number]
	>
): readonly MembershipRole[] {
	return DASHBOARD_OPERATION_ROLES[operation]
}

export interface DashboardActorContext {
	role: MembershipRole
	/**
	 * True when the actor created the resource being acted on. Only consulted
	 * for the operations a folder's or a project's creator has beside the roles.
	 */
	isResourceOwner?: boolean
}

export function canPerformDashboardOperation(
	operation: DashboardOperation,
	actor: DashboardActorContext
): boolean {
	if (DASHBOARD_OPERATION_ROLES[operation].includes(actor.role)) {
		return true
	}

	return (
		Boolean(actor.isResourceOwner) &&
		(RESOURCE_OWNER_OPERATIONS.has(operation) ||
			(PROJECT_CREATOR_OPERATIONS.has(operation) && actor.role === 'member'))
	)
}

/** Thrown by `assertDashboardPermission`; carries the operation for logging. */
export class DashboardPermissionError extends Error {
	readonly operation: DashboardOperation
	readonly role: MembershipRole

	constructor(operation: DashboardOperation, role: MembershipRole) {
		super(describeDashboardOperationDenial(operation, role))
		this.name = 'DashboardPermissionError'
		this.operation = operation
		this.role = role
	}
}

const OPERATION_SUBJECTS: Record<DashboardOperation, string> = {
	'project:open-any': 'open every project',
	'project:open-shared': 'open the projects an organization shares',
	'project:read': 'view this project',
	'project:create': 'create projects',
	'project:update': 'edit this project',
	'project-embed-domains:update': "change this project's allowed domains",
	'project:delete': 'delete this project',
	'project-member:manage': 'choose who can open this project',
	'scene-folder:create': 'create folders',
	'scene-folder:update': 'rename this folder',
	'scene-folder:move': 'move this folder',
	'scene-folder:delete': 'delete this folder',
	'scene:read': 'view this scene',
	'scene:create': 'create scenes',
	'scene:publish': 'publish this scene',
	'scene:unpublish': 'take this scene offline',
	'scene:update': 'edit this scene',
	'scene:move': 'move this scene',
	'scene:delete': 'delete this scene',
	'organization:update': 'edit this organization',
	'organization:delete': 'delete this organization',
	'organization:hand-over': 'hand over this organization',
	'organization-member:read': "see an organization's members",
	'organization-member:invite': 'invite members',
	'organization-member:update': 'change member roles',
	'organization-member:remove': 'remove members',
	'api-key:create': 'create API keys',
	'api-key:read': 'view API keys',
	'api-key:update': 'edit API keys',
	'api-key:revoke': 'revoke API keys',
	'api-key:rotate': 'rotate API keys',
	'billing:manage': 'manage billing'
}

/**
 * Who may perform an operation, as a sentence.
 *
 * The half of a denial that does not need to know who is asking, which is the
 * half a disabled control can use: a row in a table knows it may not be
 * deleted, not what role the viewer holds.
 *
 * It exists because three components were writing this sentence out by hand -
 * `project-card.tsx`, `table-columns/project-columns.tsx` and `projects-edit.tsx` all carried
 * "Only organization owners can delete a project." - while the table that
 * decides the answer sat one import away. Three copies of a rule is one rule
 * and two chances to disagree with it, and the day `project:delete` admits
 * admins, the copies keep saying owners.
 */
export function describeDashboardOperationRequirement(
	operation: DashboardOperation
): string {
	const allowed = DASHBOARD_OPERATION_ROLES[operation]
	const who = allowed.includes('member')
		? 'Only members of the organization'
		: allowed.includes('admin')
			? 'Only organization owners and admins'
			: 'Only organization owners'

	const creator = PROJECT_CREATOR_OPERATIONS.has(operation)
		? ', and the member who created it,'
		: ''

	return `${who}${creator} can ${OPERATION_SUBJECTS[operation]}.`
}

/**
 * User-facing reason a role cannot perform an operation.
 *
 * Lives next to the table so the copy cannot drift from the rule. Thrown by
 * `DashboardPermissionError`; a caller that has no role to name wants
 * `describeDashboardOperationRequirement` instead.
 *
 * The docblock here used to claim this was "surfaced in disabled-affordance
 * tooltips as well as in thrown errors". It was not, and had never been - the
 * only callers were the error constructor and this module's spec, while the
 * affordances it named wrote their own sentence.
 */
export function describeDashboardOperationDenial(
	operation: DashboardOperation,
	role: MembershipRole
): string {
	return `${describeDashboardOperationRequirement(operation)} Your role is ${role}.`
}

/** The delete operation for a given entity type. */
export function deleteOperationFor(
	entityType: DashboardEntityType
): DashboardOperation {
	switch (entityType) {
		case 'project':
			return 'project:delete'
		case 'folder':
			return 'scene-folder:delete'
		case 'scene':
			return 'scene:delete'
	}
}

/** The rename operation for a given entity type. */
export function renameOperationFor(
	entityType: DashboardEntityType
): DashboardOperation {
	switch (entityType) {
		case 'project':
			return 'project:update'
		case 'folder':
			return 'scene-folder:update'
		case 'scene':
			return 'scene:update'
	}
}

/**
 * The move operation for a given entity type.
 *
 * Projects have no parent, so they have no move operation - callers must
 * exclude them before reaching here.
 */
export function moveOperationFor(
	entityType: Exclude<DashboardEntityType, 'project'>
): DashboardOperation {
	return entityType === 'folder' ? 'scene-folder:move' : 'scene:move'
}
