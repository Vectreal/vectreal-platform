import { and, asc, count, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import {
	getDbClient,
	type DbExecutor,
	type DbTransaction
} from '../../../db/client'
import { orgSubscriptions } from '../../../db/schema/billing/subscriptions'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'
import { users } from '../../../db/schema/core/users'
import { projects } from '../../../db/schema/project/projects'
import { reportServerError } from '../../observability/report-server-error.server'
import { deleteAgentGrantsInOrganization } from '../agent/agent-grant-repository.server'
import { deleteStorageObjects } from '../asset/asset-storage.server'
import { assertWithinQuota } from '../billing/quota-enforcement.server'
import { cancelOrganizationSubscriptions } from '../billing/stripe-subscription-sync.server'
import { assertDashboardPermission } from '../dashboard/dashboard-permissions.server'
import {
	deleteOrganizationRows,
	lockOrganizations,
	OrganizationNotDeletedError
} from './end-organization.server'
import { mayManageMember } from './organization-member-rules'

import type {
	DashboardOperation,
	MembershipRole
} from '../dashboard/dashboard-operations'
import type { OrganizationSize } from './organization-summary'

const db = getDbClient()

const memberRows = alias(organizationMemberships, 'member_rows')

export interface OrganizationMember {
	membership: typeof organizationMemberships.$inferSelect
	user: Pick<typeof users.$inferSelect, 'id' | 'email' | 'name'>
}

export interface OrganizationDetail {
	organization: typeof organizations.$inferSelect
	membership: typeof organizationMemberships.$inferSelect
}

/** A change this organization cannot make, said for the person asking. */
export class OrganizationChangeError extends Error {
	readonly status: 403 | 404 | 409

	constructor(message: string, status: 403 | 404 | 409) {
		super(message)
		this.name = 'OrganizationChangeError'
		this.status = status
	}
}

async function getOrganizationDetailRow(
	organizationId: string,
	userId: string,
	executor: DbExecutor
): Promise<OrganizationDetail | null> {
	const rows = await executor
		.select({
			organization: organizations,
			membership: organizationMemberships
		})
		.from(organizations)
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.organizationId, organizations.id)
		)
		.where(
			and(
				eq(organizations.id, organizationId),
				eq(organizationMemberships.userId, userId)
			)
		)
		.limit(1)

	const row = rows[0]
	if (!row) {
		return null
	}

	return {
		organization: row.organization,
		membership: row.membership
	}
}

export async function getOrganizationDetailForUser(
	organizationId: string,
	userId: string,
	executor: DbExecutor = db
): Promise<OrganizationDetail> {
	const detail = await getOrganizationDetailRow(
		organizationId,
		userId,
		executor
	)
	if (!detail) {
		throw new OrganizationChangeError(
			'Organization not found or access denied',
			404
		)
	}

	return detail
}

export async function getOrganizationMembers(
	organizationId: string,
	userId: string
): Promise<OrganizationMember[]> {
	await getOrganizationDetailForUser(organizationId, userId)

	return await db
		.select({
			membership: organizationMemberships,
			user: {
				id: users.id,
				email: users.email,
				name: users.name
			}
		})
		.from(organizationMemberships)
		.innerJoin(users, eq(users.id, organizationMemberships.userId))
		.where(eq(organizationMemberships.organizationId, organizationId))
		.orderBy(
			sql`case ${organizationMemberships.role} when 'owner' then 1 when 'admin' then 2 else 3 end`,
			asc(organizationMemberships.joinedAt)
		)
}

export async function getOrganizationProjectsTotal(
	organizationId: string,
	userId: string
): Promise<number> {
	await getOrganizationDetailForUser(organizationId, userId)

	const rows = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(projects)
		.where(eq(projects.organizationId, organizationId))

	return rows[0]?.count ?? 0
}

/**
 * The people, projects and plan of each of the user's organizations, by
 * organization. The memberships of `userId` are the whole scope.
 */
