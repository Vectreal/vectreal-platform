import { and, eq, sql } from 'drizzle-orm'

import { sceneSettings } from '../../../../db/schema'
import { columnBackedSceneSettings } from '../scene-settings-comparison'
import {
	getHotspotsBySceneSettingsId,
	replaceHotspots,
	rowToSceneSettings,
	type SceneSettingsTransaction
} from './scene-settings-repository.server'

import type { SceneSettings } from '@vctrl/core'

/** A normalized scene as the conversion reads it. */
export interface NormalizedScene {
	settingsId: string
	sceneId: string
	/** The save the plan was made from; the write refuses any later one. */
	updatedAt: Date
	settings: SceneSettings
}

/** Every scene whose settings turn normalization on, ordered for diffing. */
export async function readNormalizedScenes(
	tx: SceneSettingsTransaction,
	sceneId: string | null
): Promise<NormalizedScene[]> {
	const rows = await tx
		.select()
		.from(sceneSettings)
		.where(
			and(
				sql`${sceneSettings.normalization} ->> 'enabled' = 'true'`,
				sceneId ? eq(sceneSettings.sceneId, sceneId) : undefined
			)
		)
		.orderBy(sceneSettings.sceneId)

	return Promise.all(
		rows.map(async (row) => ({
			settingsId: row.id,
			sceneId: row.sceneId,
			updatedAt: row.updatedAt,
			settings: rowToSceneSettings(
				row,
				await getHotspotsBySceneSettingsId(tx, row.id)
			)
		}))
	)
}

/**
 * Writes one scene's converted settings: its row and its hotspots together,
 * `normalization` cleared, and `updated_at` moved on, which is what the
 * manifest's ETag is keyed on, so no browser keeps the scaled manifest.
 *
 * Refuses, returning false, a scene saved since it was planned: the author's
 * newer save holds positions the plan never saw. The row is locked for the
 * transaction, so no save lands between the check and the write.
 */
export async function applyRealSize(
	tx: SceneSettingsTransaction,
	scene: Pick<NormalizedScene, 'settingsId' | 'updatedAt'>,
	settings: SceneSettings
): Promise<boolean> {
	const [current] = await tx
		.select({ updatedAt: sceneSettings.updatedAt })
		.from(sceneSettings)
		.where(eq(sceneSettings.id, scene.settingsId))
		.for('update')
	if (current?.updatedAt.getTime() !== scene.updatedAt.getTime()) return false

	await tx
		.update(sceneSettings)
		.set({
			...columnBackedSceneSettings(settings),
			normalization: null,
			updatedAt: new Date()
		})
		.where(eq(sceneSettings.id, scene.settingsId))
	await replaceHotspots(tx, scene.settingsId, settings.hotspots ?? [])
	return true
}
