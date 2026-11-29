import { openDB } from 'idb'

import type { SavedStudioFinish } from '../domain/scene/studio-finish'

/**
 * The studio finish kept on this device, one per scene.
 *
 * A finish is the working copy with its bakes drawn in and no codec applied.
 * It can always be drawn again from the draft, so it is never uploaded: it
 * stays here, where it lets the next publish of the same scene skip the bake.
 * Another device, cleared site data or the browser's own eviction leaves no
 * row, and publish then bakes as it does the first time.
 *
 * `source` is what the server describes the saved scene as
 * (`describeFinishSource`: its model and its bakes), so a row is used only
 * while the saved scene is still what the finish was drawn from.
 */
export interface CachedStudioFinish {
	source: string
	reports: SavedStudioFinish['reports']
	file: ArrayBuffer
}

interface FinishRow {
	sceneId: string
	source: string
	reports: SavedStudioFinish['reports']
	/** A Blob, so reading a row does not copy the file until it is used. */
	blob: Blob
	bytes: number
	usedAt: number
}

/** How much the cache keeps before the least recently used finish goes. */
export const STUDIO_FINISH_CACHE_LIMITS = {
	rows: 8,
	bytes: 400 * 1024 * 1024
} as const

const DB_NAME = 'vectreal-studio-finish'
const STORE_NAME = 'finishes'

const openFinishDB = () =>
	openDB(DB_NAME, 1, {
		upgrade(db) {
			db.createObjectStore(STORE_NAME, { keyPath: 'sceneId' })
		}
	})

/**
 * The scenes whose rows go so the rest fit the limits, least recently used
 * first. The row just written stays unless it alone is over the byte limit.
 */
export function finishesToEvict(
	rows: readonly Pick<FinishRow, 'sceneId' | 'bytes' | 'usedAt'>[],
	keep: string,
	limits: { rows: number; bytes: number } = STUDIO_FINISH_CACHE_LIMITS
): string[] {
	const byRecency = [...rows].sort((a, b) => b.usedAt - a.usedAt)
	let count = 0
	let bytes = 0
	const evicted: string[] = []
	for (const row of [
		...byRecency.filter((each) => each.sceneId === keep),
		...byRecency.filter((each) => each.sceneId !== keep)
	]) {
		if (count + 1 > limits.rows || bytes + row.bytes > limits.bytes) {
			evicted.push(row.sceneId)
			continue
		}
		count += 1
		bytes += row.bytes
	}
	return evicted
}

/*
  Every call is best effort: storage that is blocked, full or gone reads as no
  finish, and a write that fails leaves publish to bake again. Neither may
  fail a save or a publish.
*/

/** The finish kept for `sceneId`, marked as just used; null without one. */
export async function readCachedFinish(
	sceneId: string
): Promise<CachedStudioFinish | null> {
	try {
		const db = await openFinishDB()
		const row = (await db.get(STORE_NAME, sceneId)) as FinishRow | undefined
		if (!row) return null
		await db.put(STORE_NAME, { ...row, usedAt: Date.now() })
		return {
			source: row.source,
			reports: row.reports,
			file: await row.blob.arrayBuffer()
		}
	} catch {
		return null
	}
}

/** Keeps `finish` as the scene's, replacing any it had, within the limits. */
export async function writeCachedFinish(
	sceneId: string,
	finish: CachedStudioFinish
): Promise<boolean> {
	try {
		const db = await openFinishDB()
		const row: FinishRow = {
			sceneId,
			source: finish.source,
			reports: finish.reports,
			blob: new Blob([finish.file], { type: 'model/gltf-binary' }),
			bytes: finish.file.byteLength,
			usedAt: Date.now()
		}
		await db.put(STORE_NAME, row)
		const rows = (await db.getAll(STORE_NAME)) as FinishRow[]
		const evicted = finishesToEvict(rows, sceneId)
		await Promise.all(evicted.map((id) => db.delete(STORE_NAME, id)))
		return !evicted.includes(sceneId)
	} catch {
		return false
	}
}

/** Drops the scene's finish, as when it no longer matches the saved scene. */
export async function deleteCachedFinish(sceneId: string): Promise<void> {
	try {
		const db = await openFinishDB()
		await db.delete(STORE_NAME, sceneId)
	} catch {
		// Nothing to undo: a row left behind is never used while it mismatches.
	}
}