export async function getOrganizationSizesForUser(
	userId: string
): Promise<Map<string, OrganizationSize>> {
	const rows = await db
		.select({
			organizationId: organizationMemberships.organizationId,
			members: count(memberRows.userId),
			projects: db.$count(
				projects,
				eq(projects.organizationId, organizationMemberships.organizationId)
			),
			plan: orgSubscriptions.plan
		})
		.from(organizationMemberships)
		.innerJoin(
			memberRows,
			eq(memberRows.organizationId, organizationMemberships.organizationId)
		)
		.leftJoin(
			orgSubscriptions,
			eq(
				orgSubscriptions.organizationId,
				organizationMemberships.organizationId
			)
		)
		.where(eq(organizationMemberships.userId, userId))
		.groupBy(organizationMemberships.organizationId, orgSubscriptions.plan)

	return new Map(
		rows.map(({ organizationId, plan, ...counts }) => [
			organizationId,
			// No subscription row is the free plan, as in `getOrgSubscription`.
			{ ...counts, plan: plan ?? 'free' }
		])
	)
}

export async function updateOrganizationName(
	organizationId: string,
	userId: string,
	name: string
): Promise<typeof organizations.$inferSelect> {
	const detail = await getOrganizationDetailForUser(organizationId, userId)
	assertDashboardPermission('organization:update', {
		role: detail.membership.role
	})

	const [updatedOrganization] = await db
		.update(organizations)
		.set({
			name,
			updatedAt: new Date()
		})
		.where(eq(organizations.id, organizationId))
		.returning()

	if (!updatedOrganization) {
		throw new Error('Failed to update organization')
	}

	return updatedOrganization
}

/**
 * The seats counting against `org_seats`: every membership, owner included.
 *
 * Shared by the guard that refuses the next invitation and the page that shows
 * an organization what it is using, so both count the same rows.
 */
export async function countOrganizationMembers(
	organizationId: string
): Promise<number> {
	const [row] = await db
		.select({ total: count() })
		.from(organizationMemberships)
		.where(eq(organizationMemberships.organizationId, organizationId))
	return row?.total ?? 0
}

export async function inviteOrganizationMember(
	organizationId: string,
	actorUserId: string,
	targetUserId: string,
	role: Exclude<MembershipRole, 'owner'>
): Promise<typeof organizationMemberships.$inferSelect> {
	const detail = await getOrganizationDetailForUser(organizationId, actorUserId)
	assertDashboardPermission('organization-member:invite', {
		role: detail.membership.role
	})

	const existing = await db
		.select()
		.from(organizationMemberships)
		.where(
			and(
				eq(organizationMemberships.organizationId, organizationId),
				eq(organizationMemberships.userId, targetUserId)
			)
		)
		.limit(1)

	if (existing.length > 0) {
		throw new Error('User is already a member of this organization')
	}

	await assertWithinQuota({
		organizationId,
		limitKey: 'org_seats',
		measure: () => countOrganizationMembers(organizationId),
		message: ({ limit }) =>
			`Seat limit reached for your plan (${limit}). Remove a member or upgrade to invite more.`
	})

	const [membership] = await db
		.insert(organizationMemberships)
		.values({
			organizationId,
			userId: targetUserId,
			role,
			invitedAt: new Date(),
			invitedBy: actorUserId
		})
		// A simultaneous invite of the same user passes the check above too.
		.onConflictDoNothing({
			target: [
				organizationMemberships.userId,
				organizationMemberships.organizationId
			]
		})
		.returning()

	if (!membership) {
		throw new Error('User is already a member of this organization')
	}

	return membership
}

export type MembershipChange =
	| { type: 'set-role'; userId: string; role: MembershipRole }
	/** `userId` becomes an owner and the caller a member, in one step. */
	| { type: 'hand-over'; userId: string }
	| { type: 'remove'; userId: string }
	| { type: 'leave' }

/** Leaving asks for no role: anyone may give up their own access. */
const MEMBERSHIP_CHANGE_OPERATIONS: Record<
	MembershipChange['type'],
	DashboardOperation | null
> = {
	'set-role': 'organization-member:update',
	'hand-over': 'organization:hand-over',
	remove: 'organization-member:remove',
	leave: null
}

/**
 * The only place a role changes, or a membership ends while its organization
 * and its person go on.
 *
 * The organization row is locked first, so changes to one organization run one
 * after another and the owners counted here are the owners there are. Without
 * it, two owners leaving at the same moment each still count the other.
 *
 * It knows nothing about plans: giving up or taking away access has to work
 * whatever the organization pays for. A caller that sells role management
 * checks that entitlement itself.
 */
