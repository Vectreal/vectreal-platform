import { asc, eq, inArray } from 'drizzle-orm'

import { organizations } from '../../../db/schema/core/organizations'
import { assets } from '../../../db/schema/project/assets'
import { folders } from '../../../db/schema/project/folders'
import { projects } from '../../../db/schema/project/projects'
import { cancelOrganizationSubscriptions } from '../billing/stripe-subscription-sync.server'

import type { DbTransaction } from '../../../db/client'

/**
 * Holds these organizations still until the transaction ends: nobody leaves,
 * is removed or changes role. Take it before deciding anything from who is in
 * an organization.
 *
 * `no key update` leaves ordinary work alone: a save or an upload references
 * the organization and would wait on a full `update`. Ask for `update` only
 * when nothing may be added either, such as a first project.
 *
 * Always in id order, so two callers with overlapping lists cannot wait for
 * each other.
 */
export async function lockOrganizations(
	tx: DbTransaction,
	organizationIds: readonly string[],
	strength: 'no key update' | 'update' = 'no key update'
): Promise<void> {
	if (organizationIds.length === 0) return

	await tx
		.select({ id: organizations.id })
		.from(organizations)
		.where(inArray(organizations.id, [...organizationIds]))
		.orderBy(asc(organizations.id))
		.for(strength)
}

/**
 * The only way an organization ends: its Stripe subscriptions are canceled,
 * then its rows go, projects, scenes and keys with them.
 *
 * Runs inside the caller's transaction, after the caller has decided that
 * these organizations end. Whether they may is the caller's rule.
 *
 * Stripe comes first because the row naming a subscription goes with the
 * organization: canceled too late, a card is charged and nothing here knows
 * for what. It cannot be rolled back, so do whatever can still refuse before
 * calling this.
 *
 * Returns the storage paths of the files that went. Pass them to
 * `deleteStorageObjects` once the transaction has committed, never inside it:
 * a rollback brings the rows back, not the files.
 *
 * @throws {SubscriptionNotCanceledError} when Stripe does not confirm. Let it
 * roll the transaction back. A retry skips what is already canceled. Any other
 * error is the database's, and can leave the organization there with its
 * subscription canceled: report it and say so.
 */
export async function endOrganizations(
	tx: DbTransaction,
	organizationIds: readonly string[]
): Promise<string[]> {
	if (organizationIds.length === 0) return []

	const ids = [...organizationIds]
	await lockOrganizations(tx, ids)
	await cancelOrganizationSubscriptions(tx, ids)

	return retryOnDeadlock(tx, (attempt) => deleteWithContent(attempt, ids))
}

/** Deletes the organizations and names every file that went with them. */
async function deleteWithContent(
	tx: DbTransaction,
	organizationIds: string[]
): Promise<string[]> {
	/*
	  Stripe has answered, so from here nothing may be added: a project made
	  after they are listed would go with the organization, its files unnamed.
	*/
	await lockOrganizations(tx, organizationIds, 'update')

	/*
	  The cascade takes the rows that name the files, so they are read first.
	  The locks wait for an upload that is just being recorded and stop the
	  next one: projects before folders, because a new folder needs its project
	  and a new file its folder.
	*/
	const ending = await tx
		.select({ id: projects.id })
		.from(projects)
		.where(inArray(projects.organizationId, organizationIds))
		.for('update')
	const projectIds = ending.map(({ id }) => id)
	await tx
		.select({ id: folders.id })
		.from(folders)
		.where(inArray(folders.projectId, projectIds))
		.for('update')

	const files = await tx
		.select({ filePath: assets.filePath })
		.from(assets)
		.innerJoin(folders, eq(folders.id, assets.folderId))
		.where(inArray(folders.projectId, projectIds))

	await tx
		.delete(organizations)
		.where(inArray(organizations.id, organizationIds))

	return files.map(({ filePath }) => filePath)
}

const DEADLOCK_ATTEMPTS = 3

/**
 * A save still running in one of the projects can hold a row the delete needs
 * while it waits for one the delete holds. Postgres then stops one of the two.
 * When it is this one, the savepoint gives its locks back, the save finishes,
 * and the delete runs again: by now the subscriptions are canceled, so giving
 * up would leave an organization that lost its plan.
 */
async function retryOnDeadlock<T>(
	tx: DbTransaction,
	run: (attempt: DbTransaction) => Promise<T>
): Promise<T> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			return await tx.transaction(run)
		} catch (error) {
			if (attempt === DEADLOCK_ATTEMPTS || !isDeadlock(error)) throw error
		}
	}
}

/** Drizzle wraps what the driver threw, and the code is on the inner error. */
function isDeadlock(error: unknown): boolean {
	const cause = error instanceof Error ? (error.cause ?? error) : error
	return (cause as { code?: unknown } | undefined)?.code === '40P01'
}
