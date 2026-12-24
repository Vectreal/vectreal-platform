import { asc, eq, inArray, or } from 'drizzle-orm'

import {
	getDbClient,
	type DbExecutor,
	type DbTransaction
} from '../../../db/client'
import { organizationMemberships } from '../../../db/schema/core/organization-memberships'
import { organizations } from '../../../db/schema/core/organizations'
import { users } from '../../../db/schema/core/users'
import { reportServerError } from '../../observability/report-server-error.server'
import { deleteStorageObjects } from '../asset/asset-storage.server'
import {
	cancelOrganizationSubscriptions,
	findSubscribedOrganizations
} from '../billing/stripe-subscription-sync.server'
import { withdrawInvitationsFrom } from '../invitation/invitation-rows.server'
import {
	deleteOrganizationRows,
	lockOrganizations,
	OrganizationNotDeletedError
} from '../organization/end-organization.server'
import {
	describeOrganizationsWithoutOwner,
	type AccountDeletionPlan
} from './account-deletion-confirmation'

const db = getDbClient()

/** A deletion that would not do what the person was shown, or cannot. */
export class AccountDeletionRefusedError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'AccountDeletionRefusedError'
	}
}

type Fate =
	/** Nobody else belongs to it. */
	| { type: 'ends' }
	/** Others belong to it. `ownerId` is who it records as its owner next. */
	| { type: 'stays'; ownerId: string | null }
	/** Others belong to it, and none of them owns it. */
	| { type: 'needs-owner' }

interface AffectedOrganization {
	id: string
	name: string
	isMember: boolean
	fate: Fate
}

/**
 * The organizations this account's deletion reaches, from both records: the
 * memberships, and `organizations.owner_id`, which can still name someone who
 * left or stepped down and which deletes the organization with that person.
 */
async function findAffectedOrganizations(executor: DbExecutor, userId: string) {
	return executor
		.select({
			id: organizations.id,
			name: organizations.name,
			ownerId: organizations.ownerId
		})
		.from(organizations)
		.where(
			or(
				eq(organizations.ownerId, userId),
				inArray(
					organizations.id,
					executor
						.select({ id: organizationMemberships.organizationId })
						.from(organizationMemberships)
						.where(eq(organizationMemberships.userId, userId))
				)
			)
		)
		.orderBy(asc(organizations.name), asc(organizations.id))
}

/** What happens to each of them. */
async function resolveFates(
	executor: DbExecutor,
	userId: string
): Promise<AffectedOrganization[]> {
	const affected = await findAffectedOrganizations(executor, userId)
	if (affected.length === 0) return []

	const memberships = await executor
		.select({
			organizationId: organizationMemberships.organizationId,
			userId: organizationMemberships.userId,
			role: organizationMemberships.role
		})
		.from(organizationMemberships)
		.where(
			inArray(
				organizationMemberships.organizationId,
				affected.map(({ id }) => id)
			)
		)
		.orderBy(
			asc(organizationMemberships.joinedAt),
			asc(organizationMemberships.id)
		)

	return affected.map(({ id, name, ownerId }) => {
		const members = memberships.filter((row) => row.organizationId === id)
		const own = members.find((row) => row.userId === userId)
		const others = members.filter((row) => row !== own)
		const nextOwner = others.find((row) => row.role === 'owner')?.userId ?? null

		let fate: Fate
		if (others.length === 0) fate = { type: 'ends' }
		else if (own?.role === 'owner' && !nextOwner) fate = { type: 'needs-owner' }
		else
			fate = {
				type: 'stays',
				ownerId: ownerId === userId ? nextOwner : ownerId
			}

		return { id, name, isMember: Boolean(own), fate }
	})
}

type Outcome = Omit<AccountDeletionPlan, 'cancelsSubscription'>

function toOutcome(affected: AffectedOrganization[]): Outcome {
	const named = (type: Fate['type']) =>
		affected
			.filter(({ fate }) => fate.type === type)
			.map(({ id, name }) => ({ id, name }))

	return {
		ends: named('ends'),
		// One the person has left has nothing to tell them: they lose no access.
		stays: affected
			.filter(({ fate, isMember }) => fate.type === 'stays' && isMember)
			.map(({ id, name }) => ({ id, name })),
		needsOwner: named('needs-owner')
	}
}

/** What deleting this account would do, for the dialog that asks. */
export async function planAccountDeletion(
	userId: string
): Promise<AccountDeletionPlan> {
	const plan = toOutcome(await resolveFates(db, userId))
	const subscribed = await findSubscribedOrganizations(
		plan.ends.map(({ id }) => id)
	)
	return { ...plan, cancelsSubscription: subscribed.length > 0 }
}

function assertMayDelete(
	{ ends, needsOwner }: Outcome,
	confirmedEndingIds: string[]
): void {
	if (needsOwner.length > 0) {
		throw new AccountDeletionRefusedError(
			describeOrganizationsWithoutOwner(needsOwner)
		)
	}
	if (ends.some(({ id }) => !confirmedEndingIds.includes(id))) {
		throw new AccountDeletionRefusedError(
			'Your organizations changed since you opened this page. Reload it and check the list before you delete your account.'
		)
	}
}