export async function changeOrganizationMembership(
	organizationId: string,
	actorUserId: string,
	change: MembershipChange
): Promise<void> {
	await db.transaction(async (tx) => {
		await lockOrganizations(tx, [organizationId])

		const memberships = await tx
			.select()
			.from(organizationMemberships)
			.where(eq(organizationMemberships.organizationId, organizationId))

		const actor = memberships.find(({ userId }) => userId === actorUserId)
		if (!actor) {
			throw new OrganizationChangeError(
				'Organization not found or access denied',
				404
			)
		}

		const operation = MEMBERSHIP_CHANGE_OPERATIONS[change.type]
		if (operation) {
			assertDashboardPermission(operation, { role: actor.role })
		}

		const target =
			change.type === 'leave'
				? actor
				: memberships.find(({ userId }) => userId === change.userId)
		if (!target) {
			throw new OrganizationChangeError('Member not found', 404)
		}

		if (change.type === 'hand-over') {
			if (target.role === 'owner') {
				throw new OrganizationChangeError(
					'This person is already an owner of the organization.',
					409
				)
			}
			await setRole(tx, target.id, 'owner')
			await setRole(tx, actor.id, 'member')
			return
		}

		if (change.type !== 'leave' && !mayManageMember(actor.role, target.role)) {
			throw new OrganizationChangeError(
				'Only organization owners can change or remove admins and owners.',
				403
			)
		}
		if (
			change.type === 'set-role' &&
			change.role === 'owner' &&
			actor.role !== 'owner'
		) {
			throw new OrganizationChangeError(
				'Only organization owners can make someone an owner.',
				403
			)
		}

		const staysOwner = change.type === 'set-role' && change.role === 'owner'
		const otherOwners = memberships.some(
			({ id, role }) => role === 'owner' && id !== target.id
		)
		if (target.role === 'owner' && !staysOwner && !otherOwners) {
			throw new OrganizationChangeError(
				'An organization needs an owner. Make someone else the owner first, or delete the organization.',
				409
			)
		}

		if (change.type === 'set-role') {
			await setRole(tx, target.id, change.role)
			return
		}

		/*
		  Membership first. `upsertAgentGrant` holds a lock on that row while it
		  records an approval, so this waits for one in flight and the delete
		  below then sees it.
		*/
		await tx
			.delete(organizationMemberships)
			.where(eq(organizationMemberships.id, target.id))
		await deleteAgentGrantsInOrganization(tx, target.userId, organizationId)
	})
}

async function setRole(
	tx: DbTransaction,
	membershipId: string,
	role: MembershipRole
): Promise<void> {
	await tx
		.update(organizationMemberships)
		.set({ role })
		.where(eq(organizationMemberships.id, membershipId))
}

/**
 * Deletes an organization its owner has emptied. The projects-first rule is
 * this page's own, so nobody loses scenes to a button about the organization.
 *
 * What can refuse is asked twice: before Stripe, so nothing is canceled for a
 * deletion that was never going to happen, and again once nothing can change.
 */
export async function deleteOrganization(
	organizationId: string,
	userId: string
): Promise<void> {
	await assertMayDeleteOrganization(db, organizationId, userId)
	const canceledIds = await cancelOrganizationSubscriptions([organizationId])

	let files: string[]
	try {
		files = await db.transaction(async (tx) => {
			await lockOrganizations(tx, [organizationId], 'update')
			await assertMayDeleteOrganization(tx, organizationId, userId)
			return deleteOrganizationRows(tx, [organizationId])
		})
	} catch (error) {
		// Someone else deleted it in between: then nothing is left half done.
		const isGone =
			error instanceof OrganizationChangeError && error.status === 404
		if (canceledIds.length === 0 || isGone) throw error
		reportServerError(error, {
			properties: { organizationId, canceledIds: canceledIds.join(',') }
		})
		throw new OrganizationNotDeletedError(error)
	}

	await deleteStorageObjects(files)
}

async function assertMayDeleteOrganization(
	executor: DbExecutor,
	organizationId: string,
	userId: string
): Promise<void> {
	const detail = await getOrganizationDetailForUser(
		organizationId,
		userId,
		executor
	)
	assertDashboardPermission('organization:delete', {
		role: detail.membership.role
	})

	const projectsTotal = await executor.$count(
		projects,
		eq(projects.organizationId, organizationId)
	)
	if (projectsTotal > 0) {
		throw new OrganizationChangeError(
			'Delete all projects in this organization before deleting it',
			409
		)
	}
}
