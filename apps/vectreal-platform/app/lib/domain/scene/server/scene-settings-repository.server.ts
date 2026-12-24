import { and, eq, inArray, ne, notInArray, sql } from 'drizzle-orm'

import { getDbClient } from '../../../../db/client'
import * as dbSchema from '../../../../db/schema'
import {
	assets,
	sceneAssets,
	sceneHotspots,
	scenePublished,
	scenePublishedAssets,
	sceneSettings
} from '../../../../db/schema'
import {
	SceneSettingsUpsertInput,
	SceneSettingsWithAssets
} from '../../../../types/api'
import { SCENE_ASSET_ROLE, sceneAssetRole } from '../scene-asset-roles'
import { withSceneCameraKinds } from '../scene-camera'
import { columnBackedSceneSettings } from '../scene-settings-comparison'
import { withVectorTuples } from '../scene-vector'

import type {
	EverySceneSettingsSection,
	SceneSettingsKey
} from '../scene-settings-sections'
import type { HotspotDefinition } from '@vctrl/core'
import type { ExtractTablesWithRelations } from 'drizzle-orm'
import type { PgTransaction } from 'drizzle-orm/pg-core'
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'

export type SceneSettingsTransaction = PgTransaction<
	PostgresJsQueryResultHKT,
	typeof dbSchema,
	ExtractTablesWithRelations<typeof dbSchema>
>

type SceneSettingsRow = typeof sceneSettings.$inferSelect

/** Every section but the markers, as a settings row or a live copy stores them. */
type StoredSceneSections = Partial<
	Pick<SceneSettingsRow, Exclude<SceneSettingsKey, 'hotspots'>>
>

/**
 * Maps a DB row, or a live copy's sections, to a SceneSettings object.
 *
 * The single source of truth for the read direction. It names every section,
 * so a section added to `SceneSettings` fails to compile here until it is read
 * from its column.
 *
 * hotspots are stored in a separate table and must be merged in by the caller.
 * DB nullable JSON columns are coerced from null → undefined.
 */
export function rowToSceneSettings(
	row: StoredSceneSections,
	hotspots: HotspotDefinition[] = []
): EverySceneSettingsSection {
	return {
		animation: row.animation ?? undefined,
		bounds: row.bounds ?? undefined,
		// The embed manifest reads this, not `withSceneSettingsDefaults`.
		camera: row.camera
			? withSceneCameraKinds(withVectorTuples(row.camera))
			: undefined,
		controls: row.controls ?? undefined,
		environment: row.environment ?? undefined,
		lighting: row.lighting ?? undefined,
		interactions: row.interactions ?? undefined,
		normalization: row.normalization ?? undefined,
		presentation: row.presentation ?? undefined,
		shadows: row.shadows ?? undefined,
		materials: row.materials ?? undefined,
		hotspots: hotspots.length > 0 ? hotspots : undefined
	}
}

export async function getSceneSettingsBySceneId(
	tx: SceneSettingsTransaction,
	sceneId: string
) {
	const settings = await tx
		.select()
		.from(sceneSettings)
		.where(eq(sceneSettings.sceneId, sceneId))
		.limit(1)

	return settings[0] || null
}

export async function getSceneSettingsWithAssetsRow(
	tx: SceneSettingsTransaction,
	sceneId: string
): Promise<SceneSettingsWithAssets | null> {
	const settings = await getSceneSettingsBySceneId(tx, sceneId)
	if (!settings) return null

	const sceneAssetsData = await tx
		.select({ asset: assets, usageType: sceneAssets.usageType })
		.from(sceneAssets)
		.innerJoin(assets, eq(sceneAssets.assetId, assets.id))
		.where(eq(sceneAssets.sceneSettingsId, settings.id))
		// One version is one manifest, byte for byte: its ETag names the version.
		.orderBy(assets.id)

	// The one place links are read, so the kept original and the studio finish
	// are told apart here and no reader downstream can take them for the model.
	const roleOf = (sa: (typeof sceneAssetsData)[number]) =>
		sceneAssetRole(sa.usageType, sa.asset.name)
	return {
		settings,
		assets: sceneAssetsData
			.filter((sa) => roleOf(sa) === SCENE_ASSET_ROLE.model)
			.map((sa) => sa.asset),
		sourceAsset:
			sceneAssetsData.find((sa) => roleOf(sa) === SCENE_ASSET_ROLE.source)
				?.asset ?? null,
		finishAsset:
			sceneAssetsData.find((sa) => roleOf(sa) === SCENE_ASSET_ROLE.finish)
				?.asset ?? null
	}
}

