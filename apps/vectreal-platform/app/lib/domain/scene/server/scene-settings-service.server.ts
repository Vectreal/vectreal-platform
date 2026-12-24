import { and, eq, inArray } from 'drizzle-orm'

import { getDbClient, type DbExecutor } from '../../../../db/client'
import {
	assets,
	folders,
	sceneAssets,
	sceneFolders,
	scenePublished,
	scenePublishedAssets,
	scenes,
	sceneSettings,
	sceneStats
} from '../../../../db/schema'
import {
	type PublishedFrom,
	SceneAssetBinaryDataMap,
	SaveSceneSettingsParams
} from '../../../../types/api'
import { reportServerError } from '../../../observability/report-server-error.server'
import {
	createSceneStatsFromReport,
	resolveInitialSceneBytes,
	resolveTextureByteMetricsScope
} from '../../../utils/scene-stats-helpers'
import { lockScene } from '../../access/scene-lock.server'
import {
	deleteAssets,
	downloadAsset,
	downloadAssets,
	selectUnreferencedAssetIds
} from '../../asset/asset-storage.server'
import { lockProject } from '../../project/project-lock.server'
import { optimizationsMatch } from '../client/optimization-inference'
import {
	selectEmbedServableAssets,
	sideAssetBytes
} from '../embed-asset-policy'
import { findNewRemoteArtwork } from '../hotspot-artwork'
import {
	publicationState,
	visitorsVersionDate,
	type ScenePublicationSummary
} from '../publication-status'
import {
	changedPublishSourceParts,
	describePublishSource,
	publishSourceMatches
} from '../publish-source'
import { sameForVisitors, sameSceneText } from '../same-for-visitors'
import { isUrlServedSceneAsset } from '../scene-asset-roles'
import { haveSceneSettingsChanged } from '../scene-settings-comparison'
import {
	describeUnpublishedChanges,
	type SceneChange
} from '../unpublished-changes'
import { keepLiveVersion, savesArePrivate } from './live-scene-copy.server'
import { sceneMetadataPatch } from './scene-folder-repository.server'
import { compareAssetIds } from './scene-settings-assets.server'
import {
	findHotspotIdsOwnedElsewhere,
	getHotspotsBySceneSettingsId,
	getSceneAssetLinks,
	getSceneSettingsBySceneId,
	getPublicationCopy,
	getSceneSettingsWithAssetsRow,
	replaceHotspots,
	replaceSceneAssets,
	rowToSceneSettings,
	type SceneSettingsTransaction,
	upsertSceneSettings
} from './scene-settings-repository.server'

import type { SceneMetaState } from '../../../../types/publisher-config'
import type {
	SceneAccess,
	SceneSaveAccess
} from '../../access/resource-access.server'
import type {
	ExtendedGLTFDocument,
	OptimizationReport,
	Optimizations
} from '@vctrl/core'

/** Asset ids in one list and not the other. */
const swappedIds = (before: string[], after: string[]) =>
	[...before, ...after].filter(
		(id) => !(before.includes(id) && after.includes(id))
	)

async function readAssetNames(
	tx: SceneSettingsTransaction,
	assetIds: string[]
): Promise<string[]> {
	if (assetIds.length === 0) return []
	const rows = await tx
		.select({ name: assets.name })
		.from(assets)
		.where(inArray(assets.id, assetIds))
	return rows.map(({ name }) => name)
}

/** Every file a scene's publication uses: its GLB and its live copy's. */
async function getPublicationAssetIds(
	tx: SceneSettingsTransaction,
	sceneId: string
): Promise<string[]> {
	const rows = await tx
		.select({ assetId: scenePublished.assetId })
		.from(scenePublished)
		.where(eq(scenePublished.sceneId, sceneId))
		.union(
			tx
				.select({ assetId: scenePublishedAssets.assetId })
				.from(scenePublishedAssets)
				.where(eq(scenePublishedAssets.sceneId, sceneId))
		)
	return rows.map(({ assetId }) => assetId)
}

/** What publishing the saved scene would be made from; see `describePublishSource`. */
async function readPublishSource(
	tx: SceneSettingsTransaction,
	sceneId: string
): Promise<string | null> {
	const saved = await getSceneSettingsWithAssetsRow(tx, sceneId)
	if (!saved) return null

	const [stats] = await tx
		.select({ optimizationSettings: sceneStats.optimizationSettings })
		.from(sceneStats)
		.where(eq(sceneStats.sceneId, sceneId))
		.limit(1)

	return describePublishSource({
		assets: saved.assets,
		optimizationSettings: stats?.optimizationSettings,
		presentation: saved.settings.presentation,
		lighting: saved.settings.lighting
	})
}

type SaveSceneFromAssetIdsParams = SaveSceneSettingsParams & {
	scene: SceneSaveAccess
	sceneAssetIds: string[]
	/** The kept original. Left out, any original the scene had is unlinked. */
	sourceAssetId?: string | null
	/** Whether the page told the person that visitors will not see this save. */
	promisedPrivate?: boolean
}

// Every id the request names, so each is checked to belong to the project.
function linkedAssetIdsOf({
	sceneAssetIds,
	sourceAssetId
}: SaveSceneFromAssetIdsParams): string[] {
	return [sceneAssetIds, sourceAssetId]
		.flat()
		.filter((id): id is string => typeof id === 'string')
}

type PublishSceneParams = {
	scene: SceneAccess<'scene:publish'>
	/** The GLB to publish. Left out, the one that is live stays. */
	publishedAssetId?: string
	/**
	 * The save the caller is publishing. Refused (`NewerSaveError`) when somebody
	 * saved since, whose changes would go live unseen. Left out, whatever is
	 * saved goes live.
	 */
	madeFrom?: PublishedFrom
}

/**
 * Data service for scene settings operations.
 * Focuses purely on data access and manipulation.
 */
class SceneSettingsService {
	private readonly db = getDbClient()

