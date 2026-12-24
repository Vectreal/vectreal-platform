import { asc, eq, inArray } from 'drizzle-orm'

import { orgSubscriptions } from '../../../db/schema/billing/subscriptions'
import { organizations } from '../../../db/schema/core/organizations'
import { assets } from '../../../db/schema/project/assets'
import { folders } from '../../../db/schema/project/folders'
import { projects } from '../../../db/schema/project/projects'
import { reportServerError } from '../../observability/report-server-error.server'
import {
	findSubscribedOrganizations,
	SubscriptionNotCanceledError
} from '../billing/stripe-subscription-sync.server'

import type { DbTransaction } from '../../../db/client'

/**
 * Holds these organizations still until the transaction ends: nobody leaves,
 * is removed or changes role. Take it before deciding anything from who is in
 * an organization.
 *
 * `no key update` leaves ordinary work alone: a save or an upload references
 * the organization and would wait on a full `update`. Ask for `update` only
 * when nothing may be added either, such as a first project. Not when there are
 * projects to delete: `deleteOrganizationRows` gets out of a deadlock by giving
 * its own locks back, and cannot give back yours.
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

/** Nothing was deleted, but a subscription had already been canceled for it. */
export class OrganizationNotDeletedError extends Error {
	constructor(cause: unknown) {
		super(
			'A subscription was already canceled, but nothing was deleted. Try again, or contact us if it keeps happening.',
			{ cause }
		)
		this.name = 'OrganizationNotDeletedError'
	}
}

/**
 * Deletes organizations with their projects, scenes and keys, inside the
 * caller's transaction. The second of two steps:
 *
 * 1. Check whatever can refuse, then `cancelOrganizationSubscriptions`,
 *    outside any transaction.
 * 2. In a transaction: `lockOrganizations`, check again, then this.
 *
 * The row that names a subscription goes with the organization. Deleted before
 * Stripe has stopped, a card is charged and nothing here knows for what. So
 * this refuses while one is not recorded as ended, such as one started between
 * the two steps.
 *
 * Returns the storage paths of the files that went. Pass them to
 * `deleteStorageObjects` once the transaction has committed, never inside it:
 * a rollback brings the rows back, not the files.
 *
 * @throws {SubscriptionNotCanceledError} already reported. Let it roll the
 * transaction back.
 */
export async function deleteOrganizationRows(
	tx: DbTransaction,
	organizationIds: readonly string[]
): Promise<string[]> {
	if (organizationIds.length === 0) return []

	return retryOnDeadlock(tx, (attempt) =>
		deleteWithContent(attempt, [...organizationIds])
	)
}

async function deleteWithContent(
	tx: DbTransaction,
	organizationIds: string[]
): Promise<string[]> {
	/*
	  From here nothing may be added: a project made after they are listed would
	  go with the organization, its files unnamed.
	*/
	await lockOrganizations(tx, organizationIds, 'update')

	// Held, so a webhook storing a new one waits, then fails loudly.
	await tx
		.select({ id: orgSubscriptions.id })
		.from(orgSubscriptions)
		.where(inArray(orgSubscriptions.organizationId, organizationIds))
		.for('update')
	const subscribed = await findSubscribedOrganizations(organizationIds, tx)
	if (subscribed.length > 0) {
		const error = new SubscriptionNotCanceledError()
		reportServerError(error, {
			properties: { organizationIds: subscribed.join(',') }
		})
		throw error
	}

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
