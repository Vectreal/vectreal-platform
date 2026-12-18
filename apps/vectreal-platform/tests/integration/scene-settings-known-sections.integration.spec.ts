/**
 * A settings save stores the scene's settings sections and nothing else.
 *
 * The request's `settings` object comes from the client. Every key in it that
 * is not a section must stop at the parser: a key that happens to share a
 * name with a `scene_settings` column would otherwise be written as one, and
 * `sceneId` is the column the upsert resolves its row by.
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
type Parser =
	typeof import('../../app/lib/domain/scene/server/scene-settings.parser.server')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>

describe('a settings save stores only the known sections', () => {
	let schema: Schema
	let repository: Repository
	let SceneSettingsParser: Parser['SceneSettingsParser']
	let db: Db

	const ownerId = randomUUID()
	const otherId = randomUUID()
	const organizationId = randomUUID()
	const projectId = randomUUID()
	const sceneId = randomUUID()
	const otherSceneId = randomUUID()

	const save = (targetSceneId: string, settings: Record<string, unknown>) => {
		const request = SceneSettingsParser.parseSceneSettingsRequestData({
			action: 'update',
			sceneId: targetSceneId,
			settings
		})
		if (request instanceof Response) throw new Error('the parser refused it')
		return db.transaction((tx) =>
			repository.upsertSceneSettings(tx, {
				sceneId: targetSceneId,
				createdBy: ownerId,
				settings: request.settings as SceneSettings
			} as Parameters<Repository['upsertSceneSettings']>[1])
		)
	}

	const rowOf = async (id: string) => {
		const row = await db.transaction((tx) =>
			repository.getSceneSettingsBySceneId(tx, id)
		)
		if (!row) throw new Error(`no settings row for ${id}`)
		return row
	}

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		repository =
			await import('../../app/lib/domain/scene/server/scene-settings-repository.server')
		;({ SceneSettingsParser } =
			await import('../../app/lib/domain/scene/server/scene-settings.parser.server'))
		db = (await import('../../app/db/client')).getDbClient()

		await db.insert(schema.users).values([
			{ id: ownerId, email: `owner-${ownerId}@smoke.test`, name: 'Owner' },
			{ id: otherId, email: `other-${otherId}@smoke.test`, name: 'Other' }
		])
		await db
			.insert(schema.organizations)
			.values({ id: organizationId, name: `smoke-${organizationId}`, ownerId })
		await db.insert(schema.projects).values({
			id: projectId,
			organizationId,
			name: 'Smoke project',
			slug: `smoke-${projectId}`
		})
		await db.insert(schema.scenes).values([
			{ id: sceneId, projectId, folderId: null, name: 'saved scene' },
			{ id: otherSceneId, projectId, folderId: null, name: 'other scene' }
		])

		await save(otherSceneId, { bounds: { margin: 1.5 } })
		await save(sceneId, { bounds: { margin: 1.5 } })
	})

	afterAll(async () => {
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, organizationId))
		await db.delete(schema.users).where(eq(schema.users.id, ownerId))
		await db.delete(schema.users).where(eq(schema.users.id, otherId))
	})

	it('writes the scene it was asked to, whatever the settings name', async () => {
		const otherBefore = await rowOf(otherSceneId)
		const ownBefore = await rowOf(sceneId)

		await save(sceneId, {
			bounds: { margin: 2 },
			sceneId: otherSceneId,
			id: randomUUID(),
			createdBy: otherId,
			studioFinish: { assetId: randomUUID() }
		})

		const otherAfter = await rowOf(otherSceneId)
		expect(otherAfter.bounds).toEqual(otherBefore.bounds)
		expect(otherAfter.createdBy).toBe(otherBefore.createdBy)
		expect(otherAfter.updatedAt).toEqual(otherBefore.updatedAt)

		const ownAfter = await rowOf(sceneId)
		expect(ownAfter.id).toBe(ownBefore.id)
		expect(ownAfter.createdBy).toBe(ownerId)
		expect(ownAfter.studioFinish).toEqual(ownBefore.studioFinish)
		expect(ownAfter.bounds).toEqual({ margin: 2 })
	})

	it('stores the material edits, held to their schema', async () => {
		const edit = {
			name: 'BrakeDisc',
			index: 0,
			fingerprint: 'a1b2c3d4',
			metallic: 0,
			baseColor: [0.2, 0.2, 0.2],
			castShadow: false
		}
		await save(sceneId, {
			materials: [{ ...edit, unknownField: 'dropped' }]
		})
		const row = await rowOf(sceneId)
		expect(row.materials).toEqual([edit])
		expect(repository.rowToSceneSettings(row).materials).toEqual([edit])

		expect(() =>
			save(sceneId, { materials: [{ ...edit, metallic: 4 }] })
		).toThrow('the parser refused it')
	})
})