	async assertAssetsBelongToProject(
		assetIds: string[],
		projectId: string,
		executor: DbExecutor = this.db
	): Promise<void> {
		if (assetIds.length === 0) {
			throw new Error('At least one asset ID is required')
		}

		const records = await executor
			.select({ assetId: assets.id, projectId: folders.projectId })
			.from(assets)
			.innerJoin(folders, eq(assets.folderId, folders.id))
			.where(inArray(assets.id, assetIds))

		if (records.length !== assetIds.length) {
			throw new Error('One or more uploaded assets are missing')
		}

		if (records.some((record) => record.projectId !== projectId)) {
			throw new Error('Uploaded assets do not belong to the target project')
		}
	}

	/**
	 * The stored size of an asset the project owns. Refuses an asset from any
	 * other project, as `assertAssetsBelongToProject` does, so its size is never
	 * reported to a caller who could not publish it. A row from before sizes
	 * were recorded reads as 0.
	 */
	async getPublishedAssetBytes(
		assetId: string,
		projectId: string,
		executor: DbExecutor = this.db
	): Promise<number> {
		await this.assertAssetsBelongToProject([assetId], projectId, executor)
		const [record] = await executor
			.select({ fileSize: assets.fileSize })
			.from(assets)
			.where(eq(assets.id, assetId))
			.limit(1)
		return record?.fileSize ?? 0
	}

	/** Whether visitors can load the scene: it has a published GLB. */
	async isScenePublished(sceneId: string): Promise<boolean> {
		const [record] = await this.db
			.select({ sceneId: scenePublished.sceneId })
			.from(scenePublished)
			.where(eq(scenePublished.sceneId, sceneId))
			.limit(1)
		return record !== undefined
	}

	/**
	 * Retrieves project ID associated with a scene.
	 * @param sceneId - The scene ID
	 * @returns Project ID or null if scene doesn't exist
	 */
	async getProjectIdFromScene(sceneId: string): Promise<string | null> {
		const scene = await this.db
			.select({ projectId: scenes.projectId })
			.from(scenes)
			.where(eq(scenes.id, sceneId))
			.limit(1)

		return scene.length > 0 ? scene[0].projectId : null
	}

	async getExistingAssetHashes(
		sceneId: string
	): Promise<Record<string, { assetId: string; contentHash: string }>> {
		const settingsRows = await this.db
			.select({ id: sceneSettings.id })
			.from(sceneSettings)
			.where(eq(sceneSettings.sceneId, sceneId))
			.limit(1)

		if (settingsRows.length === 0) return {}

		const sceneAssetRows = await this.db
			.select({ assetId: sceneAssets.assetId })
			.from(sceneAssets)
			.where(eq(sceneAssets.sceneSettingsId, settingsRows[0].id))

		const assetIds = sceneAssetRows.map((row) => row.assetId)
		if (assetIds.length === 0) return {}

		/*
		  Ordered, because the loop below keys by `asset.name` and a name is not
		  unique: a save whose garbage collection failed leaves the superseded row
		  beside its replacement. Unordered, which hash survived was whichever row
		  Postgres happened to return last, so the same scene could reuse an asset
		  on one save and re-upload it on the next with nothing having changed.
		*/
		const assetRecords = await this.db
			.select({ id: assets.id, name: assets.name, metadata: assets.metadata })
			.from(assets)
			.where(inArray(assets.id, assetIds))
			.orderBy(assets.createdAt, assets.id)

		const result: Record<string, { assetId: string; contentHash: string }> = {}
		for (const asset of assetRecords) {
			const metadata = asset.metadata as { contentHash?: string } | null
			if (metadata?.contentHash) {
				result[asset.name] = {
					assetId: asset.id,
					contentHash: metadata.contentHash
				}
			}
		}
		return result
	}

	async saveSceneSettingsFromAssetIds(params: SaveSceneFromAssetIdsParams) {
		const { settings, removedAssetIds } = await this.db.transaction((tx) =>
			this.saveSceneSettingsWithin(tx, params)
		)

		// Post-commit so storage deletes stay out of the DB transaction.
		await this.collectUnreferencedAssets(removedAssetIds)

		return settings
	}

	/**
	 * The same save, on a transaction the caller owns and commits, for a
	 * mutation that has to commit alongside other rows (an agent's kept
	 * idempotency outcome). Every read and write stays on `tx`: a second pooled
	 * connection taken while `tx` holds one can starve the pool.
	 *
	 * Nothing is garbage-collected here, because storage deletes must wait for
	 * the caller's commit. The ids this save unlinked are returned for the caller
	 * to collect afterwards.
	 */
	async saveSceneSettingsWithin(
		tx: SceneSettingsTransaction,
		params: SaveSceneFromAssetIdsParams
	) {
		const saveResult = await this.saveInTransaction(tx, params)
		const unchanged = 'unchanged' in saveResult && saveResult.unchanged

		const name = params.meta.name?.trim()
		if (name) {
			await tx
				.update(scenes)
				.set(
					sceneMetadataPatch({
						name,
						description: params.meta.description,
						thumbnailUrl: params.meta.thumbnailUrl
					})
				)
				.where(eq(scenes.id, params.scene.sceneId))
		} else if (!unchanged) {
			// A save that keeps the name is still an edit; lists sort by this.
			await tx
				.update(scenes)
				.set({ updatedAt: new Date() })
				.where(eq(scenes.id, params.scene.sceneId))
		}

		return unchanged
			? { settings: saveResult, removedAssetIds: [] as string[] }
			: {
					settings: saveResult.savedSettings,
					removedAssetIds: saveResult.removedAssetIds ?? []
				}
	}

	/**
	 * A scene's stored settings and the assets it links, read in `tx`, or null
	 * for a scene with no settings row. What a settings-only save needs: it
	 * keeps every link as it is.
	 */
	async readSceneSettingsWithin(
		tx: SceneSettingsTransaction,
		{ sceneId }: SceneAccess<'scene:read' | 'scene:update'>
	) {
		const row = await getSceneSettingsBySceneId(tx, sceneId)
		if (!row) return null

		const hotspots = await getHotspotsBySceneSettingsId(tx, row.id)
		const links = await getSceneAssetLinks(tx, row.id)
		return {
			settings: rowToSceneSettings(row, hotspots),
			sceneAssetIds: links.assetIds.filter(
				(id) => id !== links.sourceAssetId && id !== links.finishAssetId
			),
			sourceAssetId: links.sourceAssetId
		}
	}

