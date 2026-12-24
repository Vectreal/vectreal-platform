/**
 * The studio finishes this device keeps: one per key, the least recently
 * used dropped past the limits, and never a reason for a save or publish to
 * fail. IndexedDB is stood in for by a map behind `idb`'s `openDB`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { finishesToEvict } from './studio-finish-cache'

type Cache = typeof import('./studio-finish-cache')
// The tab keeps one connection, so each test opens the cache afresh.
let readCachedFinish: Cache['readCachedFinish']
let writeCachedFinish: Cache['writeCachedFinish']
let STUDIO_FINISH_CACHE_LIMITS: Cache['STUDIO_FINISH_CACHE_LIMITS']

const store = vi.hoisted(() => ({
	stores: new Map<string, Map<string, Record<string, unknown>>>(),
	filePuts: 0,
	failing: false,
	opens: 0,
	/** Another tab holds an older version open, so the upgrade waits. */
	blockedByOlderTab: false,
	/** Closes that tab: the upgrade waiting on it lands. */
	closeOlderTab: () => {}
}))
const tableOf = (name: string) => {
	if (!store.stores.has(name)) store.stores.set(name, new Map())
	return store.stores.get(name)!
}
/** The keys whose file is kept. */
const kept = () => tableOf('files')

vi.mock('idb', () => ({
	openDB: async (
		_name: string,
		_version: number,
		{ blocked }: { blocked?: () => void }
	) => {
		store.opens += 1
		if (store.failing) throw new Error('storage blocked')
		const db = {
			get: async (name: string, key: string) => tableOf(name).get(key),
			put: async (name: string, row: { key: string }) => {
				if (name === 'files') store.filePuts += 1
				tableOf(name).set(row.key, row)
			},
			getAll: async (name: string) => [...tableOf(name).values()],
			delete: async (name: string, key: string) => {
				tableOf(name).delete(key)
			}
		}
		if (store.blockedByOlderTab) {
			blocked?.()
			// As idb does while it waits: it settles only once that tab closes.
			return new Promise((resolve) => (store.closeOlderTab = () => resolve(db)))
		}
		return db
	}
}))

const reports = { occlusion: { baked: ['body'], skipped: [] } }
const finish = (bytes = 8, signature = 'read') => ({
	reports,
	file: new Uint8Array(bytes).fill(7).buffer,
	finishInput: { signature, occlusion: true, lights: false }
})

beforeEach(async () => {
	store.stores.clear()
	store.filePuts = 0
	store.opens = 0
	store.failing = false
	store.blockedByOlderTab = false
	vi.resetModules()
	;({ readCachedFinish, writeCachedFinish, STUDIO_FINISH_CACHE_LIMITS } =
		await import('./studio-finish-cache'))
})

describe('the finish this device keeps', () => {
	it('reads back what was written under the key', async () => {
		await writeCachedFinish('s1', finish())

		const kept = await readCachedFinish('s1')

		expect(kept?.reports).toEqual(reports)
		expect(kept?.finishInput).toEqual(finish().finishInput)
		expect(new Uint8Array(kept!.file)).toEqual(new Uint8Array(8).fill(7))
	})

	it('keeps one per key, the newest', async () => {
		await writeCachedFinish('s1', finish(8, 'old'))
		await writeCachedFinish('s1', finish(8, 'new'))

		expect(kept().size).toBe(1)
		expect((await readCachedFinish('s1'))?.finishInput.signature).toBe('new')
	})

	it('marks a finish used without writing its file again', async () => {
		await writeCachedFinish('s1', finish())
		const puts = store.filePuts

		await readCachedFinish('s1')

		expect(store.filePuts).toBe(puts)
	})

	it('has nothing for a key it never kept one under', async () => {
		expect(await readCachedFinish('s2')).toBeNull()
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

	it('reads as nothing, and writes nothing, while a tab from before holds the old cache', async () => {
		store.blockedByOlderTab = true

		expect(await readCachedFinish('s1')).toBeNull()
		// Every call after the first fails as fast, rather than queueing.
		expect(await writeCachedFinish('s1', finish())).toBe(false)
		expect(await readCachedFinish('s1')).toBeNull()
		expect(store.opens).toBe(1)

		// The upgrade lands a moment after that tab closes.
		store.closeOlderTab()
		await new Promise((resolve) => setTimeout(resolve))

		expect(await writeCachedFinish('s1', finish())).toBe(true)
		expect(await readCachedFinish('s1')).not.toBeNull()
	})

	it('opens the cache once, for every read and write', async () => {
		await writeCachedFinish('s1', finish())
		await readCachedFinish('s1')

		expect(store.opens).toBe(1)
	})

	it('reads as nothing, and writes nothing, when storage is blocked', async () => {
		store.failing = true

		expect(await readCachedFinish('s1')).toBeNull()
		expect(await writeCachedFinish('s1', finish())).toBe(false)
	})
})

describe('which finishes go', () => {
	const limits = { rows: 2, bytes: 100 }

	it('goes least recently used first past the row limit', () => {
		expect(
			finishesToEvict(
				[
					{ key: 'a', bytes: 1, usedAt: 1 },
					{ key: 'b', bytes: 1, usedAt: 3 },
					{ key: 'c', bytes: 1, usedAt: 2 }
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
					{ key: 'old', bytes: 60, usedAt: 9 },
					{ key: 'new', bytes: 60, usedAt: 1 }
				],
				'new',
				limits
			)
		).toEqual(['old'])
	})

	it('drops the one just written when it alone is over the byte limit', () => {
		expect(
			finishesToEvict([{ key: 'big', bytes: 101, usedAt: 1 }], 'big', limits)
		).toEqual(['big'])
	})
})
