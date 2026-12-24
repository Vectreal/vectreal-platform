import type { DbTransaction } from './client'

const DEADLOCK_ATTEMPTS = 3

/**
 * For deletes that take a project's content. A save still running in it can
 * hold a row the delete needs while it waits for one the delete holds.
 * Postgres then stops one of the two. When it is the delete, the savepoint
 * gives its locks back, the save finishes, and `run` starts again. It cannot
 * give back locks `tx` took before.
 */
export async function retryOnDeadlock<T>(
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
