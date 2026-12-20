import {
	deleteIntakeRow,
	deletePurgedIntakeLetters,
	findExistingIntakeIds,
	findIntakeByReference,
	selectPurgedIntakeLetters,
	selectPurgedIntakes,
	type IntakePurgeScope
} from './model-intake-repository.server'
import {
	deleteIntakeFolder,
	listIntakeFolderIds
} from './model-intake-storage.server'

/**
 * Removes one request: its whole folder first (photos and anything attached
 * from its link), then the row. A failed delete throws before the row goes,
 * so the next purge finds the request again and retries.
 */
async function deleteIntake(row: { id: string }) {
	await deleteIntakeFolder(row.id)
	await deleteIntakeRow(row.id)
}

/** A brand's deletion request quotes its reference code. */
export async function deleteIntakeByReference(
	referenceCode: string
): Promise<boolean> {
	const row = await findIntakeByReference(referenceCode)
	if (!row) return false
	await deleteIntake(row)
	return true
}

/**
 * Request folders in the bucket with no row. A row is always written before
 * anything is stored for it, so a folder without one is left over: most
 * often a file staff attached whose upload finished after the request was
 * deleted. Nothing else would ever find it.
 */
async function selectOrphanFolders(): Promise<string[]> {
	const ids = await listIntakeFolderIds()
	const existing = await findExistingIntakeIds(ids)
	return ids.filter((id) => !existing.has(id))
}

/**
 * What a purge in `scope` removes: the requests in it, the letters in it, and
 * folders whose request is gone. Due at `now`: requests past their
 * `deleteAfter`, letters past retention that no remaining request names.
 * Everything: every request, every letter, and every folder in the bucket,
 * since none keeps a request once the rows are gone.
 */
export async function selectPurge(scope: IntakePurgeScope) {
	const [requests, letters, orphans] = await Promise.all([
		selectPurgedIntakes(scope),
		selectPurgedIntakeLetters(scope),
		selectOrphanFolders()
	])
	return { requests, letters, orphans }
}

/**
 * Removes the requests in `scope` (each folder, then its row), then the
 * letters in it (their scans cascade), then folders whose request is gone, and
 * returns what went.
 */
export async function purgeIntakes(scope: IntakePurgeScope) {
	const requests = await selectPurgedIntakes(scope)
	for (const row of requests) {
		await deleteIntake(row)
	}
	const letters = await deletePurgedIntakeLetters(scope)
	const orphans = await selectOrphanFolders()
	for (const id of orphans) {
		await deleteIntakeFolder(id)
	}
	return { requests, letters, orphans }
}
