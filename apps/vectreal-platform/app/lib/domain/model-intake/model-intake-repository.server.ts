import { and, eq, gt, inArray, isNull, lte, notExists, or } from 'drizzle-orm'

import { getDbClient } from '../../../db/client'
import { modelIntakeLetters, modelIntakeSubmissions } from '../../../db/schema'

/*
  What the daily purge reads until the tables are dropped. The free-model form
  and the letters are gone; nothing writes these tables any more.
*/

/** Days a letter is kept after it was registered, as the privacy policy says. */
const LETTER_RETENTION_DAYS = 90

/**
 * What a purge removes: what is due at `now` (the daily run), or everything,
 * once, before the tables are dropped.
 */
export type IntakePurgeScope = { kind: 'due'; now: Date } | { kind: 'all' }

export async function findIntakeByReference(referenceCode: string) {
	const [row] = await getDbClient()
		.select({
			id: modelIntakeSubmissions.id,
			photoPaths: modelIntakeSubmissions.photoPaths
		})
		.from(modelIntakeSubmissions)
		.where(eq(modelIntakeSubmissions.referenceCode, referenceCode))
	return row ?? null
}

/** The requests in `scope`: past their `deleteAfter`, or every one, a booked pilot's included. */
export async function selectPurgedIntakes(scope: IntakePurgeScope) {
	return getDbClient()
		.select({
			id: modelIntakeSubmissions.id,
			referenceCode: modelIntakeSubmissions.referenceCode,
			photoPaths: modelIntakeSubmissions.photoPaths
		})
		.from(modelIntakeSubmissions)
		.where(
			scope.kind === 'all'
				? undefined
				: lte(modelIntakeSubmissions.deleteAfter, scope.now)
		)
}

/**
 * A letter registered longer ago than the retention period that no request
 * kept past `now` names. A request keeps its letter for as long as the request
 * is kept, a booked pilot's included; a request due at `now` does not, so the
 * letter goes in the same purge. Its scans go with it (`on delete cascade`).
 */
function isExpiredIntakeLetter(now: Date) {
	const registeredBefore = new Date(
		now.getTime() - LETTER_RETENTION_DAYS * 86_400_000
	)
	const keptRequest = getDbClient()
		.select({ id: modelIntakeSubmissions.id })
		.from(modelIntakeSubmissions)
		.where(
			and(
				eq(modelIntakeSubmissions.letterCode, modelIntakeLetters.code),
				or(
					isNull(modelIntakeSubmissions.deleteAfter),
					gt(modelIntakeSubmissions.deleteAfter, now)
				)
			)
		)
	return and(
		lte(modelIntakeLetters.createdAt, registeredBefore),
		notExists(keptRequest)
	)
}

/** The letters in `scope`: past retention and named by no kept request, or every one. */
function isPurgedIntakeLetter(scope: IntakePurgeScope) {
	return scope.kind === 'all' ? undefined : isExpiredIntakeLetter(scope.now)
}

export async function selectPurgedIntakeLetters(scope: IntakePurgeScope) {
	return getDbClient()
		.select({ code: modelIntakeLetters.code })
		.from(modelIntakeLetters)
		.where(isPurgedIntakeLetter(scope))
}

/**
 * Deletes by the rule rather than by a list read earlier, so a request that
 * names a letter while the purge runs keeps it.
 */
export async function deletePurgedIntakeLetters(scope: IntakePurgeScope) {
	return getDbClient()
		.delete(modelIntakeLetters)
		.where(isPurgedIntakeLetter(scope))
		.returning({ code: modelIntakeLetters.code })
}

/** Which of these request ids still have a row. */
export async function findExistingIntakeIds(
	ids: string[]
): Promise<Set<string>> {
	if (ids.length === 0) return new Set()
	const rows = await getDbClient()
		.select({ id: modelIntakeSubmissions.id })
		.from(modelIntakeSubmissions)
		.where(inArray(modelIntakeSubmissions.id, ids))
	return new Set(rows.map((row) => row.id))
}

export async function deleteIntakeRow(id: string): Promise<void> {
	await getDbClient()
		.delete(modelIntakeSubmissions)
		.where(eq(modelIntakeSubmissions.id, id))
}
