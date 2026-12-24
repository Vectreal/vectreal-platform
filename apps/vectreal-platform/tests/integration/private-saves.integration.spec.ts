/**
 * Who sees a save of a live scene, with the server's setting on, off, turned
 * on and turned off again. Through the routes the app calls, against a real
 * Postgres; "visitors" is the one read every embed makes.
 *
 * Opt-in, because it writes to whatever `DATABASE_URL` points at; see
 * `asset-reference-counting.integration.spec.ts`.
 */

import { PERSISTED_BAKE_FILENAME, SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { eq } from 'drizzle-orm'
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import { hotspotArtworkFileName } from '../../app/lib/domain/scene/hotspot-artwork'
import { thumbnailSizeFileName } from '../../app/lib/domain/scene/scene-thumbnail-sizes'
import {
	createSaveAccessWorld,
	type SaveAccessWorld
} from './scene-save-access-world'

type Service =
	(typeof import('../../app/lib/domain/scene/server/scene-settings-service.server'))['sceneSettingsService']
type Repository =
	typeof import('../../app/lib/domain/scene/server/scene-folder-repository.server')
type Scene = Awaited<ReturnType<SaveAccessWorld['scene']>>

const COLORS = {
	red: '#ff0000',
	blue: '#0000ff',
	green: '#00ff00',
	black: '#000000'
}

const setting = (value: 'true' | '') =>
	vi.stubEnv('PRIVATE_SAVES_ENABLED', value)

describe('a save of a live scene', () => {
	let world: SaveAccessWorld
	let service: Service
	let repository: Repository

	/** Live from its own GLB, through the publish action, with the setting off. */
	const liveScene = async () => {
		const scene = await world.scene(world.full)
		const response = await publish(scene, {
			publishedAssetId: await world.asset(world.full, 'published.glb')
		})
		expect(response.status).toBe(200)
		return scene
	}

	const save = async (
		scene: Scene,
		background: keyof typeof COLORS,
		extra: Record<string, unknown> = {}
	) => {
		const response = await world.save({
			sceneId: scene.id,
			sceneAssetIds: scene.files.sceneAssetIds,
			meta: { name: background, description: '', thumbnailUrl: '' },
			settings: {
				environment: { backdrop: { type: 'color', color: COLORS[background] } }
			},
			...extra
		})
		const body = await response.json()
		expect(body.error).toBeUndefined()
		return body.data
	}

	const publish = (scene: Scene, body: Record<string, unknown>) =>
		world.post({
			action: 'commit-scene-publish',
			requestId: crypto.randomUUID(),
			sceneId: scene.id,
			...body
		})

	const visitors = async (scene: Scene) => {
		const live = await service.getLiveSceneSettings(scene.id)
		return {
			name: live?.meta?.name,
			background: Object.entries(COLORS).find(
				([, color]) =>
					JSON.stringify(live?.settings.environment?.backdrop) ===
					JSON.stringify({ type: 'color', color })
			)?.[0]
		}
	}
	const manifest = async (scene: Scene) => {
		const { buildEmbedSceneManifest } =
			await import('../../app/lib/domain/scene/server/scene-manifest.server')
		return JSON.stringify(
			await buildEmbedSceneManifest(
				scene.id,
				{ assetId: 'glb', fileName: null, mimeType: null, byteSize: null },
				(id) => id
			)
		)
	}
	const exists = async (assetId: string) =>
		(
			await world.db
				.select({ id: world.schema.assets.id })
				.from(world.schema.assets)
				.where(eq(world.schema.assets.id, assetId))
		).length === 1

	beforeAll(async () => {
		world = await createSaveAccessWorld()
		;({ sceneSettingsService: service } =
			await import('../../app/lib/domain/scene/server/scene-settings-service.server'))
		repository =
			await import('../../app/lib/domain/scene/server/scene-folder-repository.server')
		world.signIn('owner')
	})
	afterEach(async () => {
		vi.unstubAllEnvs()
		// The free plan allows three live scenes.
		await world.db
			.delete(world.schema.scenes)
			.where(eq(world.schema.scenes.projectId, world.full.id))
	})
	afterAll(() => world.dispose())

	it('goes live with the setting off, as does a rename', async () => {
		const scene = await liveScene()

		expect((await save(scene, 'red')).stats.savesArePrivate).toBe(false)
		expect(await visitors(scene)).toEqual({ name: 'red', background: 'red' })

		await repository.renameScene(scene.id, world.people.owner, 'Renamed')
		expect((await visitors(scene)).name).toBe('Renamed')
	})

	it('stays private with the setting on until it is published, whole', async () => {
		const scene = await liveScene()
		await save(scene, 'red')
		setting('true')

		const before = await manifest(scene)
		const beforeCopy = new Date()
		const { stats } = await save(scene, 'blue')
		expect(stats.savesArePrivate).toBe(true)
		// When visitors' version was saved, which the panel dates it by.
		expect(new Date(stats.live.savedAt).getTime()).toBeLessThanOrEqual(
			beforeCopy.getTime()
		)
		await save(scene, 'green')
		// To the byte, the time a browser's stored manifest is checked by included.
		expect(await manifest(scene)).toBe(before)

		const published = await publish(scene, { model: 'live' })
		expect(published.status).toBe(200)
		expect((await published.json()).data).toMatchObject({
			stats: { savesArePrivate: true, live: null }
		})
		expect(await visitors(scene)).toEqual({
			name: 'green',
			background: 'green'
		})

		await save(scene, 'black')
		expect((await visitors(scene)).background).toBe('green')
	})

	it.each(['list', 'page'])(
		'keeps a rename in the %s for the publish',
		async (from) => {
			const scene = await liveScene()
			setting('true')

			if (from === 'list') {
				await repository.renameScene(scene.id, world.people.owner, 'Renamed')
			} else {
				const { SceneAccess } =
					await import('../../app/lib/domain/access/resource-access.server')
				const access = await SceneAccess.resolve(scene.id, {
					userId: world.people.owner,
					operation: 'scene:update'
				})
				await repository.updateSceneMetadata(access!, { name: 'Renamed' })
			}

			expect((await world.stored(scene.id))?.name).toBe('Renamed')
			expect((await visitors(scene)).name).toBe('Chair')
		}
	)

	/** What the scene page says, which reads it on the server. */
	const summary = async (scene: Scene) => {
		const { SceneAccess } =
			await import('../../app/lib/domain/access/resource-access.server')
		const access = await SceneAccess.resolve(scene.id, {
			userId: world.people.owner,
			operation: 'scene:read'
		})
		return service.summarizePublication(access!)
	}

	it('is named on the scene page until it is published', async () => {
		const draft = await world.scene(world.full)
		expect(await summary(draft)).toMatchObject({ state: 'draft', changes: [] })

		const scene = await liveScene()
		await save(scene, 'red')
		// Live at once, so nothing waits.
		expect(await summary(scene)).toMatchObject({
			state: 'live',
			savesArePrivate: false
		})

		setting('true')
		const wentLive = (await service.getLiveSceneSettings(scene.id))
			?.settingsUpdatedAt
		await save(scene, 'blue', {
			meta: { name: 'Renamed', description: '', thumbnailUrl: '' }
		})
		expect(await summary(scene)).toEqual({
			state: 'changed',
			changes: ['Background', 'Name'],
			// The save that went live after the publish.
			visitorsVersionDate: wentLive?.toISOString(),
			savesArePrivate: true
		})

		await publish(scene, { model: 'live' })
		expect(await summary(scene)).toMatchObject({ state: 'live', changes: [] })
	})

	it('is what the full preview shows, to members alone', async () => {
		const { loader: preview } =
			await import('../../app/routes/layouts/preview-layout')
		const { loader: manifestRoute } =
			await import('../../app/routes/api/scenes.$sceneId')
		const { buildPreviewSceneEndpoint } =
			await import('../../app/lib/domain/scene/client/preview-scene-endpoint')
		const projectId = world.full.id
		const params = (scene: Scene) => ({ projectId, sceneId: scene.id })
		const page = async (scene: Scene) => {
			const { data } = (await preview({
				request: new Request(
					`http://localhost/preview/${projectId}/${scene.id}`
				),
				params: params(scene)
			} as never)) as {
				data: { savedVersion: boolean; manifest: object | null }
			}
			return { saved: data.savedVersion, inline: data.manifest !== null }
		}
		const fetched = async (scene: Scene, savedVersion: boolean) => {
			const response = (await manifestRoute({
				request: new Request(
					new URL(
						buildPreviewSceneEndpoint({ ...params(scene), savedVersion }),
						'http://localhost'
					)
				),
				params: params(scene)
			} as never)) as Response
			const { data } = await response.json()
			return { name: data?.meta?.name, etag: response.headers.get('etag') }
		}

		const scene = await liveScene()
		setting('true')
		await save(scene, 'red')
		await publish(scene, { model: 'live' })
		expect(await page(scene)).toEqual({ saved: false, inline: true })

		await save(scene, 'blue')
		expect(await page(scene)).toEqual({ saved: true, inline: false })
		// Untagged: a rename would leave a tag of the settings unchanged.
		expect(await fetched(scene, true)).toEqual({ name: 'blue', etag: null })
		expect((await fetched(scene, false)).name).toBe('red')

		world.signInAs('', 'nobody')
		try {
			expect((await fetched(scene, true)).name).toBe('red')
		} finally {
			world.signIn('owner')
		}
	})

	it('is named where the live file was made before that was recorded', async () => {
		const scene = await liveScene()
		await world.db
			.update(world.schema.scenePublished)
			.set({ sourceFingerprint: null })
			.where(eq(world.schema.scenePublished.sceneId, scene.id))
		await save(scene, 'red')
		expect(await summary(scene)).toMatchObject({ state: 'unsure', changes: [] })

		setting('true')
		await save(scene, 'blue')
		expect(await summary(scene)).toMatchObject({
			state: 'changed',
			changes: ['Background', 'Name']
		})
	})

	// Servers restart one after another when the setting changes.
	it('keeps a rename private when the page said so, whatever the server', async () => {
		const scene = await liveScene()
		const { SceneAccess } =
			await import('../../app/lib/domain/access/resource-access.server')
		const access = await SceneAccess.resolve(scene.id, {
			userId: world.people.owner,
			operation: 'scene:update'
		})

		await repository.updateSceneMetadata(access!, { name: 'Seen' })
		expect((await visitors(scene)).name).toBe('Seen')

		await repository.updateSceneMetadata(access!, {
			name: 'Waiting',
			promisedPrivate: true
		})
		expect((await visitors(scene)).name).toBe('Seen')
		expect((await summary(scene)).changes).toEqual(['Name'])
	})

	it('puts nothing live when the setting is turned off again', async () => {
		const scene = await liveScene()
		await save(scene, 'red')
		setting('true')
		await save(scene, 'blue')
		setting('')

		expect((await visitors(scene)).background).toBe('red')
		// The next save must not carry the waiting one with it.
		expect((await save(scene, 'green')).stats.savesArePrivate).toBe(true)
		expect((await visitors(scene)).background).toBe('red')

		// A publish does, and the scene saves live again from then on.
		const published = await publish(scene, { model: 'live' })
		expect((await published.json()).data).toMatchObject({
			stats: { savesArePrivate: false, live: null }
		})
		expect((await visitors(scene)).background).toBe('green')
		expect((await save(scene, 'black')).stats.savesArePrivate).toBe(false)
		expect((await visitors(scene)).background).toBe('black')
	})

	it('goes live again at once, where nothing waits, when it is turned off', async () => {
		setting('true')
		const scene = await liveScene()
		await save(scene, 'red')
		await publish(scene, { model: 'live' })
		setting('')

		expect((await save(scene, 'blue')).stats.savesArePrivate).toBe(false)
		expect((await visitors(scene)).background).toBe('blue')
	})

	it('takes no copy for a save that changes nothing or is refused', async () => {
		const scene = await liveScene()
		await save(scene, 'red')
		setting('true')

		await save(scene, 'red')
		await repository.renameScene(scene.id, world.people.owner, 'red')
		await world.save({
			sceneId: scene.id,
			sceneAssetIds: scene.files.sceneAssetIds,
			settings: {
				hotspots: [
					{
						id: crypto.randomUUID(),
						name: 'Elsewhere',
						worldPosition: [0, 0, 0],
						visible: true,
						internalOnly: false,
						stylePreset: 'image',
						payloadUrl: 'https://elsewhere.test/image.png'
					}
				]
			}
		})
		setting('')

		expect((await save(scene, 'blue')).stats.savesArePrivate).toBe(false)
		expect((await visitors(scene)).background).toBe('blue')
	})

	it('puts a shadow and thumbnail the app draws itself live at once', async () => {
		const scene = await liveScene()
		await save(scene, 'red')
		setting('true')
		const bake = await world.asset(world.full, PERSISTED_BAKE_FILENAME)
		const thumbnail = await world.asset(world.full, SCENE_THUMBNAIL_FILENAME)
		const drawn = {
			sceneAssetIds: [...scene.files.sceneAssetIds, bake, thumbnail],
			meta: {
				...named('red'),
				thumbnailUrl: `/api/scenes/${scene.id}/thumbnail/${thumbnail}`
			}
		}
		const settings = {
			environment: { backdrop: { type: 'color', color: COLORS.red } },
			shadows: { baked: { assetId: bake, signature: 's' } }
		}

		const filled = await save(scene, 'red', { ...drawn, settings })
		expect(filled.stats.live).toBeNull()
		const live = await service.getLiveSceneSettings(scene.id)
		expect(live?.settings.shadows?.baked?.assetId).toBe(bake)
		expect(live?.meta?.thumbnailUrl).toContain(thumbnail)

		// Not together with a change of the author's own.
		await save(scene, 'blue', {
			...drawn,
			settings: {
				...settings,
				shadows: {},
				environment: { backdrop: { type: 'color', color: COLORS.blue } }
			}
		})
		expect((await visitors(scene)).background).toBe('red')
	})

	it('keeps every file visitors fetch when a private save swaps them all', async () => {
		setting('true')
		const scene = await world.scene(world.full)
		const filesOf = async () => {
			const [bake, thumbnail, small, large] = await Promise.all(
				[
					PERSISTED_BAKE_FILENAME,
					SCENE_THUMBNAIL_FILENAME,
					thumbnailSizeFileName(640),
					thumbnailSizeFileName(1280)
				].map((name) => world.asset(world.full, name))
			)
			const artwork = await world.asset(
				world.full,
				hotspotArtworkFileName(crypto.randomUUID(), 'image/png')
			)
			await world.db
				.update(world.schema.assets)
				.set({ mimeType: 'image/png' })
				.where(eq(world.schema.assets.id, artwork))
			return { bake, thumbnail, small, large, artwork }
		}
		const saveWith = (files: Awaited<ReturnType<typeof filesOf>>) =>
			save(scene, 'red', {
				sceneAssetIds: [...scene.files.sceneAssetIds, ...Object.values(files)],
				meta: {
					...named('red'),
					thumbnailUrl: `/api/scenes/${scene.id}/thumbnail/${files.thumbnail}`
				},
				settings: {
					presentation: { showLoadingThumbnail: true },
					shadows: { baked: { assetId: files.bake, signature: files.bake } },
					hotspots: [
						{
							id: crypto.randomUUID(),
							name: 'Marker',
							worldPosition: [0, 0, 0],
							visible: true,
							internalOnly: false,
							stylePreset: 'image',
							payloadUrl: `/api/scenes/${scene.id}/assets/${files.artwork}`
						}
					]
				}
			})

		const first = await filesOf()
		await saveWith(first)
		await publish(scene, {
			publishedAssetId: await world.asset(world.full, 'published.glb')
		})
		const before = await manifest(scene)
		for (const id of Object.values(first)) expect(before).toContain(id)

		await saveWith(await filesOf())
		// Postgres returns rows as it likes, and only an order both reads name
		// keeps one version's manifest the same bytes.
		const read =
			await import('../../app/lib/domain/scene/server/scene-settings-repository.server')
		const [saved, live] = await world.db.transaction(async (tx) => [
			(await read.getSceneSettingsWithAssetsRow(tx, scene.id))?.assets,
			(await read.getPublicationCopy(tx, scene.id))?.live?.assets
		])
		for (const files of [saved, live]) {
			const ids = files?.map(({ id }) => id) ?? []
			expect(ids.length).toBeGreaterThan(4)
			expect(ids).toEqual([...ids].sort())
		}

		expect(await manifest(scene)).toBe(before)
		for (const id of Object.values(first)) expect(await exists(id)).toBe(true)
	})

	it('keeps what the page promised on a server that still has the setting off', async () => {
		const scene = await liveScene()
		await save(scene, 'red')

		const saved = await save(scene, 'blue', { promisedPrivate: 'true' })

		expect(saved.stats.savesArePrivate).toBe(true)
		expect((await visitors(scene)).background).toBe('red')
	})

	it('publishes without a GLB only while the live one fits', async () => {
		setting('true')
		const scene = await liveScene()
		await save(scene, 'red', {
			sceneAssetIds: [scene.files.sceneAssetIds[0]]
		})

		const refused = await publish(scene, { model: 'live' })
		expect(refused.status).toBe(409)
		expect(await refused.json()).toMatchObject({ code: 'model_file_required' })
		expect((await visitors(scene)).background).toBeUndefined()

		// An upload that lost its id is a bad request, never a settings publish.
		expect((await publish(scene, {})).status).toBe(400)

		const draft = await world.scene(world.full)
		expect((await publish(draft, { model: 'live' })).status).toBe(409)
	})

	it('publishes with a GLB when the live one cannot say what it bakes', async () => {
		setting('true')
		const scene = await liveScene()
		const [{ sourceFingerprint }] = await world.db
			.select()
			.from(world.schema.scenePublished)
			.where(eq(world.schema.scenePublished.sceneId, scene.id))
		const { bakes: _, ...older } = JSON.parse(sourceFingerprint!)
		await world.db
			.update(world.schema.scenePublished)
			.set({ sourceFingerprint: JSON.stringify(older) })
			.where(eq(world.schema.scenePublished.sceneId, scene.id))
		await save(scene, 'red')

		expect((await publish(scene, { model: 'live' })).status).toBe(409)
	})

	it('lets a publish name an older save while saves go live', async () => {
		const scene = await liveScene()
		await save(scene, 'red')

		const response = await publish(scene, {
			model: 'live',
			savedAt: '2020-01-01T00:00:00.000Z',
			savedName: 'Older',
			savedDescription: ''
		})
		expect(response.status).toBe(200)
	})

	it.each([
		['saved', (scene: Scene) => save(scene, 'blue', { meta: named('red') })],
		[
			'renamed',
			(scene: Scene) =>
				repository.renameScene(scene.id, world.people.member, 'Theirs')
		],
		[
			'described',
			async (scene: Scene) => {
				const { SceneAccess } =
					await import('../../app/lib/domain/access/resource-access.server')
				const access = await SceneAccess.resolve(scene.id, {
					userId: world.people.member,
					operation: 'scene:update'
				})
				await repository.updateSceneMetadata(access!, {
					name: 'red',
					description: 'Theirs'
				})
			}
		]
	])(
		'refuses to publish what a colleague %s meanwhile',
		async (_, meanwhile) => {
			setting('true')
			const scene = await world.scene(world.home)
			await publish(scene, {
				publishedAssetId: await world.asset(world.home, 'published.glb')
			})
			const mine = await save(scene, 'red')
			const madeFrom = {
				savedAt: mine.updatedAt,
				savedName: 'red',
				savedDescription: ''
			}
			await meanwhile(scene)

			const refused = await publish(scene, { model: 'live', ...madeFrom })
			expect(refused.status).toBe(409)
			expect((await refused.json()).error).toMatch(
				/^This scene was saved elsewhere/
			)
			expect((await visitors(scene)).background).toBeUndefined()

			const again = await save(scene, 'red')
			const accepted = await publish(scene, {
				model: 'live',
				...madeFrom,
				savedAt: again.updatedAt
			})
			expect(accepted.status).toBe(200)
			expect((await visitors(scene)).background).toBe('red')
		}
	)

	it('keeps the files visitors use, and drops them once nobody does', async () => {
		setting('true')
		const scene = await world.scene(world.full)
		const bakes = [
			await world.asset(world.full, PERSISTED_BAKE_FILENAME),
			await world.asset(world.full, PERSISTED_BAKE_FILENAME),
			await world.asset(world.full, PERSISTED_BAKE_FILENAME)
		]
		const saveWith = (bake: string) =>
			save(scene, 'red', {
				// The shadow alone would go live by itself.
				meta: named(bake),
				sceneAssetIds: [...scene.files.sceneAssetIds, bake],
				settings: { shadows: { baked: { assetId: bake, signature: bake } } }
			})
		const files = async () =>
			Promise.all([...bakes, glb].map((assetId) => exists(assetId)))

		await saveWith(bakes[0])
		const glb = await world.asset(world.full, 'published.glb')
		await publish(scene, { publishedAssetId: glb })

		await saveWith(bakes[1])
		expect(await files()).toEqual([true, true, true, true])

		// The GLB stays: this publish keeps it.
		await publish(scene, { model: 'live' })
		expect(await files()).toEqual([false, true, true, true])

		await saveWith(bakes[2])
		await world.post({
			action: 'revoke-scene-publish',
			requestId: crypto.randomUUID(),
			sceneId: scene.id
		})
		expect(await files()).toEqual([false, false, true, false])
	})
})

const named = (name: string) => ({ name, description: '', thumbnailUrl: '' })