	private async saveInTransaction(
		tx: SceneSettingsTransaction,
		params: SaveSceneFromAssetIdsParams
	) {
		const {
			scene,
			targetFolderId,
			meta,
			settings,
			sceneAssetIds,
			sourceAssetId = null,
			optimizationReport,
			optimizationSettings,
			initialSceneBytes,
			promisedPrivate
		} = params
		const { sceneId, userId } = scene

		const storedScene = await lockScene(tx, scene)
		await this.assertAssetsBelongToProject(
			linkedAssetIdsOf(params),
			scene.projectId,
			tx
		)
		if (targetFolderId) {
			await this.assertFolderInProject(tx, targetFolderId, scene.projectId)
		}

		const { updatedScene, hasLocationChange } = await this.applyTargetLocation(
			tx,
			storedScene ?? (await this.createScene(tx, scene, meta, targetFolderId)),
			scene,
			targetFolderId
		)

		const existingSettings = await getSceneSettingsBySceneId(tx, sceneId)
		const existingLinks = existingSettings
			? await getSceneAssetLinks(tx, existingSettings.id)
			: { assetIds: [], sourceAssetId: null, finishAssetId: null }
		const existingAssetIds = existingLinks.assetIds
		// A studio finish is kept on the author's device and no longer saved.
		// One stored before that stays linked, so a save never reclaims it by
		// accident; removing those is its own approved step.
		const finishAssetId = existingLinks.finishAssetId
		// Every id the scene will link, the original and the finish included, so
		// dropping either reads as a change and leaves it to the GC.
		const linkedAssetIds = [sceneAssetIds, sourceAssetId, finishAssetId]
			.flat()
			.filter((id): id is string => id !== null)
		const existingHotspots = existingSettings
			? await getHotspotsBySceneSettingsId(tx, existingSettings.id)
			: []

		// Read against the stored rows in the same transaction, so the
		// grandfathered value is the one this save would overwrite.
		const remoteArtwork = findNewRemoteArtwork(
			settings.hotspots,
			existingHotspots
		)
		if (remoteArtwork) {
			throw new SceneSaveRefusedError(
				`Marker "${remoteArtwork.name.trim()}" links artwork from another site. Upload the image instead (payloadUrl)`
			)
		}

		// Refused before any write: a refusal is answered, not thrown, on the
		// agent path, so the transaction around it commits.
		const takenIds = await findHotspotIdsOwnedElsewhere(
			tx,
			(settings.hotspots ?? []).map((hotspot) => hotspot.id),
			existingSettings?.id
		)
		if (takenIds.length > 0) {
			throw new SceneSaveRefusedError(
				`Another scene's marker already has the id ${takenIds.join(', ')}. Give each new marker a new id`
			)
		}

		const settingsChanged = existingSettings
			? haveSceneSettingsChanged(settings, existingSettings, existingHotspots)
			: true
		// The same ids can still change roles: a model asset kept as the
		// original, or the reverse, has to be relinked.
		const assetsChanged =
			compareAssetIds(linkedAssetIds, existingAssetIds) ||
			existingLinks.sourceAssetId !== sourceAssetId ||
			existingLinks.finishAssetId !== finishAssetId

		/*
		  Draco and the GPU texture default are applied at publish, so a pass
		  that changes only those rebuilds a byte-identical document: same
		  assets, same settings. Its settings still change what publish ships,
		  and `describePublishSource` reads them from the stats, so the save
		  has to write them.
		*/
		const [existingStats] = optimizationSettings
			? await tx
					.select({ optimizationSettings: sceneStats.optimizationSettings })
					.from(sceneStats)
					.where(eq(sceneStats.sceneId, sceneId))
					.limit(1)
			: []
		const optimizationSettingsChanged =
			optimizationSettings !== undefined &&
			!(
				existingStats?.optimizationSettings &&
				optimizationsMatch(
					optimizationSettings,
					existingStats.optimizationSettings
				)
			)

		// The last read and refusal are behind, the first write is ahead: a save
		// that writes nothing takes no copy, or the scene would keep saving
		// privately with nothing waiting.
		if (
			storedScene &&
			!(
				existingSettings &&
				sameForVisitors({
					scene: storedScene,
					meta,
					stored: { settings: existingSettings, hotspots: existingHotspots },
					settings,
					swappedAssetNames: await readAssetNames(
						tx,
						swappedIds(existingAssetIds, linkedAssetIds)
					),
					storedOptimizations: existingStats?.optimizationSettings,
					optimizations: optimizationSettings
				})
			)
		) {
			await keepLiveVersion(tx, sceneId, { promised: promisedPrivate })
		}

		if (
			existingSettings &&
			!settingsChanged &&
			!assetsChanged &&
			!optimizationSettingsChanged &&
			!hasLocationChange
		) {
			return { ...existingSettings, unchanged: true }
		}

		// Assets this scene no longer links (superseded bake/thumbnail, textures
		// dropped by a model change). Candidates for GC once the new links commit.
		const newAssetIdSet = new Set(linkedAssetIds)
		const removedAssetIds = existingAssetIds.filter(
			(id) => !newAssetIdSet.has(id)
		)

		const savedSettings = await upsertSceneSettings(tx, {
			sceneId: updatedScene.id,
			createdBy: userId,
			settings
		})

		if (!existingSettings || assetsChanged) {
			await replaceSceneAssets(tx, savedSettings.id, sceneAssetIds, {
				sourceAssetId,
				finishAssetId
			})
		}

		// Always sync hotspots - the client is authoritative on the full list.
		await replaceHotspots(tx, savedSettings.id, settings.hotspots ?? [])

		if (optimizationReport || optimizationSettings) {
			await this.upsertSceneStats(tx, {
				report: optimizationReport,
				optimizationSettings,
				sceneId: updatedScene.id,
				userId,
				initialSceneBytes,
				label: 'latest',
				description: 'Latest scene statistics'
			})
		}

		return { savedSettings, unchanged: false as const, removedAssetIds }
	}