/**
 * A scene's publication, as far as what visitors see around the GLB goes: its
 * live copy with the files that uses, or `live: null` when it has none and the
 * saved scene is what they see. Null for a scene that is not published.
 */
export async function getPublicationCopy(
	tx: SceneSettingsTransaction,
	sceneId: string
) {
	const [row] = await tx
		.select({
			copy: scenePublished.liveCopy,
			updatedAt: scenePublished.liveCopyUpdatedAt
		})
		.from(scenePublished)
		.where(eq(scenePublished.sceneId, sceneId))
		.limit(1)
	if (!row) return null
	if (!row.copy) return { live: null }

	const { copy, updatedAt } = row
	const files = await tx
		.select({ asset: assets })
		.from(scenePublishedAssets)
		.innerJoin(assets, eq(scenePublishedAssets.assetId, assets.id))
		.where(eq(scenePublishedAssets.sceneId, sceneId))
		// As the saved scene's, so taking the copy changes no manifest.
		.orderBy(assets.id)

	return {
		live: {
			meta: {
				name: copy.name,
				description: copy.description ?? '',
				thumbnailUrl: copy.thumbnailUrl ?? ''
			},
			settings: rowToSceneSettings(copy.settings, copy.settings.hotspots),
			settingsUpdatedAt: updatedAt,
			optimizationSettings: copy.optimizationSettings,
			assets: files.map(({ asset }) => asset)
		}
	}
}

function buildSceneSettingsValues(params: SceneSettingsUpsertInput) {
	return {
		sceneId: params.sceneId,
		createdBy: params.createdBy,
		...columnBackedSceneSettings(params.settings)
	}
}

/**
 * What a scene links: every asset, and which of them are its kept original
 * and its studio finish.
 */
export async function getSceneAssetLinks(
	tx: SceneSettingsTransaction,
	sceneSettingsId: string
): Promise<{
	assetIds: string[]
	sourceAssetId: string | null
	finishAssetId: string | null
}> {
	const links = await tx
		.select({
			assetId: sceneAssets.assetId,
			usageType: sceneAssets.usageType,
			name: assets.name
		})
		.from(sceneAssets)
		.innerJoin(assets, eq(sceneAssets.assetId, assets.id))
		.where(eq(sceneAssets.sceneSettingsId, sceneSettingsId))
	const linked = (role: string) =>
		links.find((link) => sceneAssetRole(link.usageType, link.name) === role)
			?.assetId ?? null

	return {
		assetIds: links.map((link) => link.assetId),
		sourceAssetId: linked(SCENE_ASSET_ROLE.source),
		finishAssetId: linked(SCENE_ASSET_ROLE.finish)
	}
}

/**
 * Whether `sceneId` uses `assetId`: its saved scene links it in `scene_assets`,
 * or its live copy does in `scene_published_assets`.
 *
 * Assets are de-duplicated per project by content hash (see
 * `uploadSceneAssets`), so the same asset row can legitimately be shared by
 * multiple scenes - the asset's `metadata.sceneId` only records the scene
 * that happened to create the row first and must not be used for
 * authorization.
 */
export async function isAssetLinkedToScene(
	assetId: string,
	sceneId: string
): Promise<boolean> {
	const db = getDbClient()
	const [saved, live] = await Promise.all([
		db
			.select({ assetId: sceneAssets.assetId })
			.from(sceneAssets)
			.innerJoin(
				sceneSettings,
				eq(sceneAssets.sceneSettingsId, sceneSettings.id)
			)
			.where(
				and(
					eq(sceneAssets.assetId, assetId),
					eq(sceneSettings.sceneId, sceneId)
				)
			)
			.limit(1),
		db
			.select({ assetId: scenePublishedAssets.assetId })
			.from(scenePublishedAssets)
			.where(
				and(
					eq(scenePublishedAssets.assetId, assetId),
					eq(scenePublishedAssets.sceneId, sceneId)
				)
			)
			.limit(1)
	])

	return saved.length > 0 || live.length > 0
}

