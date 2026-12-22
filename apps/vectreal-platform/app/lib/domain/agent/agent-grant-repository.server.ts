import { and, eq } from 'drizzle-orm'

import { getDbClient, type DbTransaction } from '../../../db/client'
import { agentGrants } from '../../../db/schema/auth/agent-grants'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'

import type { MembershipRole } from '../dashboard/dashboard-operations'
import type { AgentScope } from './agent-scopes'

const db = getDbClient()

export type AgentGrant = typeof agentGrants.$inferSelect

/** The organization named on a consent form is not one the user belongs to. */
export class AgentGrantOrganizationError extends Error {
	constructor() {
		super('Organization not found for this user')
		this.name = 'AgentGrantOrganizationError'
	}
}

/**
 * Every client the user has approved, one row each, with the name of the
 * organization it acts in. Membership is not asked for, so a grant that
 * outlived it, from before leaving deleted both, still shows what it named.
 */
export async function listAgentGrants(
	userId: string
): Promise<Array<AgentGrant & { organizationName: string }>> {
	const rows = await db
		.select({ grant: agentGrants, organizationName: organizations.name })
		.from(agentGrants)
		.innerJoin(organizations, eq(organizations.id, agentGrants.organizationId))
		.where(eq(agentGrants.userId, userId))

	return rows.map(({ grant, organizationName }) => ({
		...grant,
		organizationName
	}))
}

/**
 * Remove what the user approved for one client. Keyed by the user as well as
 * the client, so a caller can only ever delete its own row.
 */
export async function deleteAgentGrant(
	userId: string,
	oauthClientId: string
): Promise<void> {
	await db
		.delete(agentGrants)
		.where(
			and(
				eq(agentGrants.userId, userId),
				eq(agentGrants.oauthClientId, oauthClientId)
			)
		)
}

/**
 * Remove everything the user approved in one organization, for a membership
 * that ends. Left behind, an approval would work again the day they are added
 * back.
 */
export async function deleteAgentGrantsInOrganization(
	tx: DbTransaction,
	userId: string,
	organizationId: string
): Promise<void> {
	await tx
		.delete(agentGrants)
		.where(
			and(
				eq(agentGrants.userId, userId),
				eq(agentGrants.organizationId, organizationId)
			)
		)
}

/**
 * The grant an agent token acts under, with the user's current role in its
 * organization and that organization's name, all read in one query: null when
 * there is no grant for this client, or when the user is no longer a member of
 * the organization it names. Ending a membership deletes its grants too; the
 * join still holds for a grant left from before it did.
 */
export async function findAgentGrantForMember(
	userId: string,
	oauthClientId: string
): Promise<
	(AgentGrant & { role: MembershipRole; organizationName: string }) | null
> {
	const [row] = await db
		.select({
			grant: agentGrants,
			role: organizationMemberships.role,
			organizationName: organizations.name
		})
		.from(agentGrants)
		.innerJoin(
			organizationMemberships,
			and(
				eq(organizationMemberships.userId, agentGrants.userId),
				eq(organizationMemberships.organizationId, agentGrants.organizationId)
			)
		)
		.innerJoin(organizations, eq(organizations.id, agentGrants.organizationId))
		.where(
			and(
				eq(agentGrants.userId, userId),
				eq(agentGrants.oauthClientId, oauthClientId)
			)
		)
		.limit(1)

	return row
		? { ...row.grant, role: row.role, organizationName: row.organizationName }
		: null
}

/**
 * Record what the user approved for one OAuth client. Approving the same
 * client again replaces the organization and scopes, because the consent page
 * shows the full choice each time and the latest one is what the user meant.
 *
 * The membership check lives here, in the same transaction as the write, so
 * no caller can record a grant into an organization the user is not part of.
 * Role is deliberately not checked: what a member may do is decided per
 * request, as the intersection of these scopes and their role.
 *
 * The membership row stays locked until the grant is written, so a removal at
 * the same moment waits and then deletes this grant with the membership. The
 * organization row comes first, the order in which an organization ends.
 */
export async function upsertAgentGrant(input: {
	userId: string
	organizationId: string
	oauthClientId: string
	scopes: readonly AgentScope[]
}): Promise<AgentGrant> {
	return db.transaction(async (tx) => {
		await tx
			.select({ id: organizations.id })
			.from(organizations)
			.where(eq(organizations.id, input.organizationId))
			.for('key share')

		const [membership] = await tx
			.select({ role: organizationMemberships.role })
			.from(organizationMemberships)
			.where(
				and(
					eq(organizationMemberships.userId, input.userId),
					eq(organizationMemberships.organizationId, input.organizationId)
				)
			)
			.limit(1)
			.for('key share')

		if (!membership) {
			throw new AgentGrantOrganizationError()
		}

		const scopes = [...input.scopes]
		const [grant] = await tx
			.insert(agentGrants)
			.values({
				userId: input.userId,
				organizationId: input.organizationId,
				oauthClientId: input.oauthClientId,
				scopes
			})
			.onConflictDoUpdate({
				target: [agentGrants.userId, agentGrants.oauthClientId],
				set: {
					organizationId: input.organizationId,
					scopes,
					updatedAt: new Date()
				}
			})
			.returning()

		return grant
	})
}
