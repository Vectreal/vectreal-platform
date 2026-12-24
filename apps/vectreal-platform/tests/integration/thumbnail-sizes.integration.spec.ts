/**
 * A thumbnail's smaller sizes, from the upload that stores them to the save
 * that keeps them while they are linked and collects them once they are not.
 *
 * Driven through the scene route and the save service against a real
 * Postgres, since what is in question is which rows exist afterwards. Storage
 * is replaced: only the rows are in question.
 *
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */
import { randomUUID } from 'node:crypto'

import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildSceneThumbnailUrl } from '../../app/lib/domain/scene/scene-thumbnail-url'
import { saveAccess } from './resolved-access'

import type { Optimizations, SceneSettings } from '@vctrl/core'

// The user `getAuthUser` resolves to.
const sessionUser = vi.hoisted(() => ({ id: '' }))

vi.mock('../../app/lib/http/auth.server', () => ({
	getAuthUser: async () => ({
		user: { id: sessionUser.id },
		headers: new Headers()
	})
}))

// The real write, wrapped so one test can make it fail.
vi.mock(
	'../../app/lib/domain/asset/asset-storage.server',
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import('../../app/lib/domain/asset/asset-storage.server')
			>()
		return {
			...actual,
			recordThumbnailPlaceholder: vi.fn(actual.recordThumbnailPlaceholder)
		}
	}
)

vi.mock('@supabase/supabase-js', () => ({
	createClient: () => ({
		storage: {
			getBucket: async () => ({ data: { name: 'assets' }, error: null }),
			createBucket: async () => ({ data: null, error: null }),
			from: () => ({
				upload: async (path: string) => ({ data: { path }, error: null }),
				remove: async () => ({ data: null, error: null })
			})
		}
	})
}))

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type SceneRoute = typeof import('../../app/routes/api/scenes.$sceneId')
type Service =
	typeof import('../../app/lib/domain/scene/server/scene-settings-service.server')

const PLACEHOLDER =
	'data:image/webp;base64,UklGRhQAAABXRUJQVlA4IAgAAAAwAQCdASoBAAEA'

const webp = (name: string, fill: number) =>
	new File([new Uint8Array(64).fill(fill)], name, { type: 'image/webp' })

interface Uploaded {
	assetId: string
	sizeAssetIds?: string[]
}

