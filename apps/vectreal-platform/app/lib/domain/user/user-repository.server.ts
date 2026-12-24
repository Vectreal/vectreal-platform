import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'

import { getDbClient } from '../../../db/client'
import { orgSubscriptions } from '../../../db/schema/billing/subscriptions'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'
import { users } from '../../../db/schema/core/users'
import { projects } from '../../../db/schema/project/projects'
import { reportServerError } from '../../observability/report-server-error.server'
import { EmailConflictError } from './email-conflict'
import {
	givenOrganizationName,
	givenProjectName,
	isGivenOrganizationName,
	NO_NAME,
	personalName
} from './given-names'

import type { User } from '@supabase/supabase-js'

export interface CreateUserParams {
	readonly id: string
	readonly email: string
	readonly name?: string
}

export interface UserWithDefaults {
	readonly user: typeof users.$inferSelect
	readonly organization: typeof organizations.$inferSelect
	readonly project: typeof projects.$inferSelect | null
	/** True when the user record was created during this call (first-time sign-in). */
	readonly isNewUser: boolean
}

const db = getDbClient()

type DbClient = typeof db

/*
  The auth service owns the email and the profile holds a copy, for member
  lists and invites.

  When another profile holds the new address, this person still gets their own
  profile with the old copy, and we get a report. The savepoint keeps the
  caller's transaction usable after the refused update.
*/
async function followEmailDb(
	dbClient: DbClient,
	user: typeof users.$inferSelect,
	email: string
): Promise<typeof users.$inferSelect> {
	if (!email || email === user.email) return user

	try {
		const [updated] = await dbClient.transaction((savepoint) =>
			savepoint
				.update(users)
				.set({ email })
				.where(eq(users.id, user.id))
				.returning()
		)
		return updated ?? user
	} catch (error) {
		if (!isUniqueViolation(error)) throw error
	}

	reportServerError(
		new EmailConflictError(
			user.id,
			await findProfileIdByEmailDb(dbClient, email)
		)
	)
	return user
}

/** Drizzle wraps what the driver threw, and the code is on the inner error. */
function isUniqueViolation(error: unknown): boolean {
	const cause = error instanceof Error ? (error.cause ?? error) : error
	return (cause as { code?: unknown } | undefined)?.code === '23505'
}

async function findProfileIdByEmailDb(
	dbClient: DbClient,
	email: string
): Promise<string | undefined> {
	const [profile] = await dbClient
		.select({ id: users.id })
		.from(users)
		.where(eq(users.email, email))
		.limit(1)

	return profile?.id
}

async function ensureUserExistsDb(
	dbClient: DbClient,
	supabaseUser: User
): Promise<{ user: typeof users.$inferSelect; isNewUser: boolean }> {
	const email = (supabaseUser.email ?? '').trim().toLowerCase()

	const existingUser = await dbClient
		.select()
		.from(users)
		.where(eq(users.id, supabaseUser.id))
		.limit(1)

	if (existingUser.length > 0) {
		const user = await followEmailDb(dbClient, existingUser[0], email)
		return { user, isNewUser: false }
	}

	const rawTos = supabaseUser.user_metadata?.tos_accepted_at
	const parsedTosAcceptedAt =
		typeof rawTos === 'string'
			? new Date(rawTos)
			: rawTos instanceof Date
				? rawTos
				: null
	const tosAcceptedAt =
		parsedTosAcceptedAt && !Number.isNaN(parsedTosAcceptedAt.getTime())
			? parsedTosAcceptedAt
			: null

	const inserted = await dbClient
		.insert(users)
		.values({
			id: supabaseUser.id,
			email,
			name: supabaseUser.user_metadata?.name || supabaseUser.email || NO_NAME,
			...(tosAcceptedAt !== null && { tosAcceptedAt })
		})
		.onConflictDoNothing()
		.returning()

	// INSERT was a no-op: a unique-constraint conflict fired (id or email).
	if (inserted.length === 0) {
		// Happy path: concurrent request already inserted this exact user (same UUID).
		const [byId] = await dbClient
			.select()
			.from(users)
			.where(eq(users.id, supabaseUser.id))
			.limit(1)

		if (byId) {
			return { user: byId, isNewUser: false }
		}

		// A profile belongs to one sign-in id, so this needs a person to decide.
		throw new EmailConflictError(
			supabaseUser.id,
			await findProfileIdByEmailDb(dbClient, email)
		)
	}

	return { user: inserted[0], isNewUser: true }
}

async function getUserNameDb(
	dbClient: DbClient,
	userId: string
): Promise<string | null> {
	const [user] = await dbClient
		.select({ name: users.name })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1)

	return user?.name ?? null
}

