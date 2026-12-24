/**
 * The count behind the limit on saves that run at once. It is one row for the
 * whole database, which other spec files count in while this one runs. So it
 * runs in a transaction that is rolled back: they wait for it, and neither
 * sees the other's count.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at; see
 * `asset-reference-counting.integration.spec.ts`.
 */

import { expect, it, vi } from 'vitest'

import type { DbTransaction } from '../../app/db/client'

const current = vi.hoisted(() => ({ tx: null as unknown }))

vi.mock('../../app/db/client', async (importOriginal) => ({
	...(await importOriginal<object>()),
	getDbClient: () => current.tx
}))

const inTransaction = async (run: (tx: DbTransaction) => Promise<void>) => {
	const { getDbClient } = await vi.importActual<
		typeof import('../../app/db/client')
	>('../../app/db/client')
	const undone = new Error('undone')
	await getDbClient()
		.transaction(async (tx) => {
			current.tx = tx
			await run(tx)
			throw undone
		})
		.catch((error: unknown) => {
			if (error !== undone) throw error
		})
}

it('has as many places as it is given, and gets back each one that ends', async () => {
	const { sceneRuntimeLimits } = await import('../../app/db/schema')
	const guard =
		await import('../../app/lib/domain/scene/server/scene-action-guard.server')
	const start = () => guard.acquireHeavySceneActionToken(2)
	const end = () => guard.releaseHeavySceneActionToken()

	await inTransaction(async (tx) => {
		// Written, not deleted: a fresh database has no row, and deleting none
		// would hold nobody back.
		const empty = { key: 'heavy_scene_actions', inFlight: 0 }
		await tx
			.insert(sceneRuntimeLimits)
			.values(empty)
			.onConflictDoUpdate({ target: sceneRuntimeLimits.key, set: empty })

		expect([await start(), await start(), await start()]).toEqual([
			true,
			true,
			false
		])
		await end()
		expect([await start(), await start()]).toEqual([true, false])

		// Ending more than began opens no third place.
		await end()
		await end()
		await end()
		expect([await start(), await start(), await start()]).toEqual([
			true,
			true,
			false
		])
	})
})