	/**
	 * Deletes assets that were unlinked from a scene and are no longer referenced by
	 * ANY scene (storage object + DB row). Best-effort and post-commit: a GC failure
	 * never fails the save. The cross-scene reference check guards assets shared via
	 * the project's dedup folder (e.g. an identical texture used by another scene).
	 */
	async collectUnreferencedAssets(candidateAssetIds: string[]) {
		if (candidateAssetIds.length === 0) return

		try {
			// Asks every reference path, not just `scene_assets`. Checking that one
			// alone is what deleted scene thumbnails: they are referenced by
			// `scenes.thumbnail_url`, which joins to nothing.
			const orphaned = await selectUnreferencedAssetIds(candidateAssetIds)

			if (orphaned.length > 0) {
				await deleteAssets(orphaned)
			}
		} catch (error) {
			console.warn('[scene-settings] unreferenced asset GC failed', {
				candidateCount: candidateAssetIds.length,
				error
			})
		}
	}

	/**
	 * Retrieves the latest scene settings for a scene.
	 * Downloads assets from cloud storage and returns them with scene settings.
	 * @param sceneId - The scene ID
	 * @returns Latest scene settings with associated assets and asset data
	 */
	async getSceneSettingsWithAssets(sceneId: string) {
		let hotspots: import('@vctrl/core').HotspotDefinition[] = []

		// A failed read throws: answered as "no settings" it reached the client
		// as a scene with no model data. The operation reports it and answers 500.
		const result = await this.db.transaction(async (tx) => {
			const row = await getSceneSettingsWithAssetsRow(tx, sceneId)
			if (row) {
				hotspots = await getHotspotsBySceneSettingsId(tx, row.settings.id)
			}
			return row
		})

		if (!result) return null

		const { settings, assets: sceneAssetsData } = result

		// Extract asset IDs to download into the manifest. The thumbnail and marker
		// artwork are tracked as scene assets (for GC) but served by URL, not
		// rendered, so they are excluded from the inlined render data.
		const assetIds = sceneAssetsData
			.filter((asset) => !isUrlServedSceneAsset(asset))
			.map((asset) => asset.id)

		// Download asset data from cloud storage
		let gltfJson: ExtendedGLTFDocument | null = null
		let assetDataMap: SceneAssetBinaryDataMap | null = null
		const gltfAsset = sceneAssetsData.find(
			(asset) => asset.mimeType === 'model/gltf+json'
		)

		if (assetIds.length > 0) {
			// `downloadAssets` drops a failed download rather than throwing, so a
			// textures-short scene still renders. The document is not optional
			// like that: without it nothing renders, and answering `null` would
			// say the scene has no model when its read failed.
			try {
				assetDataMap = await downloadAssets(assetIds)
				const gltfAssetData = gltfAsset && assetDataMap.get(gltfAsset.id)
				if (gltfAsset && !gltfAssetData) {
					throw new Error('the glTF document did not download')
				}
				if (gltfAssetData) {
					const jsonString = new TextDecoder().decode(gltfAssetData.data)
					gltfJson = JSON.parse(jsonString) as ExtendedGLTFDocument
				}
			} catch (error) {
				if (gltfAsset) {
					throw new Error(
						`Failed to read the glTF document of scene ${sceneId}`,
						{ cause: error }
					)
				}
				// Continues without asset data rather than failing completely, so
				// the caller renders a scene that is quietly missing pieces.
				reportServerError(error, { properties: { sceneId } })
			}
		}

		return {
			meta: await this.getSceneMetadata(sceneId),
			settings: rowToSceneSettings(settings, hotspots),
			assets: sceneAssetsData,
			assetDataMap, // Map of assetId -> asset data for reconstruction
			gltfJson // The parsed GLTF JSON document
		}
	}

	/**
	 * Retrieves the latest scene settings plus asset metadata only.
	 * Downloads just the glTF JSON asset; binary assets are served by
	 * reference through the scene asset endpoint instead of being inlined.
	 */
	/**
	 * `includeGltfJson` is opt-out because the embed manifest never sends the
	 * editor glTF document, and downloading plus parsing it would be a storage
	 * round-trip per embed load for bytes that are then discarded.
	 *
	 * `readErrors: 'throw'` lets a caller tell a failed settings read from a
	 * scene that has no settings; by default a failure is reported and reads as
	 * null. A linked glTF document that cannot be read always throws.
	 */
	async getSceneSettingsWithAssetRefs(
		sceneId: string,
		options: { includeGltfJson?: boolean; readErrors?: 'report' | 'throw' } = {}
	) {
		const { includeGltfJson = true, readErrors = 'report' } = options
		let result: Awaited<ReturnType<typeof getSceneSettingsWithAssetsRow>>
		let hotspots: import('@vctrl/core').HotspotDefinition[] = []

		try {
			result = await this.db.transaction(async (tx) => {
				const row = await getSceneSettingsWithAssetsRow(tx, sceneId)
				if (row) {
					hotspots = await getHotspotsBySceneSettingsId(tx, row.settings.id)
				}
				return row
			})
		} catch (error) {
			if (readErrors === 'throw') throw error
			reportServerError(error, { properties: { sceneId } })
			return null
		}

		if (!result) return null

		const { settings, assets: sceneAssetsData } = result

		let gltfJson: ExtendedGLTFDocument | null = null
		const gltfAsset = includeGltfJson
			? sceneAssetsData.find((asset) => asset.mimeType === 'model/gltf+json')
			: undefined

		// A linked document that cannot be read is a failed read, never a scene
		// without one: answering `gltfJson: null` here made a storage outage read
		// as "this scene has no model data", and that body carried the same ETag
		// as a good one, so a revalidating browser kept it. Throwing regardless
		// of `readErrors` is deliberate: no caller wants a manifest without its
		// document, and one with no document linked still gets `null` below.
		if (gltfAsset) {
			try {
				const gltfAssetData = await downloadAsset(gltfAsset.id)
				gltfJson = JSON.parse(
					new TextDecoder().decode(gltfAssetData.data)
				) as ExtendedGLTFDocument
			} catch (error) {
				throw new Error(
					`Failed to read the glTF document of scene ${sceneId}`,
					{ cause: error }
				)
			}
		}

		return {
			meta: await this.getSceneMetadata(sceneId),
			settings: rowToSceneSettings(settings, hotspots),
			settingsUpdatedAt: settings.updatedAt ?? null,
			assets: sceneAssetsData,
			sourceAsset: result.sourceAsset,
			gltfJson
		}
	}