async function createOrganizationDb(
	dbClient: DbClient,
	userId: string,
	name: string
): Promise<typeof organizations.$inferSelect> {
	const [organization] = await dbClient
		.insert(organizations)
		.values({
			name,
			ownerId: userId
		})
		.returning()

	if (!organization) {
		throw new Error(
			`[createOrganizationDb] insert returned no rows for userId=${userId}. ` +
				`Check RLS policies or FK constraints on public.organizations.`
		)
	}

	await dbClient.insert(organizationMemberships).values({
		userId,
		organizationId: organization.id,
		role: 'owner'
	})

	// Initialize billing subscription with free-plan defaults
	await dbClient
		.insert(orgSubscriptions)
		.values({
			organizationId: organization.id,
			plan: 'free',
			billingState: 'none'
		})
		.onConflictDoNothing()

	return organization
}

/*
  Which organization is a user's own: the one billing pages and checkout act
  on. One lookup for both the get-or-create below and the read-only question,
  so "can this reader buy a plan for that organization" cannot drift from
  "which organization does checkout sell to".

  The stored reference counts only while the user is an owner there, which the
  join decides. Without one, the choice is an organization they created, then
  the oldest they own.
*/
async function findDefaultOrganizationDb(
	dbClient: DbClient,
	userId: string
): Promise<
	| { organization: typeof organizations.$inferSelect; stored: boolean }
	| undefined
> {
	const stored = sql<boolean>`${users.defaultOrganizationId} is not distinct from ${organizations.id}`

	return dbClient
		.select({ organization: organizations, stored })
		.from(organizationMemberships)
		.innerJoin(
			organizations,
			eq(organizations.id, organizationMemberships.organizationId)
		)
		.innerJoin(users, eq(users.id, organizationMemberships.userId))
		.where(
			and(
				eq(organizationMemberships.userId, userId),
				eq(organizationMemberships.role, 'owner')
			)
		)
		.orderBy(
			desc(stored),
			desc(sql`${organizations.ownerId} is not distinct from ${userId}`),
			asc(organizations.createdAt),
			asc(organizations.id)
		)
		.limit(1)
		.then((rows) => rows[0])
}

async function getOrCreateDefaultOrganizationDb(
	dbClient: DbClient,
	userId: string
): Promise<typeof organizations.$inferSelect> {
	const settled = await findDefaultOrganizationDb(dbClient, userId)
	if (settled?.stored) return settled.organization

	return dbClient.transaction(async (tx) => {
		// Two first requests at once must agree, so the second waits here and
		// then finds what the first one stored. `no key update` leaves inserts
		// that only reference the user, such as a membership, unblocked.
		const [person] = await tx
			.select({ name: users.name })
			.from(users)
			.where(eq(users.id, userId))
			.for('no key update')

		const found = await findDefaultOrganizationDb(tx as DbClient, userId)
		if (found?.stored) return found.organization

		const organization =
			found?.organization ??
			(await createOrganizationDb(
				tx as DbClient,
				userId,
				givenOrganizationName(person?.name ?? null)
			))
		await tx
			.update(users)
			.set({ defaultOrganizationId: organization.id })
			.where(eq(users.id, userId))

		return organization
	})
}

async function getUserOrganizationMembershipDb(
	dbClient: DbClient,
	userId: string,
	organizationId: string
): Promise<typeof organizationMemberships.$inferSelect | null> {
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

	return membership[0] || null
}

/**
 * Where work without a place of its own goes. Never a private project, which
 * somebody else may have made. Ordered, so an organization with several always
 * answers with one.
 */
async function findDefaultProjectDb(
	dbClient: DbClient,
	organizationId: string
): Promise<typeof projects.$inferSelect | null> {
	const [project] = await dbClient
		.select()
		.from(projects)
		.where(
			and(
				eq(projects.organizationId, organizationId),
				eq(projects.access, 'organization')
			)
		)
		.orderBy(asc(projects.id))
		.limit(1)

	return project ?? null
}

/** Null when every project of the organization is private. */
async function getOrCreateDefaultProjectDb(
	dbClient: DbClient,
	userId: string,
	organizationId?: string
): Promise<typeof projects.$inferSelect | null> {
	let orgId = organizationId
	if (!orgId) {
		const org = await getOrCreateDefaultOrganizationDb(dbClient, userId)
		orgId = org.id
	}

	const membership = await getUserOrganizationMembershipDb(
		dbClient,
		userId,
		orgId
	)
	if (!membership) {
		throw new Error('User does not have permission to access this organization')
	}

	const project = await findDefaultProjectDb(dbClient, orgId)
	if (project) return project

	const hasProjects = await dbClient.$count(
		projects,
		eq(projects.organizationId, orgId)
	)
	if (hasProjects) return null

	const [created] = await dbClient
		.insert(projects)
		.values({
			organizationId: orgId,
			name: givenProjectName(await getUserNameDb(dbClient, userId)),
			createdBy: userId
		})
		.returning()
	return created
}

