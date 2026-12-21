import { openDB, type IDBPDatabase } from 'idb'

import type { StudioFinishInput } from '../../workers/publish-export.worker.types'
import type { SavedStudioFinish } from '../domain/scene/studio-finish'

/**
 * The studio finishes kept on this device.
 *
 * A finish is the working copy with its bakes drawn in and no codec applied.
 * It can always be drawn again from the model, so it is never uploaded: it
 * stays here, where it lets the next preview or publish skip the bake.
 * Another device, cleared site data or the browser's own eviction leaves no
 * row, and the finish is then drawn as it is the first time.
 *
 * A row is kept under what its bakes read (`keptFinishKey`): the model as
 * the bakes see it and the bakes asked for. A finish is found again whenever
 * the model and lighting on screen would bake the same thing, saved or not,
 * in whichever scene.
 */
export interface CachedStudioFinish {
	reports: SavedStudioFinish['reports']
	file: ArrayBuffer
	/** What its bakes read, so it can be written onto the model as it is now. */
	finishInput: StudioFinishInput
}

/** The finish itself, read only when it is used. */
interface FinishFile {
	key: string
	reports: SavedStudioFinish['reports']
	blob: Blob
	finishInput: StudioFinishInput
}

/**
 * When a finish was last used and how big it is, apart from its file, so
 * marking it used and choosing what to evict never rewrite or load the file.
 */
interface FinishUsage {
	key: string
	bytes: number
	usedAt: number
}

/** How much the cache keeps before the least recently used finish goes. */
export const STUDIO_FINISH_CACHE_LIMITS = {
	rows: 8,
	bytes: 400 * 1024 * 1024
} as const

const DB_NAME = 'vectreal-studio-finish'
const FILES = 'files'
const USAGE = 'usage'

/*
  Version 1 kept one finish per scene, under the saved scene's description.
  Those rows cannot be found by what their bakes read, so they go: each is
  drawn again the next time it is asked for.

  An upgrade waits for every other tab's connection to close, and idb's
  promise never settles while it waits. A tab still open from before would
  hold this one's reads and writes forever, so a blocked open fails instead,
  read as no finish, and a connection steps aside for a newer version. Each
  call closes its own connection, so none outlives its read or write.
*/
function openFinishDB() {
	return new Promise<IDBPDatabase>((resolve, reject) => {
		let blocked = false
		openDB(DB_NAME, 2, {
			upgrade(db) {
				for (const name of [FILES, USAGE]) {
					if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name)
					db.createObjectStore(name, { keyPath: 'key' })
				}
			},
			blocked() {
				blocked = true
				reject(new Error('Another tab holds an older studio finish cache'))
			},
			blocking(_current, _next, event) {
				;(event.target as IDBDatabase).close()
			}
		}).then((db) => (blocked ? db.close() : resolve(db)), reject)
	})
}

/**
 * The keys whose rows go so the rest fit the limits, least recently used
 * first. The row just written stays unless it alone is over the byte limit.
 */
export function finishesToEvict(
	rows: readonly FinishUsage[],
	keep: string,
	limits: { rows: number; bytes: number } = STUDIO_FINISH_CACHE_LIMITS
): string[] {
	const byRecency = [...rows].sort((a, b) => b.usedAt - a.usedAt)
	let count = 0
	let bytes = 0
	const evicted: string[] = []
	for (const row of [
		...byRecency.filter((each) => each.key === keep),
		...byRecency.filter((each) => each.key !== keep)
	]) {
		if (count + 1 > limits.rows || bytes + row.bytes > limits.bytes) {
			evicted.push(row.key)
			continue
		}
		count += 1
		bytes += row.bytes
	}
	return evicted
}

/*
  Every call is best effort: storage that is blocked, full or gone reads as no
  finish, and a write that fails leaves the next publish to bake again.
  Neither may fail a save or a publish.
*/

/** The finish kept under `key`, marked as just used; null without one. */
export async function readCachedFinish(
	key: string
): Promise<CachedStudioFinish | null> {
	try {
		return await withFinishDB(async (db) => {
			const row = (await db.get(FILES, key)) as FinishFile | undefined
			if (!row) return null
			const usage = (await db.get(USAGE, key)) as FinishUsage | undefined
			await db.put(USAGE, {
				key,
				bytes: usage?.bytes ?? row.blob.size,
				usedAt: Date.now()
			} satisfies FinishUsage)
			return {
				reports: row.reports,
				file: await row.blob.arrayBuffer(),
				finishInput: row.finishInput
			}
		})
	} catch {
		return null
	}
}

/** Keeps `finish` under `key`, replacing any kept there, within the limits. */
export async function writeCachedFinish(
	key: string,
	finish: CachedStudioFinish
): Promise<boolean> {
	try {
		return await withFinishDB(async (db) => {
			const bytes = finish.file.byteLength
			const usage = (await db.getAll(USAGE)) as FinishUsage[]
			const next: FinishUsage = { key, bytes, usedAt: Date.now() }
			const evicted = finishesToEvict(
				[...usage.filter((each) => each.key !== key), next],
				key
			)
			await Promise.all(
				evicted.map((each) =>
					Promise.all([db.delete(FILES, each), db.delete(USAGE, each)])
				)
			)
			if (evicted.includes(key)) return false
			await db.put(FILES, {
				key,
				reports: finish.reports,
				finishInput: finish.finishInput,
				blob: new Blob([finish.file], { type: 'model/gltf-binary' })
			} satisfies FinishFile)
			await db.put(USAGE, next)
			return true
		})
	} catch {
		return false
	}
}

/** Runs `task` on a connection of its own, closed once it is done. */
async function withFinishDB<T>(task: (db: IDBPDatabase) => Promise<T>) {
	const db = await openFinishDB()
	try {
		return await task(db)
	} finally {
		db.close()
	}
}