	/**
	 * What visitors get of a scene: its live copy, or the saved scene when it is
	 * published without one. The one read behind the embed manifest, the files
	 * an embed may fetch and the scene page, so they cannot disagree. A failed
	 * read throws.
	 *
	 * Null for a scene that is not published, unless `draft: 'saved'` asks for
	 * the saved scene then, which only a member may be shown.
	 *
	 * One snapshot: a private save, or an unpublish that takes the copy with it,
	 * may land between two reads, and the saved scene read after it would show a
	 * visitor what nobody published.
	 */
	async getLiveSceneSettings(
		sceneId: string,
		{ draft = 'none' }: { draft?: 'none' | 'saved' } = {}
	) {
		return this.db.transaction(
			async (tx) => {
				const publication = await getPublicationCopy(tx, sceneId)
				if (publication?.live) return publication.live
				if (!publication && draft === 'none') return null

				const row = await getSceneSettingsWithAssetsRow(tx, sceneId)
				return (
					row && {
						meta: await this.getSceneMetadata(sceneId, tx),
						settings: rowToSceneSettings(
							row.settings,
							await getHotspotsBySceneSettingsId(tx, row.settings.id)
						),
						settingsUpdatedAt: row.settings.updatedAt,
						assets: row.assets
					}
				)
			},
			{ isolationLevel: 'repeatable read', accessMode: 'read only' }
		)
	}

	/**
	 * Every file a scene links, without downloading any bytes: the model's
	 * files, and its kept original and studio finish apart from them.
	 */
	async getSceneAssetRecords(sceneId: string) {
		try {
			const result = await this.db.transaction((tx) =>
				getSceneSettingsWithAssetsRow(tx, sceneId)
			)
			return {
				assets: result?.assets ?? [],
				sourceAsset: result?.sourceAsset ?? null,
				finishAsset: result?.finishAsset ?? null
			}
		} catch (error) {
			reportServerError(error, { properties: { sceneId } })
			return { assets: [], sourceAsset: null, finishAsset: null }
		}
	}

	async getSceneMetadata(sceneId: string, executor: DbExecutor = this.db) {
		const [scene] = await executor
			.select({
				name: scenes.name,
				description: scenes.description,
				thumbnailUrl: scenes.thumbnailUrl
			})
			.from(scenes)
			.where(eq(scenes.id, sceneId))
			.limit(1)

		if (!scene) {
			return null
		}

		return {
			name: scene.name,
			description: scene.description ?? '',
			thumbnailUrl: scene.thumbnailUrl ?? ''
		}
	}

	async publishSceneFromAssetId(params: PublishSceneParams) {
		const published = await this.db.transaction((tx) =>
			this.publishSceneWithin(tx, params)
		)

		// Files the new publication uses again are among them.
		// `selectUnreferencedAssetIds` sees its rows and keeps those.
		await this.collectUnreferencedAssets(published.releasedAssetIds)

		return published.record
	}

	/**
	 * The publish writes on a transaction the caller owns and commits, the asset
	 * check included, so nothing reaches for a second pooled connection. The
	 * files the last publication used are returned, not collected: storage
	 * deletes wait for the caller's commit (`collectUnreferencedAssets`).
	 *
	 * Everything saved goes live with the GLB. Without `publishedAssetId` the
	 * GLB that is live stays, which is refused (`ModelFileRequiredError`) unless
	 * publishing the saved scene would ship that same file.
	 */
	async publishSceneWithin(
		tx: SceneSettingsTransaction,
		{ scene, publishedAssetId: newAssetId, madeFrom }: PublishSceneParams
	) {
		const { sceneId, projectId, userId } = scene
		const storedScene = await lockScene(tx, scene)
		if (newAssetId) {
			await this.assertAssetsBelongToProject([newAssetId], projectId, tx)
		}

		const latestSettings = await getSceneSettingsBySceneId(tx, sceneId)

		// Captured before the delete: once the row is gone the outgoing GLB has
		// no reference left anywhere, so nothing would ever collect it.
		const [outgoing] = await tx
			.select({
				assetId: scenePublished.assetId,
				sourceFingerprint: scenePublished.sourceFingerprint
			})
			.from(scenePublished)
			.where(eq(scenePublished.sceneId, sceneId))
			.limit(1)
		const releasedAssetIds = await getPublicationAssetIds(tx, sceneId)

		// While a save goes live by itself, a colleague's already has.
		const isPrivate = await savesArePrivate(tx, sceneId)
		if (
			isPrivate &&
			madeFrom &&
			(madeFrom.settingsUpdatedAt !==
				(latestSettings?.updatedAt.toISOString() ?? null) ||
				!sameSceneText(madeFrom, storedScene))
		) {
			throw new NewerSaveError()
		}

		// Publish saves first whenever anything is unsaved, so the saved scene is
		// what this GLB was exported from.
		const sourceFingerprint = await readPublishSource(tx, sceneId)

		if (
			!newAssetId &&
			!liveModelFits(outgoing?.sourceFingerprint, sourceFingerprint)
		) {
			throw new ModelFileRequiredError()
		}
		const publishedAssetId = newAssetId ?? outgoing.assetId

		await tx.delete(scenePublished).where(eq(scenePublished.sceneId, sceneId))

		const [publishedRecord] = await tx
			.insert(scenePublished)
			.values({
				sceneId,
				assetId: publishedAssetId,
				sceneSettingsId: latestSettings?.id,
				sourceFingerprint,
				publishedBy: userId
			})
			.returning()
		await tx
			.update(scenes)
			.set({
				status: 'published',
				updatedAt: new Date()
			})
			.where(eq(scenes.id, sceneId))

		const [assetRecord] = await tx
			.select()
			.from(assets)
			.where(eq(assets.id, publishedAssetId))
			.limit(1)

		/*
		  The scene's size is the GLB it now publishes, as stored. Written on
		  its own: the save-time upsert would also overwrite what the last
		  save recorded, the optimization settings among it, with nothing.
		*/
		const currentSceneBytes = assetRecord?.fileSize ?? null
		await tx
			.insert(sceneStats)
			.values({ sceneId, createdBy: userId, currentSceneBytes })
			.onConflictDoUpdate({
				target: sceneStats.sceneId,
				set: { currentSceneBytes, updatedAt: new Date() }
			})

		return {
			record: { ...publishedRecord, asset: assetRecord ?? null },
			releasedAssetIds
		}
	}