export async function getOrCreateDefaultOrganization(
	userId: string
): Promise<typeof organizations.$inferSelect> {
	return await getOrCreateDefaultOrganizationDb(db, userId)
}

/** The user's own organization, without creating one when it is missing. */
export async function findDefaultOrganizationId(
	userId: string
): Promise<string | null> {
	const found = await findDefaultOrganizationDb(db, userId)
	return found?.organization.id ?? null
}

export async function getUserOrganizations(userId: string): Promise<
	Array<{
		organization: typeof organizations.$inferSelect
		membership: typeof organizationMemberships.$inferSelect
	}>
> {
	return await db
		.select({
			organization: organizations,
			membership: organizationMemberships
		})
		.from(organizations)
		.innerJoin(
			organizationMemberships,
			eq(organizationMemberships.organizationId, organizations.id)
		)
		.where(eq(organizationMemberships.userId, userId))
		.orderBy(organizationMemberships.joinedAt)
}

export async function getOrCreateDefaultProject(
	userId: string,
	organizationId?: string
): Promise<typeof projects.$inferSelect | null> {
	return await getOrCreateDefaultProjectDb(db, userId, organizationId)
}

export async function initializeUserDefaults(
	supabaseUser: User
): Promise<UserWithDefaults> {
	return await db.transaction(async (tx) => {
		const { user, isNewUser } = await ensureUserExistsDb(
			tx as DbClient,
			supabaseUser
		)
		const organization = await getOrCreateDefaultOrganizationDb(
			tx as DbClient,
			user.id
		)

		const existingProject = await findDefaultProjectDb(
			tx as DbClient,
			organization.id
		)

		// Avoid write-on-read side effects for existing users when navigating.
		const project =
			existingProject ??
			(isNewUser
				? await getOrCreateDefaultProjectDb(
						tx as DbClient,
						user.id,
						organization.id
					)
				: null)

		return {
			user,
			organization,
			project,
			isNewUser
		}
	})
}

export async function userExists(userId: string): Promise<boolean> {
	const user = await db
		.select()
		.from(users)
		.where(eq(users.id, userId))
		.limit(1)

	return user.length > 0
}

export async function getUserByEmail(
	email: string
): Promise<typeof users.$inferSelect | null> {
	const user = await db
		.select()
		.from(users)
		.where(eq(users.email, email.trim().toLowerCase()))
		.limit(1)

	return user[0] ?? null
}

/** What the person is called, or null when only their address is known. */
export async function getPersonalName(userId: string): Promise<string | null> {
	return personalName(await getUserNameDb(db, userId))
}

export interface OnboardingAnswers {
	/** Asked only of someone without a name. */
	name: string | null
	role: string | null
	useCase: string | null
	companyName: string | null
	referralSource: string | null
}

/**
 * Saves the onboarding answers, and names the person's own organization and
 * first project after them, or the organization after their company.
 *
 * It replaces only a name we gave, so one somebody typed stays, also when
 * onboarding runs again. And somebody on their way to an invitation most likely
 * types the company that invited them, which would then exist twice: there the
 * company is saved, and the organization is named after the person.
 */
export async function saveOnboarding(
	userId: string,
	{ name, ...answers }: OnboardingAnswers,
	{ isInvited = false }: { isInvited?: boolean } = {}
): Promise<void> {
	await db.transaction(async (tx) => {
		const [before] = await tx
			.select({ name: users.name })
			.from(users)
			.where(eq(users.id, userId))
			.for('no key update')
		if (!before) {
			throw new Error('User not found')
		}

		// One they have by now stays, also when an open page still asked for it.
		const personName =
			personalName(before.name) ?? personalName(name) ?? before.name
		await tx
			.update(users)
			.set({ ...answers, name: personName })
			.where(eq(users.id, userId))

		const own = await findDefaultOrganizationDb(tx as DbClient, userId)
		if (!own) return
		const { organization } = own

		if (isGivenOrganizationName(organization.name, before.name)) {
			await tx
				.update(organizations)
				.set({
					name:
						(isInvited ? null : answers.companyName) ??
						givenOrganizationName(personName)
				})
				.where(eq(organizations.id, organization.id))
		}

		// By name, because no column says which project came first.
		await tx
			.update(projects)
			.set({ name: givenProjectName(personName) })
			.where(
				and(
					eq(projects.organizationId, organization.id),
					inArray(projects.name, [
						givenProjectName(null),
						givenProjectName(before.name)
					])
				)
			)
	})
}

export async function updateUserProfile(
	userId: string,
	{ name }: { name: string }
): Promise<typeof users.$inferSelect> {
	const [updatedUser] = await db
		.update(users)
		.set({ name })
		.where(eq(users.id, userId))
		.returning()

	if (!updatedUser) {
		throw new Error('User not found')
	}

	return updatedUser
}
