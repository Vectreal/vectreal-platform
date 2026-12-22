import { asc, eq, inArray } from 'drizzle-orm'

import { organizations } from '../../../db/schema/core/organizations'
import { assets } from '../../../db/schema/project/assets'
import { folders } from '../../../db/schema/project/folders'
import { projects } from '../../../db/schema/project/projects'
import { cancelOrganizationSubscriptions } from '../billing/stripe-subscription-sync.server'

import type { DbTransaction } from '../../../db/client'

/**
 * Holds these organizations still until the transaction ends: nobody joins,
 * leaves or changes role, and no project is added. Take it before deciding
 * anything from who is in an organization or what it holds, and before any
 * other lock: whoever adds something to an organization waits here holding
 * what they already locked.
 *
 * Always in id order, so two callers with overlapping lists cannot wait for
 * each other.
 */
export async function lockOrganizations(
	tx: DbTransaction,
	organizationIds: readonly string[]
): Promise<void> {
	if (organizationIds.length === 0) return

	await tx
		.select({ id: organizations.id })
		.from(organizations)
		.where(inArray(organizations.id, [...organizationIds]))
		.orderBy(asc(organizations.id))
		.for('update')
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
 * roll the transaction back. A retry skips what is already canceled.
 */
export async function endOrganizations(
	tx: DbTransaction,
	organizationIds: readonly string[]
): Promise<string[]> {
	if (organizationIds.length === 0) return []

	const ids = [...organizationIds]
	await lockOrganizations(tx, ids)
	await cancelOrganizationSubscriptions(tx, ids)

	// Read before the delete: the cascade takes the rows that name the files.
	const files = await tx
		.select({ filePath: assets.filePath })
		.from(assets)
		.innerJoin(folders, eq(folders.id, assets.folderId))
		.innerJoin(projects, eq(projects.id, folders.projectId))
		.where(inArray(projects.organizationId, ids))

	await tx.delete(organizations).where(inArray(organizations.id, ids))

	return files.map(({ filePath }) => filePath)
}
