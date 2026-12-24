/**
 * Asks a real Postgres whether the server can tell a published file from the
 * saved scene it no longer matches.
 *
 * A publish records what its GLB was made from on `scene_published`, and the
 * stats every publisher surface reads compare that with the saved scene. A
 * mocked repository would only agree with itself about which links count as
 * the model, so the saves and publishes here run for real.
 *
 * `deleteAssets` is spied rather than executed: the Storage round trip is not
 * what these tests observe.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at:
 *
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 *
 * Every row it creates is namespaced by a fresh uuid and dropped in `afterAll`.
 */

import { randomUUID } from 'node:crypto'

import { PERSISTED_BAKE_FILENAME, SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
	buildHotspotArtworkUrl,
	hotspotArtworkFileName
} from '../../app/lib/domain/scene/hotspot-artwork'
import { saveAccess, sceneAccess } from './resolved-access'

import type { Optimizations, SceneSettings } from '@vctrl/core'

vi.mock(
	'../../app/lib/domain/asset/asset-storage.server',
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import('../../app/lib/domain/asset/asset-storage.server')
			>()
		return { ...actual, deleteAssets: vi.fn() }
	}
)

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type Service =
	typeof import('../../app/lib/domain/scene/server/scene-settings-service.server')
type Manifest =
	typeof import('../../app/lib/domain/scene/server/scene-manifest.server')

