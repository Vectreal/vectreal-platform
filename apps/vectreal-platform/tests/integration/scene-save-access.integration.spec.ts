/**
 * Where a save puts a scene, and what it needs to put it there.
 *
 * Runs the real route action against a real Postgres, because the rules are
 * split between the resolver (which scene, whose project) and the transaction
 * (is it still there), and only the two together answer for a save.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
	createSaveAccessWorld,
	type SaveAccessWorld
} from './scene-save-access-world'

describe('where a save puts a scene', () => {
	let world: SaveAccessWorld

	beforeAll(async () => {
		world = await createSaveAccessWorld()
	})
	afterAll(() => world.dispose())
	beforeEach(() => world.signIn('owner'))

	it('saves a scene in place', async () => {
		const scene = await world.scene(world.home)

		const response = await world.save({ sceneId: scene.id, ...scene.files })

		expect(response.status).toBe(200)
		expect(await world.stored(scene.id)).toMatchObject({
			projectId: world.home.id,
			settings: { showInfoPopover: false }
		})
	})

	it('creates a new scene under the id it was prepared with', async () => {
		const prepared = await world.post({
			action: 'prepare-scene-upload',
			targetProjectId: world.home.id
		})
		const { sceneId } = (await prepared.json()).data
		const assetId = await world.asset(world.home)

		const response = await world.save({
			sceneId,
			targetProjectId: world.home.id,
			sceneAssetIds: [assetId]
		})

		expect(response.status).toBe(200)
		expect((await world.stored(sceneId))?.projectId).toBe(world.home.id)
	})

	it('answers a repeated save from the first, without saving twice', async () => {
		const scene = await world.scene(world.home)
		const requestId = randomUUID()
		const first = await world.save({
			sceneId: scene.id,
			requestId,
			...scene.files
		})
		const again = await world.save({
			sceneId: scene.id,
			requestId,
			...scene.files
		})

		expect(again.status).toBe(200)
		expect(await again.json()).toEqual(await first.json())
	})

	it('takes the scene in the URL when an upload names none', async () => {
		const scene = await world.scene(world.home)

		const response = await world.post(
			{ action: 'prepare-scene-upload', sceneId: '' },
			scene.id
		)

		expect((await response.json()).data.sceneId).toBe(scene.id)
	})

	it('tells somebody whose user row is gone to sign in again', async () => {
		const { saveAccess } = await import('./resolved-access')
		const scene = await world.scene(world.home)

		await expect(
			saveAccess({ sceneId: scene.id }, randomUUID())
		).rejects.toThrow(/sign out and sign back in/)
	})

	it('refuses a save that names no scene', async () => {
		const response = await world.save({
			targetProjectId: world.home.id,
			sceneAssetIds: [await world.asset(world.home)]
		})

		expect(response.status).toBe(400)
	})

	it.each(['owner', 'member'] as const)(
		'lets the %s move a scene to another project of the organization',
		async (person) => {
			world.signIn(person)
			const scene = await world.scene(world.home)

			const response = await world.save({
				sceneId: scene.id,
				targetProjectId: world.sibling.id,
				sceneAssetIds: [await world.asset(world.sibling)]
			})

			expect(response.status).toBe(200)
			expect((await world.stored(scene.id))?.projectId).toBe(world.sibling.id)
		}
	)

	it('leaves the folder behind when a move names none', async () => {
		const scene = await world.scene(world.home)
		await world.db
			.update(world.schema.scenes)
			.set({ folderId: await world.folder(world.home) })
			.where(eq(world.schema.scenes.id, scene.id))

		await world.save({
			sceneId: scene.id,
			targetProjectId: world.sibling.id,
			sceneAssetIds: [await world.asset(world.sibling)]
		})

		expect(await world.stored(scene.id)).toMatchObject({
			projectId: world.sibling.id,
			folderId: null
		})
	})

	it('offers stored files for reuse in place, and none on a move', async () => {
		const scene = await world.scene(world.home)
		const offered = async (targetProjectId: string) => {
			const response = await world.post({
				action: 'prepare-scene-upload',
				sceneId: scene.id,
				targetProjectId
			})
			return Object.keys((await response.json()).data.existingAssets)
		}

		expect(await offered(world.home.id)).toContain('texture.png')
		expect(await offered(world.sibling.id)).toEqual([])
	})

	it('counts a scene against the plan only when it is new', async () => {
		const scene = await world.scene(world.full)
		await world.db.insert(world.schema.orgLimitOverrides).values({
			organizationId: world.full.organizationId,
			limitKey: 'scenes_total',
			limitValue: BigInt(1)
		})
		const prepare = (sceneId?: string) =>
			world.post({
				action: 'prepare-scene-upload',
				sceneId,
				targetProjectId: world.full.id
			})

		expect((await prepare(scene.id)).status).toBe(200)
		expect((await prepare()).status).toBe(403)
		// An id nothing is stored under is a new scene too.
		expect((await prepare(randomUUID())).status).toBe(403)
	})

	it('lets an owner move a scene to another organization', async () => {
		const scene = await world.scene(world.home)

		const response = await world.save({
			sceneId: scene.id,
			targetProjectId: world.elsewhere.id,
			sceneAssetIds: [await world.asset(world.elsewhere)]
		})

		expect(response.status).toBe(200)
		expect((await world.stored(scene.id))?.projectId).toBe(world.elsewhere.id)
	})

	it.each(['prepare-scene-upload', 'commit-scene-save'])(
		'keeps a member, who may not delete it, from moving it there (%s)',
		async (action) => {
			world.signIn('member')
			const scene = await world.scene(world.home)
			const before = await world.stored(scene.id)
			const requestId = randomUUID()

			const response = await world.save({
				action,
				requestId,
				sceneId: scene.id,
				targetProjectId: world.elsewhere.id,
				sceneAssetIds: [await world.asset(world.elsewhere)]
			})

			expect(response.status).toBe(403)
			expect(await world.stored(scene.id)).toEqual(before)
			expect(await world.recorded(requestId)).toEqual([])
		}
	)

	it('refuses a folder of another project, and leaves the scene alone', async () => {
		const scene = await world.scene(world.home)
		const before = await world.stored(scene.id)
		const folderId = await world.folder(world.sibling)

		const response = await world.save({
			sceneId: scene.id,
			targetFolderId: folderId,
			...scene.files
		})

		expect(response.status).toBe(400)
		expect(await world.stored(scene.id)).toEqual(before)
	})

	describe('a scene that changed after its access was resolved', () => {
		const resolved = async (sceneId: string) => {
			const { sceneAccess } = await import('./resolved-access')
			return {
				update: await sceneAccess(sceneId, world.people.owner, 'scene:update'),
				publish: await sceneAccess(
					sceneId,
					world.people.owner,
					'scene:publish'
				),
				unpublish: await sceneAccess(
					sceneId,
					world.people.owner,
					'scene:unpublish'
				)
			}
		}

		/** A real move: a save that takes the scene and links files over there. */
		const moveAway = async (sceneId: string) => {
			const response = await world.save({
				sceneId,
				targetProjectId: world.elsewhere.id,
				sceneAssetIds: [await world.asset(world.elsewhere)]
			})
			expect(response.status).toBe(200)
		}

		it('is not saved, published or taken offline', async () => {
			const scene = await world.scene(world.home, { published: true })
			const access = await resolved(scene.id)
			await moveAway(scene.id)
			const before = await world.stored(scene.id)

			const { saveSceneSettings } =
				await import('../../app/lib/domain/scene/server/scene-settings.operations.server')
			const { publishScene, revokeScenePublish } =
				await import('../../app/lib/domain/scene/server/scene-publish.operations.server')

			const { updateScenePresentation } =
				await import('../../app/lib/domain/scene/server/scene-settings-repository.server')
			const { updateSceneMetadata } =
				await import('../../app/lib/domain/scene/server/scene-folder-repository.server')
			const { SceneChangedError } =
				await import('../../app/lib/domain/access/scene-lock.server')

			const responses = [
				await saveSceneSettings(access.update, {
					action: 'commit-scene-save',
					meta: { name: 'Late', description: '', thumbnailUrl: '' },
					settings: {},
					...scene.files
				}),
				await publishScene(access.publish, {
					action: 'commit-scene-publish',
					publishedAssetId: await world.asset(world.home, 'new.glb')
				}),
				await revokeScenePublish(access.unpublish)
			]
			await expect(
				updateScenePresentation(access.update, { showInfoPopover: false })
			).rejects.toThrow(SceneChangedError)
			await expect(
				updateSceneMetadata(access.update, { name: 'Late' })
			).rejects.toThrow(SceneChangedError)

			expect(responses.map(({ status }) => status)).toEqual([409, 409, 409])
			expect(await world.stored(scene.id)).toEqual(before)
		})

		it('is not saved when the move is still committing', async () => {
			const scene = await world.scene(world.home)
			const access = await resolved(scene.id)
			const { saveSceneSettings } =
				await import('../../app/lib/domain/scene/server/scene-settings.operations.server')

			let saving: Promise<Response> | undefined
			await world.db.transaction(async (tx) => {
				await tx
					.update(world.schema.scenes)
					.set({ projectId: world.elsewhere.id })
					.where(eq(world.schema.scenes.id, scene.id))
				saving = saveSceneSettings(access.update, {
					action: 'commit-scene-save',
					meta: { name: 'Late', description: '', thumbnailUrl: '' },
					settings: {},
					...scene.files
				})
				// Long enough for the save to reach the row this transaction holds.
				await new Promise((resolve) => setTimeout(resolve, 500))
			})

			expect((await saving)?.status).toBe(409)
			expect((await world.stored(scene.id))?.name).toBe('Chair')
		})

		it('is not taken for new once its id has a row', async () => {
			const { saveAccess } = await import('./resolved-access')
			const { saveSceneSettings } =
				await import('../../app/lib/domain/scene/server/scene-settings.operations.server')
			const sceneId = randomUUID()
			const access = await saveAccess(
				{ sceneId, targetProjectId: world.home.id },
				world.people.owner
			)
			await world.db
				.insert(world.schema.scenes)
				.values({ id: sceneId, projectId: world.home.id, name: 'Taken' })

			const response = await saveSceneSettings(access, {
				action: 'commit-scene-save',
				meta: { name: 'Late', description: '', thumbnailUrl: '' },
				settings: {},
				sceneAssetIds: [await world.asset(world.home)]
			})

			expect(response.status).toBe(409)
			expect((await world.stored(sceneId))?.name).toBe('Taken')
		})
	})
})
