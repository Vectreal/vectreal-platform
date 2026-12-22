import { eq } from 'drizzle-orm'

import { projects } from '../../../db/schema/project/projects'

import type { DbTransaction } from '../../../db/client'

/**
 * Holds the project's row until `tx` ends, so only one transaction at a time
 * can look for something the project has one of and create it when missing.
 * Look again after taking it: another transaction may have just created it.
 *
 * `no key update` rather than `update`: rows that reference the project take a
 * key share on it, and every scene and folder insert would wait otherwise.
 */
export async function lockProject(
	tx: DbTransaction,
	projectId: string
): Promise<void> {
	await tx
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.id, projectId))
		.for('no key update')
}
