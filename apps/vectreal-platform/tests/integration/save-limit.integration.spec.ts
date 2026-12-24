/**
 * The limit on saves that run at once. Its places are rows for the whole
 * database, which other spec files take while this one runs. So it runs in a
 * transaction that is rolled back: they wait for it, and neither sees what the
 * other took.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at; see
 * `asset-reference-counting.integration.spec.ts`.
 */

import { inArray, sql } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'

import type { DbTransaction } from '../../app/db/client'

type Guard =
	typeof import('../../app/lib/domain/scene/server/scene-action-guard.server')
type Token = Parameters<Guard['releaseHeavySceneActionToken']>[0]

const PLACES = ['heavy_scene_actions:1', 'heavy_scene_actions:2']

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

describe('the places for saves that run at once', () => {
	/** Runs with both places free, and the clock of the places to turn. */
	const withPlaces = async (
		run: (places: {
			start: () => ReturnType<Guard['acquireHeavySceneActionToken']>
			end: Guard['releaseHeavySceneActionToken']
			pass: (seconds: number) => Promise<unknown>
		}) => Promise<void>
	) => {
		const { sceneRuntimeLimits } = await import('../../app/db/schema')
		const guard: Guard =
			await import('../../app/lib/domain/scene/server/scene-action-guard.server')

		await inTransaction(async (tx) => {
			// Written, not deleted: a fresh database has no rows, and deleting none
			// would hold nobody back.
			for (const key of PLACES) {
				await tx
					.insert(sceneRuntimeLimits)
					.values({ key, inFlight: 0 })
					.onConflictDoUpdate({
						target: sceneRuntimeLimits.key,
						set: { inFlight: 0 }
					})
			}
			await run({
				start: () => guard.acquireHeavySceneActionToken(PLACES.length),
				end: guard.releaseHeavySceneActionToken,
				pass: (seconds) =>
					tx
						.update(sceneRuntimeLimits)
						.set({
							updatedAt: sql`${sceneRuntimeLimits.updatedAt} - ${seconds} * interval '1 second'`
						})
						.where(inArray(sceneRuntimeLimits.key, PLACES))
			})
		})
	}

	it('are as many as given, and each is free again once its save ends', () =>
		withPlaces(async ({ start, end }) => {
			const [first, second] = [await start(), await start()]
			expect([first?.place, second?.place]).toEqual(PLACES)
			expect(await start()).toBeNull()

			await end(first as Token)
			expect((await start())?.place).toBe(first?.place)
			expect(await start()).toBeNull()
		}))

	it('are free again a minute after a server stopped in the middle', () =>
		withPlaces(async ({ start, pass }) => {
			await start()
			await start()

			await pass(55)
			expect(await start()).toBeNull()

			await pass(6)
			expect([(await start())?.place, (await start())?.place]).toEqual(PLACES)
			expect(await start()).toBeNull()
		}))

	it('stay with who has them now when a save ends late', () =>
		withPlaces(async ({ start, end, pass }) => {
			const late = (await start()) as Token
			await pass(61)
			await start()
			await start()

			await end(late)
			expect(await start()).toBeNull()
		}))
})