/**
 * Deletes the person and the organizations nobody else belongs to. Everything
 * they made elsewhere stays, without their name on it.
 *
 * `confirmedEndingIds` are the organizations the person was told would end.
 * One that would end without having been named refuses the whole deletion: a
 * colleague can leave between the page load and the confirmation.
 *
 * Subscriptions are canceled between the decision and the deletion, outside
 * the transaction, because Stripe is a network call that no rollback undoes.
 * So the decision is made again under locks, and the rows go only if it is
 * still the same.
 *
 * Returns the storage paths of the files that went, for
 * `deleteAccountFiles` once the sign-in is gone too.
 *
 * @throws {AccountDeletionRefusedError} nothing was deleted, and why.
 * @throws {SubscriptionNotCanceledError} nothing was deleted.
 * @throws {OrganizationNotDeletedError} nothing was deleted, and a subscription is
 * canceled. Already reported.
 */
export async function deleteAccount(
	userId: string,
	confirmedEndingIds: string[]
): Promise<string[]> {
	const plan = toOutcome(await resolveFates(db, userId))
	assertMayDelete(plan, confirmedEndingIds)
	const endingIds = plan.ends.map(({ id }) => id)

	const canceled = await cancelOrganizationSubscriptions(endingIds)
	const reportCanceled = (error: unknown) =>
		reportServerError(error, {
			properties: {
				userId,
				organizationIds: endingIds.join(','),
				canceledIds: canceled.join(',')
			}
		})

	let filePaths: string[] | null
	try {
		filePaths = await retryAfterDeadlock(() =>
			db.transaction((tx) => deleteAccountRows(tx, userId, endingIds))
		)
	} catch (error) {
		if (canceled.length === 0) throw error
		reportCanceled(error)
		throw new OrganizationNotDeletedError(error)
	}
	if (filePaths) return filePaths

	// Deleted from another tab, so what this one asked for is done. That tab
	// can have kept an organization a colleague joined in the meantime.
	if (canceled.length > 0) {
		const kept = await db.$count(
			organizations,
			inArray(organizations.id, endingIds)
		)
		if (kept > 0) {
			reportCanceled(
				new Error('An organization that stayed lost its subscription')
			)
		}
	}
	return []
}

/**
 * For once the sign-in is gone. While it still worked, a page loading in
 * another tab could create the profile again, which would hold on to the
 * person's email and keep it from their next account.
 *
 * Never fatal: the account they asked to delete is gone. Returns the storage
 * paths of the files that went.
 */
export async function deleteRecreatedProfile(
	userId: string
): Promise<string[]> {
	try {
		const { ends } = toOutcome(await resolveFates(db, userId))
		return await deleteAccount(
			userId,
			ends.map(({ id }) => id)
		)
	} catch (error) {
		reportServerError(error, { properties: { userId } })
		return []
	}
}

/**
 * Never fatal: the account is gone, and a stranded object is the smaller harm.
 */
export async function deleteAccountFiles(filePaths: string[]): Promise<void> {
	try {
		await deleteStorageObjects(filePaths)
	} catch (error) {
		reportServerError(error, {
			properties: { objectCount: filePaths.length, firstPath: filePaths[0] }
		})
	}
}

/** Returns the paths of the files that went, or null without such a person. */
async function deleteAccountRows(
	tx: DbTransaction,
	userId: string,
	endingIds: string[]
): Promise<string[] | null> {
	/*
	  The organizations first, as every membership change locks them, then the
	  person. The first holds off a new colleague, which takes the full
	  `update`, the second a new organization of theirs. So what is read below
	  is still true when the rows go.
	*/
	const locked = (await findAffectedOrganizations(tx, userId)).map(
		({ id }) => id
	)
	await lockOrganizations(tx, locked, 'update')
	const [person] = await tx
		.select({ id: users.id })
		.from(users)
		.where(eq(users.id, userId))
		.for('update')
	if (!person) return null

	const affected = await resolveFates(tx, userId)
	const { ends, needsOwner } = toOutcome(affected)
	const unchanged =
		needsOwner.length === 0 &&
		ends.length === endingIds.length &&
		ends.every(({ id }) => endingIds.includes(id)) &&
		// Joined between the two locks, so not held.
		affected.every(({ id }) => locked.includes(id))
	if (!unchanged) {
		throw new AccountDeletionRefusedError(
			'Your organizations changed while your account was being deleted, so it was not deleted. Reload this page, check the list and try again.'
		)
	}

	// Off every organization, so that deleting the person takes none with it.
	for (const { id, fate } of affected) {
		await tx
			.update(organizations)
			.set({ ownerId: fate.type === 'stays' ? fate.ownerId : null })
			.where(eq(organizations.id, id))
	}
	await withdrawInvitationsFrom(tx, locked, userId)
	// NO ACTION on the column, to keep invite history, so it is emptied here.
	await tx
		.update(organizationMemberships)
		.set({ invitedBy: null })
		.where(eq(organizationMemberships.invitedBy, userId))
	await tx.delete(users).where(eq(users.id, userId))

	return deleteOrganizationRows(tx, endingIds)
}

const DEADLOCK_DETECTED = '40P01'
const ATTEMPTS = 3

/**
 * Emptying a deleted person's name locks rows across every scene they worked
 * on, in no order a concurrent save shares. Postgres ends such a standoff by
 * rolling one side back, which can simply go again.
 */
async function retryAfterDeadlock<T>(run: () => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await run()
		} catch (error) {
			// Drizzle wraps what Postgres said, except around a commit.
			const said = error instanceof Error ? (error.cause ?? error) : error
			const { code } = said as { code?: string }
			if (code !== DEADLOCK_DETECTED || attempt === ATTEMPTS) throw error
		}
	}
}
