/**
 * The studio finish this device keeps: one per scene, the least recently
 * used dropped past the limits, and never a reason for a save or publish to
 * fail. IndexedDB is stood in for by a map behind `idb`'s `openDB`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	deleteCachedFinish,
	finishesToEvict,
	readCachedFinish,
	STUDIO_FINISH_CACHE_LIMITS,
	writeCachedFinish
} from './studio-finish-cache'

const store = vi.hoisted(() => ({
	stores: new Map<string, Map<string, Record<string, unknown>>>(),
	filePuts: 0,
	failing: false
}))
const tableOf = (name: string) => {
	if (!store.stores.has(name)) store.stores.set(name, new Map())
	return store.stores.get(name)!
}
/** The scenes whose file is kept. */
const kept = () => tableOf('files')

vi.mock('idb', () => ({
	openDB: async () => {
		if (store.failing) throw new Error('storage blocked')
		return {
			get: async (name: string, key: string) => tableOf(name).get(key),
			put: async (name: string, row: { sceneId: string }) => {
				if (name === 'files') store.filePuts += 1
				tableOf(name).set(row.sceneId, row)
			},
			getAll: async (name: string) => [...tableOf(name).values()],
			delete: async (name: string, key: string) => {
				tableOf(name).delete(key)
			}
		}
	}
}))

const reports = { occlusion: { baked: ['body'], skipped: [] } }
const finish = (bytes = 8, source = 'source-1') => ({
	source,
	reports,
	file: new Uint8Array(bytes).fill(7).buffer
})

beforeEach(() => {
	store.stores.clear()
	store.filePuts = 0
	store.failing = false
})

describe('the finish this device keeps', () => {
	it('reads back what was written for the scene', async () => {
		await writeCachedFinish('s1', finish())

		const kept = await readCachedFinish('s1')

		expect(kept?.source).toBe('source-1')
		expect(kept?.reports).toEqual(reports)
		expect(new Uint8Array(kept!.file)).toEqual(new Uint8Array(8).fill(7))
	})

	it('reads back what its bakes read, so a later edit can keep it', async () => {
		const finishInput = { signature: 'read', occlusion: true, lights: false }
		await writeCachedFinish('s1', { ...finish(), finishInput })

		expect((await readCachedFinish('s1'))?.finishInput).toEqual(finishInput)
	})

	it('keeps one per scene, the newest', async () => {
		await writeCachedFinish('s1', finish(8, 'old'))
		await writeCachedFinish('s1', finish(8, 'new'))

		expect(kept().size).toBe(1)
		expect((await readCachedFinish('s1'))?.source).toBe('new')
	})

	it('marks a finish used without writing its file again', async () => {
		await writeCachedFinish('s1', finish())
		const puts = store.filePuts

		await readCachedFinish('s1')

		expect(store.filePuts).toBe(puts)
	})

	it('has nothing for a scene it never kept one for', async () => {
		expect(await readCachedFinish('s2')).toBeNull()
	})

	it('drops a scene on request', async () => {
		await writeCachedFinish('s1', finish())
		await deleteCachedFinish('s1')

		expect(await readCachedFinish('s1')).toBeNull()
	})

	it('drops the least recently used past the row limit', async () => {
		const now = vi.spyOn(Date, 'now')
		for (let i = 0; i < STUDIO_FINISH_CACHE_LIMITS.rows; i++) {
			now.mockReturnValue(1000 + i)
			await writeCachedFinish(`s${i}`, finish())
		}
		// Reading s0 makes it recent, so s1 is the one that goes next.
		now.mockReturnValue(5000)
		await readCachedFinish('s0')
		now.mockReturnValue(6000)
		await writeCachedFinish('s-new', finish())
		now.mockRestore()

		expect(kept().size).toBe(STUDIO_FINISH_CACHE_LIMITS.rows)
		expect(kept().has('s0')).toBe(true)
		expect(kept().has('s1')).toBe(false)
		expect(kept().has('s-new')).toBe(true)
	})

	it('says a finish over the byte limit on its own was not kept', async () => {
		const limits = STUDIO_FINISH_CACHE_LIMITS as { bytes: number }
		const bytes = limits.bytes
		limits.bytes = 4
		try {
			expect(await writeCachedFinish('s1', finish(8))).toBe(false)
			expect(kept().has('s1')).toBe(false)
		} finally {
			limits.bytes = bytes
		}
	})

	it('reads as nothing, and writes nothing, when storage is blocked', async () => {
		store.failing = true

		expect(await readCachedFinish('s1')).toBeNull()
		expect(await writeCachedFinish('s1', finish())).toBe(false)
		await expect(deleteCachedFinish('s1')).resolves.toBeUndefined()
	})
})

describe('which finishes go', () => {
	const limits = { rows: 2, bytes: 100 }

	it('goes least recently used first past the row limit', () => {
		expect(
			finishesToEvict(
				[
					{ sceneId: 'a', bytes: 1, usedAt: 1 },
					{ sceneId: 'b', bytes: 1, usedAt: 3 },
					{ sceneId: 'c', bytes: 1, usedAt: 2 }
				],
				'b',
				limits
			)
		).toEqual(['a'])
	})

	it('goes past the byte limit, keeping the one just written', () => {
		expect(
			finishesToEvict(
				[
					{ sceneId: 'old', bytes: 60, usedAt: 9 },
					{ sceneId: 'new', bytes: 60, usedAt: 1 }
				],
				'new',
				limits
			)
		).toEqual(['old'])
	})

	it('drops the one just written when it alone is over the byte limit', () => {
		expect(
			finishesToEvict(
				[{ sceneId: 'big', bytes: 101, usedAt: 1 }],
				'big',
				limits
			)
		).toEqual(['big'])
	})
})