	async revokeScenePublication(scene: SceneAccess<'scene:unpublish'>) {
		const releasedAssetIds = await this.db.transaction((tx) =>
			this.revokeScenePublicationWithin(tx, scene)
		)

		// Reference-checked, because uploads are content-addressed and reused: the
		// GLB this scene published can be the same row another scene published.
		// `scene_published.asset_id` is ON DELETE CASCADE, so deleting it
		// unconditionally would cascade that scene's publish row away with it.
		await this.collectUnreferencedAssets(releasedAssetIds)

		return {
			sceneId: scene.sceneId,
			status: 'draft' as const,
			revoked: true as const
		}
	}

	/**
	 * Takes the scene offline on the caller's transaction, its live copy
	 * included. Returns the files that used, for the caller to collect after its
	 * commit.
	 */
	async revokeScenePublicationWithin(
		tx: SceneSettingsTransaction,
		scene: SceneAccess<'scene:unpublish'>
	): Promise<string[]> {
		const { sceneId } = scene
		await lockScene(tx, scene)
		const releasedAssetIds = await getPublicationAssetIds(tx, sceneId)

		await tx.delete(scenePublished).where(eq(scenePublished.sceneId, sceneId))

		await tx
			.update(scenes)
			.set({
				status: 'draft',
				updatedAt: new Date()
			})
			.where(eq(scenes.id, sceneId))

		// The size was the published GLB's, and there is none now.
		await tx
			.update(sceneStats)
			.set({ currentSceneBytes: null, updatedAt: new Date() })
			.where(eq(sceneStats.sceneId, sceneId))

		return releasedAssetIds
	}

	/**
	 * Whether the scene is live, and what publishing it now would change for
	 * visitors, by name; empty when they see everything saved. Null when that
	 * cannot be said: a scene published before what its GLB was made from was
	 * recorded. `modelFileRequired` is what `publishSceneWithin` would answer to
	 * a publish without a GLB.
	 */
	async describePublicationWithin(
		tx: SceneSettingsTransaction,
		scene: SceneAccess<'scene:read' | 'scene:update'>
	): Promise<{
		status: 'published' | 'draft'
		publishedAt: string | null
		modelFileRequired: boolean
		unpublishedChanges: SceneChange[] | null
	}> {
		const { sceneId } = scene
		const [published] = await tx
			.select({
				publishedAt: scenePublished.publishedAt,
				sourceFingerprint: scenePublished.sourceFingerprint
			})
			.from(scenePublished)
			.where(eq(scenePublished.sceneId, sceneId))
		if (!published) {
			return {
				status: 'draft',
				publishedAt: null,
				modelFileRequired: true,
				unpublishedChanges: []
			}
		}
		const current = await readPublishSource(tx, sceneId)
		const live = {
			status: 'published' as const,
			publishedAt: published.publishedAt.toISOString(),
			modelFileRequired: !liveModelFits(published.sourceFingerprint, current)
		}

		if (!published.sourceFingerprint || !current) {
			return { ...live, unpublishedChanges: null }
		}
		return {
			...live,
			unpublishedChanges: await this.unpublishedChangesWithin(
				tx,
				scene,
				changedPublishSourceParts(published.sourceFingerprint, current)
			)
		}
	}

	/** What the saved scene would change for visitors of the live one. */
	private async unpublishedChangesWithin(
		tx: SceneSettingsTransaction,
		{ sceneId }: SceneAccess<'scene:read' | 'scene:update'>,
		changedParts: ReturnType<typeof changedPublishSourceParts>
	): Promise<SceneChange[]> {
		const copy = (await getPublicationCopy(tx, sceneId))?.live
		// Everything but the GLB is live, and what about the GLB changed has no
		// earlier version to be told from.
		if (!copy) return changedParts.length > 0 ? ['Model'] : []

		const [scene] = await tx
			.select({ name: scenes.name, description: scenes.description })
			.from(scenes)
			.where(eq(scenes.id, sceneId))
		const [stats] = await tx
			.select({ optimizationSettings: sceneStats.optimizationSettings })
			.from(sceneStats)
			.where(eq(sceneStats.sceneId, sceneId))
		const row = await getSceneSettingsWithAssetsRow(tx, sceneId)
		return describeUnpublishedChanges(
			{ ...copy.meta, ...copy },
			{
				...scene,
				settings: row
					? rowToSceneSettings(
							row.settings,
							await getHotspotsBySceneSettingsId(tx, row.settings.id)
						)
					: {},
				optimizationSettings: stats?.optimizationSettings
			},
			changedParts
		)
	}

