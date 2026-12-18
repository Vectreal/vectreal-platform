/**
 * Converting a normalized scene to its model's own size writes its settings
 * row and its hotspots together, clears `normalization`, moves `updated_at`
 * on so the manifest's ETag changes, and refuses a scene saved since the
 * conversion was planned.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at:
 *
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 *
 * Every row it creates is namespaced by fresh uuids and dropped in `afterAll`.
 */

import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { SceneSettings } from '@vctrl/core'

type Schema = typeof import('../../app/db/schema')
type Repository =
	typeof import('../../app/lib/domain/scene/server/scene-settings-repository.server')
type RealSize =
	typeof import('../../app/lib/domain/scene/server/scene-real-size.server')
type Plan = typeof import('../../app/lib/domain/scene/scene-real-size')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>

describe('converting a normalized scene to real size', () => {
	let schema: Schema
	let repository: Repository
	let realSize: RealSize
	let toRealSize: Plan['toRealSize']
	let db: Db

	const ownerId = randomUUID()
	const organizationId = randomUUID()
	const projectId = randomUUID()
	const sceneId = randomUUID()
	const hotspotId = randomUUID()

	const normalized: SceneSettings = {
		normalization: { enabled: true, minSize: 0.5, maxSize: 5 },
		camera: {
			cameras: [
				{
					cameraId: 'cam',
					name: 'cam',
					kind: 'scene',
					position: [4, 5, 6],
					target: [1, 2, 3]
				}
			]
		},
		hotspots: [
			{
				id: hotspotId,
				name: 'Nose',
				worldPosition: [1, 2, 3],
				visible: true,
				internalOnly: false,
				stylePreset: 'dot'
			}
		]
	}

	const readScene = async () => {
		const [scene] = await db.transaction((tx) =>
			realSize.readNormalizedScenes(tx, sceneId)
		)
		return scene
	}

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		repository =
			await import('../../app/lib/domain/scene/server/scene-settings-repository.server')
		realSize =
			await import('../../app/lib/domain/scene/server/scene-real-size.server')
		;({ toRealSize } =
			await import('../../app/lib/domain/scene/scene-real-size'))
		db = (await import('../../app/db/client')).getDbClient()

		await db.insert(schema.users).values({
			id: ownerId,
			email: `owner-${ownerId}@smoke.test`,
			name: 'Owner'
		})
		await db
			.insert(schema.organizations)
			.values({ id: organizationId, name: `smoke-${organizationId}`, ownerId })
		await db.insert(schema.projects).values({
			id: projectId,
			organizationId,
			name: 'Smoke project',
			slug: `smoke-${projectId}`
		})
		await db
			.insert(schema.scenes)
			.values({ id: sceneId, projectId, folderId: null, name: 'normalized' })
		await db.transaction(async (tx) => {
			const row = await repository.upsertSceneSettings(tx, {
				sceneId,
				createdBy: ownerId,
				settings: normalized
			} as Parameters<Repository['upsertSceneSettings']>[1])
			await repository.replaceHotspots(tx, row.id, normalized.hotspots ?? [])
		})
	})

	afterAll(async () => {
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, organizationId))
		await db.delete(schema.users).where(eq(schema.users.id, ownerId))
	})

	it('refuses a plan older than the scene, then writes a current one', async () => {
		const planned = await readScene()
		expect(planned).toBeDefined()
		const { settings } = toRealSize(planned.settings, 0.1)

		const stale = { ...planned, updatedAt: new Date(0) }
		expect(
			await db.transaction((tx) => realSize.applyRealSize(tx, stale, settings))
		).toBe(false)

		expect(
			await db.transaction((tx) =>
				realSize.applyRealSize(tx, planned, settings)
			)
		).toBe(true)

		expect(await readScene()).toBeUndefined()
		const row = await db.transaction((tx) =>
			repository.getSceneSettingsBySceneId(tx, sceneId)
		)
		if (!row) throw new Error('the settings row is gone')
		expect(row.normalization).toBeNull()
		expect(row.updatedAt.getTime()).toBeGreaterThan(planned.updatedAt.getTime())
		expect(row.camera?.cameras?.[0]).toMatchObject({
			position: [40, 50, 60],
			target: [10, 20, 30]
		})
		const [hotspot] = await db.transaction((tx) =>
			repository.getHotspotsBySceneSettingsId(tx, row.id)
		)
		expect(hotspot.id).toBe(hotspotId)
		hotspot.worldPosition.forEach((value, axis) =>
			expect(value).toBeCloseTo([10, 20, 30][axis], 4)
		)
	})
})
