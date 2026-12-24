import { projectMembers } from '../../../db/schema/project/project-members'

import type { DbExecutor } from '../../../db/client'

/** Puts people on the list of a project, where they are not yet. */
export async function addPeople(
	tx: DbExecutor,
	project: { projectId: string; organizationId: string },
	userIds: Iterable<string>
): Promise<void> {
	const rows = [...userIds].map((userId) => ({ ...project, userId }))
	if (rows.length === 0) return
	await tx.insert(projectMembers).values(rows).onConflictDoNothing()
}
