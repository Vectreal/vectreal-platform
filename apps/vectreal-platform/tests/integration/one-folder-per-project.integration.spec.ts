/**
 * Asks a real Postgres whether saves racing on a fresh project end with one
 * asset folder and one "My Scenes" folder.
 *
 * Both are looked up and then created when missing. Without a lock every racer
 * misses and inserts its own, and the asset cleanup, which reads one folder,
 * never finds what the others hold.
 *
 * Another connection holds the project's row while the racers start, so they
 * all pass the first lookup before any of them can insert. Racing them without
 * it passes or fails on timing.
 *
 * Storage is faked at the `createClient` boundary.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { saveAccess } from './resolved-access'

import type { SceneSaveAccess } from '../../app/lib/domain/access/resource-access.server'
import type { SceneSettings } from '@vctrl/core'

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
type Storage = typeof import('../../app/lib/domain/asset/asset-storage.server')
type Service =
	typeof import('../../app/lib/domain/scene/server/scene-settings-service.server')

const RACERS = 4

describe('folders a project has one of', () => {
	let schema: Schema
	let db: Db
	let uploadSceneAssets: Storage['uploadSceneAssets']
	let sceneSettingsService: Service['sceneSettingsService']

	const ownerId = randomUUID()
	const organizationId = randomUUID()

	const makeProject = async () => {
		const projectId = randomUUID()
		await db
			.insert(schema.projects)
			.values({ id: projectId, organizationId, name: 'Race' })
		return projectId
	}

	const newScene = (projectId: string) =>
		saveAccess({ targetProjectId: projectId }, ownerId)

	const upload = (scene: SceneSaveAccess, byte: number) =>
		uploadSceneAssets(scene, [
			{
				fileName: `race-${byte}.bin`,
				data: new Uint8Array([byte]),
				mimeType: 'application/octet-stream',
				type: 'buffer'
			}
		])

	const assetFolders = (projectId: string) =>
		db
			.select({ id: schema.folders.id })
			.from(schema.folders)
			.where(
				and(
					eq(schema.folders.projectId, projectId),
					eq(schema.folders.name, 'Scene Assets')
				)
			)

	/** Backends waiting for a lock that `blockerPid` holds, directly or queued. */
	const waitingCount = async (blockerPid: number) => {
		const rows = (await db.execute(sql`
			with recursive waiting (pid) as (
				select pid from pg_stat_activity
				where ${blockerPid}::int = any(pg_blocking_pids(pid))
				union
				select a.pid from pg_stat_activity a
				join waiting w on w.pid = any(pg_blocking_pids(a.pid))
			)
			select count(*)::int as total from waiting
		`)) as unknown as Array<{ total: number }>
		return rows[0].total
	}

	/** Starts the racers while the project's row is held, then lets them go. */
	const race = async <T>(
		projectId: string,
		start: () => Array<Promise<T>>
	): Promise<T[]> => {
		let racers: Array<Promise<T>> = []
		await db.transaction(async (tx) => {
			const [{ pid }] = (await tx.execute(
				sql`select pg_backend_pid() as pid`
			)) as unknown as Array<{ pid: number }>
			await tx.execute(
				sql`select id from projects where id = ${projectId}::uuid for update`
			)
			racers = start()
			// A racer that rejects early is reported by the `Promise.all` below.
			racers.forEach((racer) => void racer.catch(() => undefined))
			await vi.waitFor(
				async () => expect(await waitingCount(pid)).toBe(racers.length),
				{ timeout: 4000, interval: 25 }
			)
		})
		return Promise.all(racers)
	}

	beforeAll(async () => {
		process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321'
		process.env.SUPABASE_SECRET_KEY ??= 'integration-test-key'

		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		;({ uploadSceneAssets } =
			await import('../../app/lib/domain/asset/asset-storage.server'))
		;({ sceneSettingsService } =
			await import('../../app/lib/domain/scene/server/scene-settings-service.server'))

		await db.insert(schema.users).values({
			id: ownerId,
			email: `owner-${ownerId}@race.test`,
			name: 'Owner'
		})
		await db
			.insert(schema.organizations)
			.values({ id: organizationId, name: `race-${organizationId}`, ownerId })
		await db.insert(schema.organizationMemberships).values({
			userId: ownerId,
			organizationId,
			role: 'owner'
		})
	})

	afterAll(async () => {
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, organizationId))
		await db.delete(schema.users).where(eq(schema.users.id, ownerId))
	})

	it('gives racing first uploads one asset folder, holding every file', async () => {
		const projectId = await makeProject()

		const newScenes = await Promise.all(
			Array.from({ length: RACERS }, () => newScene(projectId))
		)

		const uploads = await race(projectId, () => newScenes.map(upload))

		const found = await assetFolders(projectId)
		expect(found).toHaveLength(1)
		const stored = await db
			.select({ id: schema.assets.id })
			.from(schema.assets)
			.where(eq(schema.assets.folderId, found[0].id))
		expect(stored.map((row) => row.id).sort()).toEqual(
			uploads.map(([file]) => file.assetId).sort()
		)
	})

	it('gives racing first scenes one "My Scenes" folder, holding every scene', async () => {
		const projectId = await makeProject()
		const [{ assetId }] = await upload(await newScene(projectId), 9)
		const newScenes = await Promise.all(
			Array.from({ length: RACERS }, () => newScene(projectId))
		)

		await race(projectId, () =>
			newScenes.map((scene) =>
				sceneSettingsService.saveSceneSettingsFromAssetIds({
					scene,
					meta: { name: 'Race', description: '', thumbnailUrl: '' },
					settings: {} as SceneSettings,
					sceneAssetIds: [assetId]
				})
			)
		)

		const found = await db
			.select({ id: schema.sceneFolders.id })
			.from(schema.sceneFolders)
			.where(eq(schema.sceneFolders.projectId, projectId))
		expect(found).toHaveLength(1)
		const saved = await db
			.select({ id: schema.scenes.id })
			.from(schema.scenes)
			.where(eq(schema.scenes.folderId, found[0].id))
		expect(saved.map((row) => row.id).sort()).toEqual(
			newScenes.map(({ sceneId }) => sceneId).sort()
		)
	})
})
