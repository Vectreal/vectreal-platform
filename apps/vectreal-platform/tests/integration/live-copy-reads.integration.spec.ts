/**
 * A live scene with a later save: every read a visitor's page makes answers
 * from the live copy, and from the saved scene when there is none.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at; see
 * `asset-reference-counting.integration.spec.ts`.
 */

import { randomUUID } from 'node:crypto'

import { PERSISTED_BAKE_FILENAME, SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { hotspotArtworkFileName } from '../../app/lib/domain/scene/hotspot-artwork'

import type { LiveSceneCopy } from '../../app/lib/domain/scene/live-scene-copy'

vi.mock('@supabase/supabase-js', () => ({
	createClient: () => ({
		storage: {
			getBucket: async () => ({ data: { name: 'assets' }, error: null }),
			from: () => ({
				download: async (path: string) => ({
					data: new Blob([path]),
					error: null
				})
			})
		}
	})
}))

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>

const load = async () => ({
	...(await import('../../app/lib/domain/scene/server/scene-manifest.server')),
	...(await import('../../app/lib/domain/scene/server/scene-preview-repository.server')),
	...(await import('../../app/lib/domain/scene/server/scene-settings-repository.server')),
	...(await import('../../app/lib/domain/scene/server/scene-settings-service.server')),
	...(await import('../../app/lib/domain/embed/embed-asset-serving.server')),
	...(await import('../../app/lib/domain/embed/oembed-scene.server'))
})

describe('what visitors get of a live scene', () => {
	let schema: Schema
	let db: Db
	let app: Awaited<ReturnType<typeof load>>

	const ownerId = randomUUID()
	const organizationId = randomUUID()
	const projectId = randomUUID()
	const folderId = randomUUID()
	const sceneId = randomUUID()
	const settingsId = randomUUID()
	const glb = randomUUID()
	const files = () => ({
		bake: randomUUID(),
		thumbnail: randomUUID(),
		artwork: randomUUID()
	})
	const live = files()
	const saved = files()

	const thumbnailUrl = (id: string) => `/api/scenes/${sceneId}/thumbnail/${id}`
	const settingsWith = (bake: string, position: number) => ({
		camera: {
			// Untagged and as an object, both of which a read repairs.
			cameras: [
				{
					cameraId: 'main',
					name: 'Main',
					position: { x: position, y: 0, z: 0 }
				}
			]
		} as never,
		presentation: { showLoadingThumbnail: true },
		shadows: { baked: { assetId: bake, signature: 's' } }
	})
	const marker = (name: string, artwork: string | null) => ({
		id: randomUUID(),
		name,
		worldPosition: [0, 0, 0] as [number, number, number],
		visible: true,
		internalOnly: artwork === null,
		stylePreset: 'default' as const,
		payloadUrl: artwork ? `/api/scenes/${sceneId}/assets/${artwork}` : undefined
	})
	const copy: LiveSceneCopy = {
		name: 'Live name',
		description: null,
		thumbnailUrl: thumbnailUrl(live.thumbnail),
		settings: {
			...settingsWith(live.bake, 1),
			hotspots: [marker('Live', live.artwork), marker('Internal', null)]
		},
		optimizationSettings: null
	}
	const liveSince = new Date('2026-06-01T10:00:00.000Z')
	const savedAt = new Date('2026-07-01T10:00:00.000Z')

	const takeCopy = async () => {
		await db
			.update(schema.scenePublished)
			.set({ liveCopy: copy, liveCopyUpdatedAt: liveSince })
			.where(eq(schema.scenePublished.sceneId, sceneId))
		await db
			.insert(schema.scenePublishedAssets)
			.values(Object.values(live).map((assetId) => ({ sceneId, assetId })))
	}
	const dropCopy = async () => {
		await db
			.update(schema.scenePublished)
			.set({ liveCopy: null, liveCopyUpdatedAt: null })
			.where(eq(schema.scenePublished.sceneId, sceneId))
		await db
			.delete(schema.scenePublishedAssets)
			.where(eq(schema.scenePublishedAssets.sceneId, sceneId))
	}

	const manifest = async () => {
		const published = await app.getPublishedScenePreview(projectId, sceneId)
		return app.buildEmbedSceneManifest(
			sceneId,
			app.toPublishedModelRow(published!),
			(id) => `/files/${id}`
		)
	}
	const fetched = async (assetId: string) => {
		const published = await app.getPublishedScenePreview(projectId, sceneId)
		const response = await app.servePublishedEmbedAsset(
			new Request('https://vectreal.test'),
			{ sceneId, assetId },
			published!
		)
		return response.status
	}

	beforeAll(async () => {
		process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321'
		process.env.SUPABASE_SECRET_KEY ??= 'integration-test-key'
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		app = await load()

		await db
			.insert(schema.users)
			.values({ id: ownerId, email: `${ownerId}@smoke.test`, name: 'Owner' })
		await db
			.insert(schema.organizations)
			.values({ id: organizationId, name: 'Smoke', ownerId })
		await db.insert(schema.projects).values({
			id: projectId,
			organizationId,
			name: 'Smoke',
			slug: `smoke-${projectId}`
		})
		await db
			.insert(schema.folders)
			.values({ id: folderId, projectId, name: 'Scene Assets' })
		const file = (id: string, name: string, fileSize: number) => ({
			id,
			folderId,
			name,
			type: 'texture' as const,
			filePath: `smoke/${id}`,
			mimeType: 'image/png',
			fileSize,
			ownerId
		})
		await db
			.insert(schema.assets)
			.values([
				file(glb, 'scene.glb', 1000),
				file(live.bake, PERSISTED_BAKE_FILENAME, 10),
				file(live.thumbnail, SCENE_THUMBNAIL_FILENAME, 5),
				file(
					live.artwork,
					hotspotArtworkFileName(randomUUID(), 'image/png'),
					1
				),
				file(
					saved.artwork,
					hotspotArtworkFileName(randomUUID(), 'image/png'),
					1
				),
				file(saved.bake, PERSISTED_BAKE_FILENAME, 200),
				file(saved.thumbnail, SCENE_THUMBNAIL_FILENAME, 100)
			])
		await db.insert(schema.scenes).values({
			id: sceneId,
			projectId,
			name: 'Saved name',
			thumbnailUrl: thumbnailUrl(saved.thumbnail),
			status: 'published'
		})
		await db.insert(schema.sceneSettings).values({
			id: settingsId,
			sceneId,
			createdBy: ownerId,
			updatedAt: savedAt,
			...settingsWith(saved.bake, 2)
		})
		await db.insert(schema.sceneAssets).values(
			Object.values(saved).map((assetId) => ({
				sceneSettingsId: settingsId,
				assetId
			}))
		)
		const { payloadUrl, name, id, stylePreset } = marker('Saved', saved.artwork)
		await db
			.insert(schema.sceneHotspots)
			.values({
				id,
				name,
				payloadUrl,
				stylePreset,
				sceneSettingsId: settingsId
			})
		await db.insert(schema.sceneStats).values({ sceneId, createdBy: ownerId })
		await db
			.insert(schema.scenePublished)
			.values({ sceneId, assetId: glb, publishedBy: ownerId })
	})

	afterAll(async () => {
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, organizationId))
		await db.delete(schema.users).where(inArray(schema.users.id, [ownerId]))
	})

	it('comes from the live copy, the name, settings, files and time alike', async () => {
		await takeCopy()
		try {
			const body = await manifest()

			expect(body.meta).toEqual({
				name: 'Live name',
				description: '',
				thumbnailUrl: thumbnailUrl(live.thumbnail)
			})
			expect(body.settingsUpdatedAt).toBe(liveSince.toISOString())
			expect(Object.keys(body.assetRefs ?? {}).sort()).toEqual(
				[live.bake, live.thumbnail].sort()
			)
			// The repairs a saved scene gets on read apply to the copy too.
			expect(body.settings?.camera?.cameras?.[0]).toMatchObject({
				position: [1, 0, 0],
				kind: 'scene'
			})

			// Redacted as it is served, and the marker visitors see keeps its own
			// picture.
			expect(body.settings?.hotspots).toHaveLength(1)
			expect(body.settings?.hotspots?.[0]).toMatchObject({
				name: 'Live',
				payloadUrl: `/files/${live.artwork}`
			})

			for (const id of Object.values(live)) expect(await fetched(id)).toBe(200)
			for (const id of Object.values(saved)) expect(await fetched(id)).toBe(404)

			expect(await app.findOEmbedScene(projectId, sceneId)).toEqual({
				found: true,
				title: 'Live name'
			})
			expect(
				(await app.sceneSettingsService.getSceneStats(sceneId))?.sideAssetBytes
			).toBe(16)
		} finally {
			await dropCopy()
		}
	})

	it('lets a member fetch what either version uses, and nothing else', async () => {
		await takeCopy()
		try {
			for (const id of [...Object.values(live), ...Object.values(saved)]) {
				expect(await app.isAssetLinkedToScene(id, sceneId)).toBe(true)
			}
			expect(await app.isAssetLinkedToScene(live.bake, randomUUID())).toBe(
				false
			)
		} finally {
			await dropCopy()
		}
		expect(await app.isAssetLinkedToScene(live.bake, sceneId)).toBe(false)
	})

	it('comes from the saved scene when there is no copy', async () => {
		const body = await manifest()

		expect(body.meta?.name).toBe('Saved name')
		expect(body.settingsUpdatedAt).toBe(savedAt.toISOString())
		expect(Object.keys(body.assetRefs ?? {}).sort()).toEqual(
			[saved.bake, saved.thumbnail].sort()
		)
		expect(body.settings?.hotspots?.map(({ name }) => name)).toEqual(['Saved'])
		expect(await fetched(saved.bake)).toBe(200)
		expect(await fetched(live.bake)).toBe(404)
		expect(await app.findOEmbedScene(projectId, sceneId)).toMatchObject({
			title: 'Saved name'
		})
		expect(
			(await app.sceneSettingsService.getSceneStats(sceneId))?.sideAssetBytes
		).toBe(301)
	})

	// A visitor's request may read the publication, then this, with an
	// unpublish in between. The copy is gone by then, the private save is not.
	it('is nothing once unpublished, except for a member', async () => {
		const published = await app.getPublishedScenePreview(projectId, sceneId)
		const [row] = await db
			.delete(schema.scenePublished)
			.where(eq(schema.scenePublished.sceneId, sceneId))
			.returning()
		try {
			const body = await app.buildEmbedSceneManifest(
				sceneId,
				app.toPublishedModelRow(published!),
				(id) => `/files/${id}`
			)
			expect(body).toMatchObject({ meta: null, settings: null, assetRefs: {} })

			const draft = await app.sceneSettingsService.getLiveSceneSettings(
				sceneId,
				{ draft: 'saved' }
			)
			expect(draft?.meta?.name).toBe('Saved name')
		} finally {
			await db.insert(schema.scenePublished).values(row)
		}
	})

	it('is one moment: a private save landing during the read stays out', async () => {
		const service = app.sceneSettingsService
		const readMetadata = service.getSceneMetadata.bind(service)
		// The copy was looked for and is missing; the first private save lands now.
		const spy = vi
			.spyOn(service, 'getSceneMetadata')
			.mockImplementationOnce(async (id, executor) => {
				await takeCopy()
				await db
					.update(schema.scenes)
					.set({ name: 'Private name' })
					.where(eq(schema.scenes.id, sceneId))
				return readMetadata(id, executor)
			})
		try {
			const read = await service.getLiveSceneSettings(sceneId)
			expect(read?.meta?.name).toBe('Saved name')
		} finally {
			spy.mockRestore()
			await dropCopy()
			await db
				.update(schema.scenes)
				.set({ name: 'Saved name' })
				.where(eq(schema.scenes.id, sceneId))
		}
	})
})