describe('whether the published file is current', () => {
	let schema: Schema
	let db: Db
	let sceneSettingsService: Service['sceneSettingsService']
	let buildSceneManifest: Manifest['buildSceneManifest']
	let balancedPreset: Optimizations

	const ownerId = randomUUID()
	const organizationId = randomUUID()
	const projectId = randomUUID()
	const assetFolderId = randomUUID()

	const makeAsset = async (name: string) => {
		const assetId = randomUUID()
		await db.insert(schema.assets).values({
			id: assetId,
			folderId: assetFolderId,
			name,
			type: 'model',
			filePath: `smoke/${assetId}/${name}`,
			fileSize: 1024,
			ownerId
		})
		return assetId
	}

	const save = async (
		sceneId: string,
		sceneAssetIds: string[],
		settings: Partial<SceneSettings> = {},
		optimizationSettings: Optimizations = balancedPreset
	) =>
		sceneSettingsService.saveSceneSettingsFromAssetIds({
			scene: await saveAccess({ sceneId, projectId }, ownerId),
			meta: { name: 'Chair', description: '', thumbnailUrl: '' },
			settings: settings as SceneSettings,
			sceneAssetIds,
			optimizationSettings
		})

	const publish = async (sceneId: string) =>
		sceneSettingsService.publishSceneFromAssetId({
			scene: await sceneAccess(sceneId, ownerId, 'scene:publish'),
			publishedAssetId: await makeAsset('published.glb')
		})

	const isCurrent = async (sceneId: string) =>
		(await sceneSettingsService.getSceneStats(sceneId))?.publishedIsCurrent

	/** A saved, published scene whose model is a document and a texture. */
	const publishedScene = async () => {
		const sceneId = randomUUID()
		const model = [
			await makeAsset('scene.gltf'),
			await makeAsset('textures/diffuse.png')
		]
		await save(sceneId, model)
		await publish(sceneId)
		return { sceneId, model }
	}

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		;({ sceneSettingsService } =
			await import('../../app/lib/domain/scene/server/scene-settings-service.server'))
		;({ buildSceneManifest } =
			await import('../../app/lib/domain/scene/server/scene-manifest.server'))
		;({ balancedPreset } = await import('../../app/constants/optimizations'))

		await db.insert(schema.users).values({
			id: ownerId,
			email: `owner-${ownerId}@smoke.test`,
			name: 'Owner'
		})
		await db
			.insert(schema.organizations)
			.values({ id: organizationId, name: `smoke-${organizationId}`, ownerId })
		await db.insert(schema.organizationMemberships).values({
			userId: ownerId,
			organizationId,
			role: 'owner'
		})
		await db.insert(schema.projects).values({
			id: projectId,
			organizationId,
			name: 'Smoke project',
			slug: `smoke-${projectId}`
		})
		await db
			.insert(schema.folders)
			.values({ id: assetFolderId, projectId, name: 'Scene Assets' })
	})

	afterAll(async () => {
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, organizationId))
		await db.delete(schema.users).where(eq(schema.users.id, ownerId))
	})

	it('is current right after a publish', async () => {
		const { sceneId } = await publishedScene()

		expect(await isCurrent(sceneId)).toBe(true)
	})

	// The case this exists for: a save after a publish, without republishing.
	it('is not once a save replaces part of the model, and a reload reads the same', async () => {
		const { sceneId, model } = await publishedScene()

		await save(sceneId, [model[0], await makeAsset('textures/diffuse.png')])

		expect(await isCurrent(sceneId)).toBe(false)
		const manifest = await buildSceneManifest(sceneId, (id) => `/assets/${id}`)
		expect(manifest.stats?.publishedIsCurrent).toBe(false)
	})

	it('is current again once the scene is republished', async () => {
		const { sceneId, model } = await publishedScene()
		await save(sceneId, [model[0], await makeAsset('textures/diffuse.png')])

		await publish(sceneId)

		expect(await isCurrent(sceneId)).toBe(true)
	})

	// Draco is applied at publish, so switching it leaves the document, and
	// with it every asset and setting, exactly as saved.
	it('is not once Draco alone is switched off', async () => {
		const { sceneId, model } = await publishedScene()

		await save(
			sceneId,
			model,
			{},
			{
				...balancedPreset,
				draco: { ...balancedPreset.draco, enabled: false }
			}
		)

		expect(await isCurrent(sceneId)).toBe(false)
	})

	it('stays current through a save of exactly what was published', async () => {
		const { sceneId, model } = await publishedScene()

		await save(sceneId, model)

		expect(await isCurrent(sceneId)).toBe(true)
	})

	it('is not once the GPU texture switch changes', async () => {
		const { sceneId, model } = await publishedScene()

		await save(sceneId, model, {
			presentation: { compressTexturesForGpu: false }
		})

		expect(await isCurrent(sceneId)).toBe(false)
	})

	// The bakes are inside the file; live lights are drawn by the embed.
	it('is not once a light the file has baked in moves, and stays through a live one', async () => {
		const { sceneId, model } = await publishedScene()
		const key = { role: 'key' as const, azimuth: 30 }

		await save(sceneId, model, { lighting: { lights: [key] } })
		expect(await isCurrent(sceneId)).toBe(true)

		const baked = { lights: [key], bake: { lights: true } }
		// Published baking nothing, the file has no light map to keep current.
		await save(sceneId, model, { lighting: baked })
		expect(await isCurrent(sceneId)).toBe(false)
		await publish(sceneId)
		await save(sceneId, model, {
			lighting: { ...baked, lights: [{ ...key, azimuth: 31 }] }
		})
		expect(await isCurrent(sceneId)).toBe(false)
	})

	// Embeds read settings live, so a saved setting is already published.
	it('stays current through a settings save, a new thumbnail and a new bake', async () => {
		const { sceneId, model } = await publishedScene()

		await save(
			sceneId,
			[
				...model,
				await makeAsset(SCENE_THUMBNAIL_FILENAME),
				await makeAsset(PERSISTED_BAKE_FILENAME)
			],
			{ presentation: { showInfoPopover: true } }
		)

		expect(await isCurrent(sceneId)).toBe(true)
	})

	/*
	  Read with the same stats, because the download size adds it to the
	  published file: what an embed fetches beside the GLB under the saved
	  settings. 1,024 bytes per file here (`makeAsset`).
	*/
	it('reports the bytes an embed fetches beside the model', async () => {
		const { sceneId, model } = await publishedScene()
		const bake = await makeAsset(PERSISTED_BAKE_FILENAME)
		const thumbnail = await makeAsset(SCENE_THUMBNAIL_FILENAME)

		await save(sceneId, [...model, bake, thumbnail], {
			shadows: { baked: { assetId: bake } },
			presentation: { showLoadingThumbnail: true }
		} as Partial<SceneSettings>)
		expect(
			(await sceneSettingsService.getSceneStats(sceneId))?.sideAssetBytes
		).toBe(2048)

		await save(sceneId, [...model, bake, thumbnail], {
			shadows: { baked: { assetId: bake } },
			presentation: { showLoadingThumbnail: false }
		} as Partial<SceneSettings>)
		expect(
			(await sceneSettingsService.getSceneStats(sceneId))?.sideAssetBytes
		).toBe(1024)

		// Marker artwork comes from the scene's stored hotspots.
		const hotspotId = randomUUID()
		const artwork = randomUUID()
		await db.insert(schema.assets).values({
			id: artwork,
			folderId: assetFolderId,
			name: hotspotArtworkFileName(hotspotId, 'image/png'),
			type: 'texture',
			mimeType: 'image/png',
			filePath: `smoke/${artwork}/artwork.png`,
			fileSize: 4096,
			ownerId
		})
		await save(sceneId, [...model, bake, thumbnail, artwork], {
			shadows: { baked: { assetId: bake } },
			presentation: { showLoadingThumbnail: false },
			hotspots: [
				{
					id: hotspotId,
					name: 'Badge',
					worldPosition: [0, 0, 0],
					visible: true,
					internalOnly: false,
					stylePreset: 'image',
					payloadUrl: buildHotspotArtworkUrl(sceneId, artwork)
				}
			]
		} as Partial<SceneSettings>)
		expect(
			(await sceneSettingsService.getSceneStats(sceneId))?.sideAssetBytes
		).toBe(1024 + 4096)
	})

	it('cannot say for a scene that is not published', async () => {
		const { sceneId } = await publishedScene()
		await sceneSettingsService.revokeScenePublication(
			await sceneAccess(sceneId, ownerId, 'scene:unpublish')
		)

		expect(await isCurrent(sceneId)).toBeNull()
	})

	it('reads a publish recorded before bakes were described as current', async () => {
		const { sceneId, model } = await publishedScene()
		const baked = {
			lights: [{ role: 'key' as const, azimuth: 30 }],
			bake: { lights: true }
		}
		await save(sceneId, model, { lighting: baked })
		await publish(sceneId)
		const [row] = await db
			.select({ sourceFingerprint: schema.scenePublished.sourceFingerprint })
			.from(schema.scenePublished)
			.where(eq(schema.scenePublished.sceneId, sceneId))
		const { bakes: _bakes, ...recorded } = JSON.parse(row.sourceFingerprint!)
		await db
			.update(schema.scenePublished)
			.set({ sourceFingerprint: JSON.stringify(recorded) })
			.where(eq(schema.scenePublished.sceneId, sceneId))

		expect(await isCurrent(sceneId)).toBe(true)
	})

	it('cannot say for a publish made before it was recorded', async () => {
		const { sceneId } = await publishedScene()
		await db
			.update(schema.scenePublished)
			.set({ sourceFingerprint: null })
			.where(eq(schema.scenePublished.sceneId, sceneId))

		expect(await isCurrent(sceneId)).toBeNull()
	})
})