	/** The saved scene's publication, in the publish panel's terms. */
	async summarizePublication(
		scene: SceneAccess<'scene:read'>
	): Promise<ScenePublicationSummary> {
		const { sceneId } = scene
		return this.db.transaction(
			async (tx) => {
				const { status, publishedAt, unpublishedChanges } =
					await this.describePublicationWithin(tx, scene)
				// Where the file cannot be told, the settings that wait still can.
				const changes =
					unpublishedChanges ??
					(await this.unpublishedChangesWithin(tx, scene, []))
				const isPrivate = await savesArePrivate(tx, sceneId)
				const copy = (await getPublicationCopy(tx, sceneId))?.live
				const lastSavedAt = (await getSceneSettingsWithAssetsRow(tx, sceneId))
					?.settings.updatedAt
				return {
					state: publicationState({
						isPublished: status === 'published',
						hasChanges: changes.length > 0,
						isModelKnown: unpublishedChanges !== null,
						publishedAt,
						lastSavedAt
					}),
					changes,
					visitorsVersionDate: visitorsVersionDate({
						publishedAt,
						liveSavedAt: copy ? copy.settingsUpdatedAt : lastSavedAt,
						savesArePrivate: isPrivate
					}),
					savesArePrivate: isPrivate
				}
			},
			{ isolationLevel: 'repeatable read', accessMode: 'read only' }
		)
	}

	/**
	 * Retrieves scene stats for a specific scene.
	 * @param sceneId - The scene ID
	 * @returns Scene stats record
	 */
	async getSceneStats(sceneId: string) {
		return this.db.transaction(async (tx) => {
			const [stats] = await tx
				.select()
				.from(sceneStats)
				.where(eq(sceneStats.sceneId, sceneId))
				.limit(1)
			if (!stats) return null

			/*
			  The published size is read from the file a publish stored, never
			  from `scene_stats.current_scene_bytes`. That column is a copy a
			  publish writes, and saves before #1047 overwrote it with their own
			  projection, so on scenes saved after publishing it names a file
			  that was never published. It stays written only so a release still
			  reading it during a deploy reads the same number.
			*/
			const [published] = await tx
				.select({
					sourceFingerprint: scenePublished.sourceFingerprint,
					fileSize: assets.fileSize
				})
				.from(scenePublished)
				.leftJoin(assets, eq(assets.id, scenePublished.assetId))
				.where(eq(scenePublished.sceneId, sceneId))
				.limit(1)

			/*
			  Read beside the published size, because both describe the published
			  file: whether publishing again would ship something else. Null when
			  nothing is published, or when the row predates the fingerprint and
			  so cannot say.
			*/
			const current = published?.sourceFingerprint
				? await readPublishSource(tx, sceneId)
				: null
			const publishedIsCurrent = published?.sourceFingerprint
				? current !== null &&
					publishSourceMatches(published.sourceFingerprint, current)
				: null

			/*
			  What an embed fetches beside the GLB, from what visitors get, so
			  every surface adds the same files to the download size. The GLB
			  itself is not counted here, so its id does not matter to the sum.
			*/
			const saved = async () => {
				const row = await getSceneSettingsWithAssetsRow(tx, sceneId)
				return (
					row && {
						assets: row.assets,
						settings: rowToSceneSettings(
							row.settings,
							await getHotspotsBySceneSettingsId(tx, row.settings.id)
						)
					}
				)
			}
			const copy = (await getPublicationCopy(tx, sceneId))?.live
			const live = copy ?? (await saved())
			const servedBesideModelBytes = live
				? sideAssetBytes(
						selectEmbedServableAssets({
							sceneId,
							publishedAssetId: '',
							sceneAssets: live.assets,
							bakedShadowAssetId: live.settings.shadows?.baked?.assetId,
							presentation: live.settings.presentation,
							hotspots: live.settings.hotspots
						}),
						live.assets
					)
				: 0

			return {
				...stats,
				currentSceneBytes: published?.fileSize ?? null,
				savesArePrivate: await savesArePrivate(tx, sceneId),
				live: copy
					? {
							name: copy.meta.name,
							description: copy.meta.description,
							settings: copy.settings,
							optimizationSettings: copy.optimizationSettings,
							savedAt: copy.settingsUpdatedAt
						}
					: null,
				publishedIsCurrent,
				sideAssetBytes: servedBesideModelBytes
			}
		})
	}

	// Private helper methods

	/** The folder a save names has to be in the project the scene ends up in. */
	private async assertFolderInProject(
		tx: SceneSettingsTransaction,
		folderId: string,
		projectId: string
	): Promise<void> {
		const [folder] = await tx
			.select({ id: sceneFolders.id })
			.from(sceneFolders)
			.where(
				and(
					eq(sceneFolders.id, folderId),
					eq(sceneFolders.projectId, projectId)
				)
			)
			.limit(1)

		if (!folder) {
			throw new SceneSaveRefusedError(
				'Target folder must belong to the selected project'
			)
		}
	}

	private async createScene(
		tx: SceneSettingsTransaction,
		{ sceneId, projectId, userId }: SceneAccess,
		meta: SceneMetaState,
		preferredFolderId: string | null | undefined
	) {
		const defaultFolderId = await this.ensureSceneFolder(projectId, userId, tx)

		const [newScene] = await tx
			.insert(scenes)
			.values({
				id: sceneId,
				name: meta.name?.trim() || 'Untitled Scene',
				description: meta.description?.trim() || 'Scene created from publisher',
				thumbnailUrl: meta.thumbnailUrl?.trim() || null,
				projectId,
				folderId: preferredFolderId ?? defaultFolderId,
				status: 'draft'
			})
			.returning()

		return newScene
	}