describe('thumbnail sizes', () => {
	let schema: Schema
	let db: Db
	let sceneAction: SceneRoute['action']
	let sceneSettingsService: Service['sceneSettingsService']
	let balancedPreset: Optimizations

	const userId = randomUUID()
	const organizationId = randomUUID()
	const projectId = randomUUID()
	const sceneId = randomUUID()

	/** A thumbnail upload as the publisher sends it, through the scene route. */
	const upload = (fields: Record<string, File | string>) => {
		const body = new FormData()
		body.append('action', 'upload-scene-asset')
		body.append('requestId', randomUUID())
		body.append('sceneId', sceneId)
		body.append('projectId', projectId)
		body.append('kind', 'image')
		for (const [key, value] of Object.entries(fields)) body.append(key, value)
		return sceneAction({
			request: new Request(`http://localhost/api/scenes/${sceneId}`, {
				method: 'POST',
				headers: { origin: 'http://localhost' },
				body
			}),
			params: { sceneId }
		} as never) as Promise<Response>
	}

	/** Uploads a thumbnail with both sizes, as a save does. */
	const uploadWithSizes = async (fill: number): Promise<Uploaded> => {
		const response = await upload({
			file: webp(SCENE_THUMBNAIL_FILENAME, fill),
			thumbnailSize640: webp('scene-thumbnail-640.webp', fill + 1),
			thumbnailSize1280: webp('scene-thumbnail-1280.webp', fill + 2),
			thumbnailPlaceholder: PLACEHOLDER
		})
		expect(response.status).toBe(200)
		return ((await response.json()) as { data: Uploaded }).data
	}

	/** Commits a save linking `assetIds`, with `thumbnailId` as the thumbnail. */
	const save = async (thumbnailId: string, assetIds: string[]) =>
		sceneSettingsService.saveSceneSettingsFromAssetIds({
			scene: await saveAccess({ sceneId, projectId }, userId),
			meta: {
				name: 'Sized',
				description: '',
				thumbnailUrl: buildSceneThumbnailUrl(sceneId, thumbnailId)
			},
			settings: {} as SceneSettings,
			sceneAssetIds: assetIds,
			optimizationSettings: balancedPreset
		})

	const existing = async (assetIds: string[]) =>
		(
			await db
				.select({ id: schema.assets.id })
				.from(schema.assets)
				.where(inArray(schema.assets.id, assetIds))
		).map((row) => row.id)

	beforeAll(async () => {
		// Read by the storage client, which the mock above replaces.
		vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:1')
		vi.stubEnv('SUPABASE_SECRET_KEY', 'test')
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		;({ action: sceneAction } =
			await import('../../app/routes/api/scenes.$sceneId'))
		;({ sceneSettingsService } =
			await import('../../app/lib/domain/scene/server/scene-settings-service.server'))
		;({ balancedPreset } = await import('../../app/constants/optimizations'))
		sessionUser.id = userId

		await db.insert(schema.users).values({
			id: userId,
			email: `thumbs-${userId}@sizes.test`,
			name: 'Owner'
		})
		await db.insert(schema.organizations).values({
			id: organizationId,
			name: `sizes-${organizationId}`,
			ownerId: userId
		})
		await db.insert(schema.organizationMemberships).values({
			userId,
			organizationId,
			role: 'owner'
		})
		await db.insert(schema.projects).values({
			id: projectId,
			organizationId,
			name: 'Sizes project',
			slug: `sizes-${projectId}`
		})
		await db
			.insert(schema.scenes)
			.values({ id: sceneId, projectId, name: 'Sized' })
	})

	afterAll(async () => {
		// Organizations cascade to projects, folders, scenes and assets.
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, organizationId))
		await db.delete(schema.users).where(eq(schema.users.id, userId))
		vi.unstubAllEnvs()
	})

	it('stores the sizes beside the thumbnail and the placeholder on it', async () => {
		const uploaded = await uploadWithSizes(1)
		const sizeIds = uploaded.sizeAssetIds ?? []

		const rows = await db
			.select({
				id: schema.assets.id,
				name: schema.assets.name,
				metadata: schema.assets.metadata
			})
			.from(schema.assets)
			.where(inArray(schema.assets.id, [uploaded.assetId, ...sizeIds]))
		const byId = Object.fromEntries(rows.map((row) => [row.id, row]))

		expect(sizeIds.map((id) => byId[id]?.name)).toEqual([
			'scene-thumbnail-640.webp',
			'scene-thumbnail-1280.webp'
		])
		expect(byId[uploaded.assetId].metadata).toMatchObject({
			thumbnailPlaceholder: PLACEHOLDER
		})
	})

	it('keeps the sizes while the save links them and collects them once a new thumbnail replaces them', async () => {
		const first = await uploadWithSizes(10)
		const firstSizes = first.sizeAssetIds ?? []
		await save(first.assetId, [first.assetId, ...firstSizes])

		// A save that keeps the thumbnail relinks its sizes, as the publisher does.
		await save(first.assetId, [first.assetId, ...firstSizes])
		expect(await existing(firstSizes)).toEqual(
			expect.arrayContaining(firstSizes)
		)

		const second = await uploadWithSizes(20)
		await save(second.assetId, [second.assetId, ...(second.sizeAssetIds ?? [])])

		expect(await existing([first.assetId, ...firstSizes])).toEqual([])
		expect(await existing(second.sizeAssetIds ?? [])).toHaveLength(2)
	})

	it('counts the sizes in the bytes on the usage page, not as files', async () => {
		const uploaded = await uploadWithSizes(90)
		await save(uploaded.assetId, [
			uploaded.assetId,
			...(uploaded.sizeAssetIds ?? [])
		])
		const { loadHeaviestScenes } =
			await import('../../app/lib/domain/billing/billing-dashboard-loader.server')

		const scene = (await loadHeaviestScenes(organizationId, 50)).find(
			(row) => row.id === sceneId
		)

		expect(scene).toMatchObject({ assetCount: 1, storageBytes: 3 * 64 })
	})

	it('finds the sizes and placeholder of the thumbnail a scene shows', async () => {
		const uploaded = await uploadWithSizes(100)
		const [size640, size1280] = uploaded.sizeAssetIds ?? []
		await save(uploaded.assetId, [uploaded.assetId, size640, size1280])
		await db
			.update(schema.scenes)
			.set({ thumbnailUrl: buildSceneThumbnailUrl(sceneId, uploaded.assetId) })
			.where(eq(schema.scenes.id, sceneId))
		const { findSceneThumbnailSizeAssetId } =
			await import('../../app/lib/domain/asset/asset-storage.server')
		const { getRecentScenesForUser } =
			await import('../../app/lib/domain/scene/server/scene-folder-repository.server')

		expect(
			await findSceneThumbnailSizeAssetId(
				sceneId,
				uploaded.assetId,
				'scene-thumbnail-640.webp'
			)
		).toBe(size640)
		expect(
			await findSceneThumbnailSizeAssetId(
				sceneId,
				uploaded.assetId,
				'scene-thumbnail-1280.webp'
			)
		).toBe(size1280)

		// The sizes belong to the thumbnail linked with them, never to another
		// one the scene's URL might still name while a save is landing.
		const next = await uploadWithSizes(110)
		await save(next.assetId, [next.assetId, ...(next.sizeAssetIds ?? [])])
		await db
			.update(schema.scenes)
			.set({ thumbnailUrl: buildSceneThumbnailUrl(sceneId, uploaded.assetId) })
			.where(eq(schema.scenes.id, sceneId))
		expect(
			await findSceneThumbnailSizeAssetId(
				sceneId,
				uploaded.assetId,
				'scene-thumbnail-640.webp'
			)
		).toBeUndefined()
		await save(next.assetId, [next.assetId, ...(next.sizeAssetIds ?? [])])
		await db
			.update(schema.scenes)
			.set({ thumbnailUrl: buildSceneThumbnailUrl(sceneId, next.assetId) })
			.where(eq(schema.scenes.id, sceneId))
		expect(
			(await getRecentScenesForUser(userId, 10)).find(
				(scene) => scene.id === sceneId
			)
		).toMatchObject({ thumbnailPlaceholder: PLACEHOLDER })

		// A URL naming an image stored in another project gets no placeholder.
		const { withThumbnailPlaceholders } =
			await import('../../app/lib/domain/scene/server/scene-thumbnail-placeholders.server')
		const [elsewhere] = await withThumbnailPlaceholders([
			{
				projectId: randomUUID(),
				thumbnailUrl: buildSceneThumbnailUrl(sceneId, next.assetId)
			}
		])
		expect(elsewhere.thumbnailPlaceholder).toBeNull()
	})

	it('keeps the thumbnail when its sizes would pass the storage limit', async () => {
		const [usage] = await db
			.select({
				total: sql<string>`coalesce(sum(${schema.assets.fileSize}), 0)`
			})
			.from(schema.assets)
			.innerJoin(schema.folders, eq(schema.folders.id, schema.assets.folderId))
			.where(eq(schema.folders.projectId, projectId))
		// Room for the 64-byte thumbnail, not for its two 64-byte sizes.
		await db.insert(schema.orgLimitOverrides).values({
			organizationId,
			limitKey: 'storage_bytes_total',
			limitValue: BigInt(Number(usage.total) + 100)
		})

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		try {
			const uploaded = await uploadWithSizes(30)

			expect(uploaded.sizeAssetIds).toEqual([])
			expect(await existing([uploaded.assetId])).toEqual([uploaded.assetId])
			expect(warn).toHaveBeenCalledWith(
				'[scene-upload] thumbnail sizes not stored',
				expect.anything()
			)
		} finally {
			warn.mockRestore()
			await db
				.delete(schema.orgLimitOverrides)
				.where(eq(schema.orgLimitOverrides.organizationId, organizationId))
		}
	})

	it('stores a thumbnail sent without sizes as it always did', async () => {
		const response = await upload({ file: webp(SCENE_THUMBNAIL_FILENAME, 40) })
		const { data } = (await response.json()) as { data: Uploaded }
		const [poster] = await db
			.select({ metadata: schema.assets.metadata })
			.from(schema.assets)
			.where(eq(schema.assets.id, data.assetId))

		expect(data.sizeAssetIds).toBeUndefined()
		expect(poster.metadata).not.toHaveProperty('thumbnailPlaceholder')
	})

	it('names the sizes itself, whatever the upload calls them', async () => {
		const response = await upload({
			file: webp(SCENE_THUMBNAIL_FILENAME, 60),
			thumbnailSize640: webp('textures/base.png', 61)
		})
		const { data } = (await response.json()) as { data: Uploaded }
		const [size] = await db
			.select({ name: schema.assets.name })
			.from(schema.assets)
			.where(eq(schema.assets.id, data.sizeAssetIds?.[0] ?? ''))

		expect(size.name).toBe('scene-thumbnail-640.webp')
	})

	it('records the placeholder on a thumbnail row it reuses', async () => {
		// Stored and linked without a placeholder, as a save before sizes did.
		const plain = await upload({ file: webp(SCENE_THUMBNAIL_FILENAME, 70) })
		const { data: first } = (await plain.json()) as { data: Uploaded }
		await save(first.assetId, [first.assetId])

		const again = await upload({
			file: webp(SCENE_THUMBNAIL_FILENAME, 70),
			thumbnailPlaceholder: PLACEHOLDER
		})
		const { data: second } = (await again.json()) as { data: Uploaded }
		const [row] = await db
			.select({ metadata: schema.assets.metadata })
			.from(schema.assets)
			.where(eq(schema.assets.id, second.assetId))

		expect(second.assetId).toBe(first.assetId)
		expect(row.metadata).toMatchObject({ thumbnailPlaceholder: PLACEHOLDER })
	})

	it('keeps the thumbnail when its placeholder cannot be written', async () => {
		const { recordThumbnailPlaceholder } =
			await import('../../app/lib/domain/asset/asset-storage.server')
		vi.mocked(recordThumbnailPlaceholder).mockRejectedValueOnce(
			new Error('statement timeout')
		)
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		try {
			const uploaded = await uploadWithSizes(80)

			expect(await existing([uploaded.assetId])).toEqual([uploaded.assetId])
			expect(uploaded.sizeAssetIds).toHaveLength(2)
			expect(warn).toHaveBeenCalledWith(
				'[scene-upload] thumbnail placeholder not stored',
				expect.anything()
			)
		} finally {
			warn.mockRestore()
		}
	})

	it('refuses a placeholder that is not a small image', async () => {
		const response = await upload({
			file: webp(SCENE_THUMBNAIL_FILENAME, 50),
			thumbnailPlaceholder: 'javascript:alert(1)'
		})

		expect(response.status).toBe(400)
	})
})
