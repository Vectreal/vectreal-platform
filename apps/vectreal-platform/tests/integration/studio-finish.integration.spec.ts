/**
 * Asks a real Postgres what the server does with the studio finish now that
 * it stays on the author's device: a save describes what the saved scene's
 * finish would be made from, which keys the device's copy, and never links a
 * finish. A finish an older release stored stays linked, apart from the
 * model and off every embed, until it is removed as its own step.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at:
 *
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 *
 * Every row it creates is namespaced by a fresh uuid and dropped in `afterAll`.
 */

import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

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

describe('the studio finish and the server', () => {
	let schema: Schema
	let db: Db
	let sceneSettingsService: Service['sceneSettingsService']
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

	const save = (
		sceneId: string,
		sceneAssetIds: string[],
		settings: Partial<SceneSettings> = {}
	) =>
		sceneSettingsService.saveSceneSettingsFromAssetIds({
			sceneId,
			projectId,
			userId: ownerId,
			meta: { name: 'Chair', description: '', thumbnailUrl: '' },
			settings: settings as SceneSettings,
			sceneAssetIds,
			optimizationSettings: balancedPreset
		})

	const publish = async (sceneId: string) =>
		sceneSettingsService.publishSceneFromAssetId({
			sceneId,
			projectId,
			userId: ownerId,
			publishedAssetId: await makeAsset('published.glb')
		})

	const isCurrent = async (sceneId: string) =>
		(await sceneSettingsService.getSceneStats(sceneId))?.publishedIsCurrent

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		;({ sceneSettingsService } =
			await import('../../app/lib/domain/scene/server/scene-settings-service.server'))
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

	const reports = { occlusion: { baked: ['body'], skipped: [] } }
	const baked = {
		lights: [{ role: 'key' as const, azimuth: 30 }],
		bake: { lights: true }
	}

	const sourceOf = (sceneId: string) =>
		sceneSettingsService.readSceneFinishSource(sceneId)

	/**
	 * A saved draft carrying a finish as a release before the finish moved to
	 * the device stored it: linked under its own role, recorded against the
	 * scene as saved.
	 */
	const draftWithStoredFinish = async () => {
		const sceneId = randomUUID()
		const model = [
			await makeAsset('scene.gltf'),
			await makeAsset('textures/diffuse.png')
		]
		await save(sceneId, model, { lighting: baked })
		const finishId = await makeAsset('studio-finish.glb')
		const [row] = await db
			.select({ id: schema.sceneSettings.id })
			.from(schema.sceneSettings)
			.where(eq(schema.sceneSettings.sceneId, sceneId))
		await db.insert(schema.sceneAssets).values({
			sceneSettingsId: row.id,
			assetId: finishId,
			usageType: 'studio-finish'
		})
		await db
			.update(schema.sceneSettings)
			.set({
				studioFinish: {
					source: (await sourceOf(sceneId))!,
					reports,
					unencoded: true
				}
			})
			.where(eq(schema.sceneSettings.sceneId, sceneId))
		return { sceneId, model, finishId }
	}

	const linkedFinishIds = async (sceneId: string) => {
		const rows = await db
			.select({ assetId: schema.sceneAssets.assetId })
			.from(schema.sceneAssets)
			.innerJoin(
				schema.sceneSettings,
				eq(schema.sceneSettings.id, schema.sceneAssets.sceneSettingsId)
			)
			.where(eq(schema.sceneSettings.sceneId, sceneId))
		const finishes = await db
			.select({ id: schema.assets.id, name: schema.assets.name })
			.from(schema.assets)
		const names = new Map(finishes.map(({ id, name }) => [id, name]))
		return rows
			.map(({ assetId }) => assetId)
			.filter((id) => names.get(id) === 'studio-finish.glb')
	}

	it('describes the saved scene by its model and its bakes', async () => {
		const sceneId = randomUUID()
		const model = [await makeAsset('scene.gltf')]
		await save(sceneId, model, { lighting: baked })

		const source = JSON.parse((await sourceOf(sceneId))!)
		expect(source.model).toEqual([...model].sort())
		expect(source.bakes).toEqual(expect.any(String))
	})

	// The device keys its finish by what the save answered, read in the
	// save's own transaction, so a save beside it cannot answer for it.
	it('answers a save with what the scene it saved is described as', async () => {
		const sceneId = randomUUID()
		const model = [await makeAsset('scene.gltf')]

		const saved = await save(sceneId, model, { lighting: baked })

		expect(saved.finishSource).toBe(await sourceOf(sceneId))
		expect(saved.finishSource).not.toBeNull()
		const unchanged = await save(sceneId, model, { lighting: baked })
		expect(unchanged.finishSource).toBe(saved.finishSource)
	})

	it('describes it anew once a baked light moves', async () => {
		const sceneId = randomUUID()
		const model = [await makeAsset('scene.gltf')]
		await save(sceneId, model, { lighting: baked })
		const before = await sourceOf(sceneId)

		await save(sceneId, model, {
			lighting: { ...baked, lights: [{ role: 'key', azimuth: 31 }] }
		})

		expect(await sourceOf(sceneId)).not.toBe(before)
	})

	// A codec switch republishes the same finish, so it must keep its key.
	it('describes it the same through a change to how publishing encodes it', async () => {
		const sceneId = randomUUID()
		const model = [await makeAsset('scene.gltf')]
		await save(sceneId, model, { lighting: baked })
		const before = await sourceOf(sceneId)

		await save(sceneId, model, {
			lighting: baked,
			presentation: { compressTexturesForGpu: false }
		})

		expect(await sourceOf(sceneId)).toBe(before)
	})

	it('describes nothing for a scene with no saved settings', async () => {
		expect(await sourceOf(randomUUID())).toBeNull()
	})

	it('links no finish on a save', async () => {
		const sceneId = randomUUID()
		await save(sceneId, [await makeAsset('scene.gltf')], { lighting: baked })

		expect(await linkedFinishIds(sceneId)).toEqual([])
	})

	// Removing a stored finish is its own approved step, never a side effect.
	it('keeps a finish an older release stored linked through later saves', async () => {
		const { sceneId, model, finishId } = await draftWithStoredFinish()

		await save(sceneId, model, {
			lighting: baked,
			presentation: { showInfoPopover: true }
		})

		expect(await linkedFinishIds(sceneId)).toEqual([finishId])
	})

	// A model change relinks the scene's assets and collects what it dropped:
	// the path that would delete a stored finish if it stopped carrying it.
	it('keeps a stored finish linked, and its file, through a save with a new model', async () => {
		const { deleteAssets } =
			await import('../../app/lib/domain/asset/asset-storage.server')
		const { sceneId, model, finishId } = await draftWithStoredFinish()
		vi.mocked(deleteAssets).mockClear()

		await save(sceneId, [model[0], await makeAsset('textures/edited.png')], {
			lighting: baked
		})

		expect(await linkedFinishIds(sceneId)).toEqual([finishId])
		const deleted = vi.mocked(deleteAssets).mock.calls.flatMap(([ids]) => ids)
		expect(deleted).not.toContain(finishId)
		const [row] = await db
			.select({ id: schema.assets.id })
			.from(schema.assets)
			.where(eq(schema.assets.id, finishId))
		expect(row?.id).toBe(finishId)
	})

	it('resolves a stored finish while the scene is as it was saved, apart from the model', async () => {
		const { sceneId, finishId } = await draftWithStoredFinish()

		const finish = await sceneSettingsService.resolveSceneFinish(sceneId)
		expect(finish).toMatchObject({ asset: { id: finishId }, reports })
		const { assets: modelAssets } =
			await sceneSettingsService.getSceneAssetRecords(sceneId)
		expect(modelAssets.map(({ id }) => id)).not.toContain(finishId)
	})

	it('retires a stored finish once a baked light moves', async () => {
		const { sceneId, model } = await draftWithStoredFinish()

		await save(sceneId, model, {
			lighting: { ...baked, lights: [{ role: 'key', azimuth: 31 }] }
		})

		expect(await sceneSettingsService.resolveSceneFinish(sceneId)).toBeNull()
	})

	it('keeps a stored finish out of what a settings-only save relinks as the model', async () => {
		const { sceneId, finishId } = await draftWithStoredFinish()

		const stored = await db.transaction((tx) =>
			sceneSettingsService.readSceneSettingsWithin(tx, sceneId)
		)

		expect(stored?.sceneAssetIds).not.toContain(finishId)
	})

	// The embed's asset policy serves what this lists, so leaving it out here
	// is what keeps the finish off every embed.
	it('keeps a stored finish off the assets an embed is served from', async () => {
		const { sceneId, finishId } = await draftWithStoredFinish()

		const settingsData =
			await sceneSettingsService.getSceneSettingsWithAssetRefs(sceneId, {
				includeGltfJson: false
			})

		expect(settingsData?.assets.map(({ id }) => id)).not.toContain(finishId)
	})

	it('leaves a published scene current, since the published file is not the finish', async () => {
		const { sceneId } = await draftWithStoredFinish()
		await publish(sceneId)

		expect(await isCurrent(sceneId)).toBe(true)
	})
})