	/**
	 * Puts the scene in the project it was resolved for and the folder the save
	 * names. A folder left out keeps the scene where it is, or at the root of
	 * the project it moves to.
	 *
	 * @returns The (possibly updated) scene row and whether a DB write occurred.
	 */
	private async applyTargetLocation(
		tx: SceneSettingsTransaction,
		stored: typeof scenes.$inferSelect,
		scene: SceneAccess,
		targetFolderId: string | null | undefined
	): Promise<{
		updatedScene: typeof scenes.$inferSelect
		hasLocationChange: boolean
	}> {
		const folderId =
			targetFolderId !== undefined
				? targetFolderId
				: scene.isMove
					? null
					: stored.folderId

		const hasLocationChange =
			stored.projectId !== scene.projectId || stored.folderId !== folderId

		if (!hasLocationChange) {
			return { updatedScene: stored, hasLocationChange: false }
		}

		const [updatedScene] = await tx
			.update(scenes)
			.set({
				projectId: scene.projectId,
				folderId,
				updatedAt: new Date()
			})
			.where(eq(scenes.id, stored.id))
			.returning()

		if (!updatedScene) {
			throw new Error('Failed to update scene location')
		}

		return { updatedScene, hasLocationChange: true }
	}

	private async upsertSceneStats(
		tx: SceneSettingsTransaction,
		params: {
			report?: OptimizationReport
			optimizationSettings?: Optimizations
			sceneId: string
			userId: string
			initialSceneBytes?: number | null
			label?: string
			description?: string
		}
	) {
		const existingStats = await tx
			.select({
				baseline: sceneStats.baseline,
				initialSceneBytes: sceneStats.initialSceneBytes,
				additionalMetrics: sceneStats.additionalMetrics
			})
			.from(sceneStats)
			.where(eq(sceneStats.sceneId, params.sceneId))
			.limit(1)

		const existingBaseline = existingStats[0]?.baseline ?? null
		const existingAdditionalMetrics =
			(existingStats[0]?.additionalMetrics as
				| {
						initialTextureBytes?: number | null
						currentTextureBytes?: number | null
				  }
				| null
				| undefined) ?? null

		const initialSceneBytes = resolveInitialSceneBytes({
			existingInitialSceneBytes: existingStats[0]?.initialSceneBytes,
			requestInitialSceneBytes: params.initialSceneBytes,
			report: params.report
		})

		const textureByteMetrics = resolveTextureByteMetricsScope(
			params.report,
			existingAdditionalMetrics
		)

		if (params.report) {
			const statsData = createSceneStatsFromReport(
				params.report,
				params.sceneId,
				params.userId,
				{
					label: params.label,
					description: params.description,
					initialSceneBytes,
					optimizationSettings: params.optimizationSettings,
					existingAdditionalMetrics
				}
			)

			await tx
				.insert(sceneStats)
				.values(statsData)
				.onConflictDoUpdate({
					target: sceneStats.sceneId,
					set: {
						label: statsData.label,
						description: statsData.description,
						baseline: existingBaseline ?? statsData.baseline,
						optimized: statsData.optimized,
						initialSceneBytes,
						appliedOptimizations: statsData.appliedOptimizations,
						optimizationSettings: statsData.optimizationSettings,
						additionalMetrics: textureByteMetrics,
						createdBy: params.userId,
						updatedAt: new Date()
					}
				})

			return
		}

		await tx
			.insert(sceneStats)
			.values({
				sceneId: params.sceneId,
				createdBy: params.userId,
				label: params.label,
				description: params.description,
				initialSceneBytes,
				additionalMetrics: textureByteMetrics,
				optimizationSettings: params.optimizationSettings ?? null
			})
			.onConflictDoUpdate({
				target: sceneStats.sceneId,
				set: {
					label: params.label,
					description: params.description,
					initialSceneBytes,
					additionalMetrics: textureByteMetrics,
					optimizationSettings: params.optimizationSettings ?? null,
					updatedAt: new Date()
				}
			})
	}

	/**
	 * Extract asset data from GLTFExportResult (with separate assets)
	 */

	/**
	 * Extract asset IDs from already processed GLTF JSON with asset references
	 */

	/**
	 * The folder a person's new scenes land in: one they own in the project,
	 * created when they have none yet.
	 */
	private async ensureSceneFolder(
		projectId: string,
		userId: string,
		tx: SceneSettingsTransaction
	): Promise<string> {
		const findOwnFolderId = async () => {
			const [folder] = await tx
				.select({ id: sceneFolders.id })
				.from(sceneFolders)
				.where(
					and(
						eq(sceneFolders.ownerId, userId),
						eq(sceneFolders.projectId, projectId)
					)
				)
				.limit(1)
			return folder?.id
		}

		const existingFolderId = await findOwnFolderId()
		if (existingFolderId) return existingFolderId

		await lockProject(tx, projectId)
		const createdMeanwhile = await findOwnFolderId()
		if (createdMeanwhile) return createdMeanwhile

		const [created] = await tx
			.insert(sceneFolders)
			.values({
				name: 'My Scenes',
				description: 'Default folder for scenes',
				projectId,
				ownerId: userId,
				parentFolderId: null
			})
			.returning({ id: sceneFolders.id })
		return created.id
	}
}

/**
 * A save refused for something the author can correct, answered as a 400
 * naming what to fix rather than as a failure of the save itself.
 */
export class SceneSaveRefusedError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'SceneSaveRefusedError'
	}
}

/** Somebody saved the scene after the version being published. */
export class NewerSaveError extends Error {
	constructor() {
		super(
			'This scene was saved elsewhere since you opened it. Reload the page to see what changed, then publish.'
		)
		this.name = 'NewerSaveError'
	}
}

/**
 * Whether the live GLB is what a publish of the saved scene would ship.
 * Exactly equal, where the status compares leniently: a description from
 * before it named the bakes cannot say the live GLB carries them.
 */
const liveModelFits = (
	published: string | null | undefined,
	current: string | null
) => current !== null && published === current

/** A publish without a GLB, of a scene whose live one no longer fits it. */
export class ModelFileRequiredError extends Error {
	constructor() {
		super(
			'The published model does not match the saved scene. Publish it with its model.'
		)
		this.name = 'ModelFileRequiredError'
	}
}

export const sceneSettingsService = new SceneSettingsService()