export async function upsertSceneSettings(
	tx: SceneSettingsTransaction,
	params: SceneSettingsUpsertInput
) {
	const insertValues = buildSceneSettingsValues(params)
	const { sceneId: _, ...updateValues } = insertValues

	const [newSettings] = await tx
		.insert(sceneSettings)
		.values(insertValues)
		.onConflictDoUpdate({
			target: sceneSettings.sceneId,
			set: { ...updateValues, updatedAt: new Date() }
		})
		.returning()

	return newSettings
}

/** The links a scene keeps beside its model, by role; null links nothing. */
export interface SceneAssetExtras {
	sourceAssetId?: string | null
	finishAssetId?: string | null
}

export async function linkSceneAssets(
	tx: SceneSettingsTransaction,
	sceneSettingsId: string,
	assetIds: string[],
	{ sourceAssetId = null, finishAssetId = null }: SceneAssetExtras = {}
) {
	const extra = (assetId: string | null, usageType: string) =>
		assetId ? [{ sceneSettingsId, assetId, usageType }] : []
	const links = [
		...assetIds.map((assetId) => ({
			sceneSettingsId,
			assetId,
			usageType: SCENE_ASSET_ROLE.model
		})),
		...extra(sourceAssetId, SCENE_ASSET_ROLE.source),
		...extra(finishAssetId, SCENE_ASSET_ROLE.finish)
	]
	if (links.length === 0) return

	await tx.insert(sceneAssets).values(links)
}

export async function replaceSceneAssets(
	tx: SceneSettingsTransaction,
	sceneSettingsId: string,
	assetIds: string[],
	extras: SceneAssetExtras = {}
) {
	await tx
		.delete(sceneAssets)
		.where(eq(sceneAssets.sceneSettingsId, sceneSettingsId))

	await linkSceneAssets(tx, sceneSettingsId, assetIds, extras)
}

// ---------------------------------------------------------------------------
// Hotspot CRUD
// ---------------------------------------------------------------------------

export async function getHotspotsBySceneSettingsId(
	tx: SceneSettingsTransaction,
	sceneSettingsId: string
): Promise<HotspotDefinition[]> {
	const rows = await tx
		.select()
		.from(sceneHotspots)
		.where(eq(sceneHotspots.sceneSettingsId, sceneSettingsId))
		// `id` only breaks the tie between hotspots authored in the same write,
		// so a list can never reshuffle itself between two reads.
		.orderBy(
			sceneHotspots.sequenceIndex,
			sceneHotspots.createdAt,
			sceneHotspots.id
		)

	return rows.map((r) => ({
		id: r.id,
		name: r.name,
		// `||`, not `??`: a row written before the parser normalized an empty
		// string can hold '', and reading that back as '' would report the scene
		// dirty against a client that sends `undefined` for the same emptiness.
		body: r.body || undefined,
		linkUrl: r.linkUrl || undefined,
		worldPosition: [r.worldPositionX, r.worldPositionY, r.worldPositionZ] as [
			number,
			number,
			number
		],
		linkedCameraId: r.linkedCameraId ?? undefined,
		linkedAnimationClipId: r.linkedAnimationClipId ?? undefined,
		visible: r.visible,
		internalOnly: r.internalOnly,
		sequenceIndex: r.sequenceIndex ?? undefined,
		stylePreset: r.stylePreset,
		payloadUrl: r.payloadUrl ?? undefined,
		occlusionEnabled: r.occlusionEnabled,
		clickableWhenOccluded: r.clickableWhenOccluded
	}))
}

/**
 * The ids among `ids` that a hotspot of another scene already has. The key is
 * global, so a marker copied from one scene into another arrives with an id
 * that is taken.
 */
