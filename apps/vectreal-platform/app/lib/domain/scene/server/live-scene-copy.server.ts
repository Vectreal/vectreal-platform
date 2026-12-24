/**
 * Who sees a save. A published scene shows its visitors a live copy when it
 * has one, and the saved scene otherwise. This module decides when a copy is
 * taken; `getPublicationCopy` and `getLiveSceneSettings` read it.
 *
 * Every write to a stored scene's settings, markers, name, description or
 * thumbnail calls `keepLiveVersion` first, under the scene's lock. A publish
 * drops the copy: visitors then see the saved scene, which is what was just
 * published, until the next private save takes a new one.
 */

import { eq } from 'drizzle-orm'

import {
	scenePublished,
	scenePublishedAssets,
	scenes,
	sceneStats
} from '../../../../db/schema'
import { isServerSwitchOn } from '../../../server-switches.server'
import { selectEmbedServableAssets } from '../embed-asset-policy'
import {
	getHotspotsBySceneSettingsId,
	getSceneSettingsWithAssetsRow,
	rowToSceneSettings,
	type SceneSettingsTransaction
} from './scene-settings-repository.server'

import type { LiveSceneCopy } from '../live-scene-copy'
import type { SceneSettings } from '@vctrl/core'

/**
 * Whether saves of the scene stay private until it is published.
 *
 * A scene that already has a copy keeps saving privately when the setting is
 * turned off: its saved changes would otherwise go live with the next save.
 */
export async function savesArePrivate(
	tx: SceneSettingsTransaction,
	sceneId: string
): Promise<boolean> {
	if (isServerSwitchOn('PRIVATE_SAVES_ENABLED')) return true

	const [publication] = await tx
		.select({ copy: scenePublished.liveCopy })
		.from(scenePublished)
		.where(eq(scenePublished.sceneId, sceneId))
	return Boolean(publication?.copy)
}

/**
 * Call before writing to a stored scene, under its lock. When the write is to
 * stay private and the published scene has no copy yet, takes one of what
 * visitors see at this moment. Answers whether the write stays private.
 *
 * `promised` is true when the page told the person so. It is kept whatever
 * this server's setting says, because servers restart one after another when
 * the setting changes.
 */
export async function keepLiveVersion(
	tx: SceneSettingsTransaction,
	sceneId: string,
	{ promised = false }: { promised?: boolean } = {}
): Promise<boolean> {
	if (!promised && !(await savesArePrivate(tx, sceneId))) return false

	const [publication] = await tx
		.select({ copy: scenePublished.liveCopy })
		.from(scenePublished)
		.where(eq(scenePublished.sceneId, sceneId))
	if (publication && !publication.copy) await takeLiveCopy(tx, sceneId)
	return true
}

/** Stores the saved scene, as `tx` sees it, as what visitors keep getting. */
async function takeLiveCopy(
	tx: SceneSettingsTransaction,
	sceneId: string
): Promise<void> {
	const [scene] = await tx
		.select({
			name: scenes.name,
			description: scenes.description,
			thumbnailUrl: scenes.thumbnailUrl
		})
		.from(scenes)
		.where(eq(scenes.id, sceneId))
	const [stats] = await tx
		.select({ optimizationSettings: sceneStats.optimizationSettings })
		.from(sceneStats)
		.where(eq(sceneStats.sceneId, sceneId))
	const saved = await getSceneSettingsWithAssetsRow(tx, sceneId)
	const settings: SceneSettings = saved
		? rowToSceneSettings(
				saved.settings,
				await getHotspotsBySceneSettingsId(tx, saved.settings.id)
			)
		: {}

	await tx
		.update(scenePublished)
		.set({
			liveCopy: {
				...scene,
				settings,
				optimizationSettings: stats?.optimizationSettings ?? null
			} satisfies LiveSceneCopy,
			// The save's own time, not now: taking the copy changes nothing for
			// visitors, so a browser's stored manifest stays good.
			liveCopyUpdatedAt: saved?.settings.updatedAt ?? null
		})
		.where(eq(scenePublished.sceneId, sceneId))

	const { publishedAssetId: _, ...beside } = selectEmbedServableAssets({
		sceneId,
		publishedAssetId: '',
		sceneAssets: saved?.assets ?? [],
		bakedShadowAssetId: settings.shadows?.baked?.assetId,
		presentation: settings.presentation,
		hotspots: settings.hotspots
	})
	const assetIds = Object.values(beside)
		.flat()
		.filter((id): id is string => id !== null)
	if (assetIds.length > 0) {
		await tx
			.insert(scenePublishedAssets)
			.values([...new Set(assetIds)].map((assetId) => ({ sceneId, assetId })))
	}
}
