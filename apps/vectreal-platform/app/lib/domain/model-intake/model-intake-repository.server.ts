import { and, eq, gt, inArray, isNull, lte, notExists, or } from 'drizzle-orm'

import { getDbClient } from '../../../db/client'
import { modelIntakeLetters, modelIntakeSubmissions } from '../../../db/schema'

/*
  What the daily purge reads until the tables are dropped. The free-model form
  and the letters are gone; nothing writes these tables any more.
*/

/** Days a letter is kept after it was registered, as the privacy policy says. */
const LETTER_RETENTION_DAYS = 90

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

export async function selectExpiredIntakes(now: Date) {
	return getDbClient()
		.select({
			id: modelIntakeSubmissions.id,
			referenceCode: modelIntakeSubmissions.referenceCode,
			photoPaths: modelIntakeSubmissions.photoPaths
		})
		.from(modelIntakeSubmissions)
		.where(lte(modelIntakeSubmissions.deleteAfter, now))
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

export async function selectExpiredIntakeLetters(now: Date) {
	return getDbClient()
		.select({ code: modelIntakeLetters.code })
		.from(modelIntakeLetters)
		.where(isExpiredIntakeLetter(now))
}

/**
 * Deletes by the rule rather than by a list read earlier, so a request that
 * names a letter while the purge runs keeps it.
 */
export async function deleteExpiredIntakeLetters(now: Date) {
	return getDbClient()
		.delete(modelIntakeLetters)
		.where(isExpiredIntakeLetter(now))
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