export async function findHotspotIdsOwnedElsewhere(
	tx: SceneSettingsTransaction,
	ids: string[],
	sceneSettingsId: string | undefined
): Promise<string[]> {
	if (ids.length === 0) return []
	const rows = await tx
		.select({ id: sceneHotspots.id })
		.from(sceneHotspots)
		.where(
			and(
				inArray(sceneHotspots.id, ids),
				sceneSettingsId === undefined
					? undefined
					: ne(sceneHotspots.sceneSettingsId, sceneSettingsId)
			)
		)
	return rows.map((row) => row.id)
}

export async function replaceHotspots(
	tx: SceneSettingsTransaction,
	sceneSettingsId: string,
	hotspots: HotspotDefinition[]
): Promise<void> {
	const scopedToScene = eq(sceneHotspots.sceneSettingsId, sceneSettingsId)
	const survivingIds = hotspots.map((h) => h.id)

	// Rows that survive the save are updated in place rather than deleted and
	// reinserted, so `createdAt` keeps recording when the hotspot was authored,
	// which is what unsequenced hotspots are ordered by. notInArray rejects an
	// empty list, and a save that keeps nothing is a full clear anyway.
	await tx
		.delete(sceneHotspots)
		.where(
			survivingIds.length === 0
				? scopedToScene
				: and(scopedToScene, notInArray(sceneHotspots.id, survivingIds))
		)

	if (hotspots.length === 0) return

	const written = await tx
		.insert(sceneHotspots)
		.values(
			hotspots.map((h) => ({
				id: h.id,
				sceneSettingsId,
				name: h.name,
				body: h.body ?? null,
				linkUrl: h.linkUrl ?? null,
				worldPositionX: h.worldPosition[0],
				worldPositionY: h.worldPosition[1],
				worldPositionZ: h.worldPosition[2],
				linkedCameraId: h.linkedCameraId ?? null,
				linkedAnimationClipId: h.linkedAnimationClipId ?? null,
				visible: h.visible,
				internalOnly: h.internalOnly,
				sequenceIndex: h.sequenceIndex ?? null,
				stylePreset: h.stylePreset,
				payloadUrl: h.payloadUrl ?? null,
				occlusionEnabled: h.occlusionEnabled ?? true,
				clickableWhenOccluded: h.clickableWhenOccluded ?? false
			}))
		)
		.onConflictDoUpdate({
			target: sceneHotspots.id,
			// `id` is the global primary key, so a conflict can land on a row the
			// scene-scoped delete never saw because it belongs to another scene.
			// Postgres evaluates setWhere under the same row lock as the conflict
			// resolution, which a pre-check select could not; a row it blocks is
			// left untouched and omitted from `returning`.
			setWhere: scopedToScene,
			set: {
				name: sql`excluded.name`,
				body: sql`excluded.body`,
				linkUrl: sql`excluded.link_url`,
				worldPositionX: sql`excluded.world_position_x`,
				worldPositionY: sql`excluded.world_position_y`,
				worldPositionZ: sql`excluded.world_position_z`,
				linkedCameraId: sql`excluded.linked_camera_id`,
				linkedAnimationClipId: sql`excluded.linked_animation_clip_id`,
				visible: sql`excluded.visible`,
				internalOnly: sql`excluded.internal_only`,
				sequenceIndex: sql`excluded.sequence_index`,
				stylePreset: sql`excluded.style_preset`,
				payloadUrl: sql`excluded.payload_url`,
				occlusionEnabled: sql`excluded.occlusion_enabled`,
				clickableWhenOccluded: sql`excluded.clickable_when_occluded`,
				updatedAt: new Date()
			}
		})
		.returning({ id: sceneHotspots.id })

	if (written.length !== hotspots.length) {
		const writtenIds = new Set(written.map((row) => row.id))
		const collidedIds = survivingIds.filter((id) => !writtenIds.has(id))

		throw new Error(
			`Hotspot id(s) already belong to a different scene: ${collidedIds.join(', ')}`
		)
	}
}
