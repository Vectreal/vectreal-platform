/**
 * An embed code names the project its scene was in when the code was copied.
 * What it shows once the scene has moved: the scene, by the rules of the
 * project it is in now, on every read an embed makes.
 *
 * Runs the real save, embed and file routes against a real Postgres, because
 * each read checks the project for itself.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { eq } from 'drizzle-orm'
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vitest'

import {
	createSaveAccessWorld,
	type SaveAccessWorld
} from './scene-save-access-world'

type Project = SaveAccessWorld['home']
type Scene = Awaited<ReturnType<SaveAccessWorld['scene']>>

const ORIGIN = 'https://embed.test'
const ANY_SITE = 'https://blog.example'
const LISTED_SITE = 'https://shop.example'

const load = async () => ({
	page: (await import('../../app/routes/layouts/embed-layout')).loader,
	manifest: (await import('../../app/routes/api/scenes.$sceneId')).loader,
	file: (await import('../../app/routes/api/scenes.$sceneId.assets.$assetId'))
		.loader,
	...(await import('../../app/lib/domain/embed/oembed-scene.server')),
	...(await import('../../app/lib/domain/embed/published-embed-scene.server')),
	...(await import('../../app/lib/domain/auth/api-key-repository.server')),
	...(await import('../../app/lib/domain/auth/preview-api-key-auth.server')),
	...(await import('../../app/lib/domain/project/project-repository.server')),
	...(await import('../../app/lib/domain/organization/end-organization.server'))
})

describe('the embeds of a scene that moved', () => {
	let world: SaveAccessWorld
	let app: Awaited<ReturnType<typeof load>>
	let from: Project
	let to: Project
	let scene: Scene

	const settle = async (answer: unknown) => {
		try {
			const result = (await answer) as Response | { init: ResponseInit | null }
			return result instanceof Response
				? result.status
				: (result.init?.status ?? 200)
		} catch (thrown) {
			const refusal = thrown as Response & { init?: ResponseInit }
			return refusal.init?.status ?? refusal.status
		}
	}

	/** The status of every read an embed makes, at the address it was copied with. */
	const embed = async ({
		address = from,
		site = ANY_SITE,
		token,
		sceneId = scene.id,
		assetId = scene.publishedAssetId ?? randomUUID()
	}: {
		address?: Project
		site?: string
		token?: string
		sceneId?: string
		assetId?: string
	} = {}) => {
		const get = (path: string, query: Record<string, string>) =>
			new Request(
				`${ORIGIN}${path}?${new URLSearchParams({ ...query, ...(token ? { token } : {}) })}`,
				{ headers: { referer: `${site}/product` } }
			)
		const ids = { sceneId, projectId: address.id }
		const preview = { preview: '1', projectId: address.id }
		return {
			page: await settle(
				app.page({
					request: get(`/embed/${address.id}/${sceneId}`, {}),
					params: ids
				} as never)
			),
			manifest: await settle(
				app.manifest({
					request: get(`/api/scenes/${sceneId}`, preview),
					params: ids
				} as never)
			),
			file: await settle(
				app.file({
					request: get(`/api/scenes/${sceneId}/assets/${assetId}`, preview),
					params: { ...ids, assetId }
				} as never)
			)
		}
	}
	const all = (status: number) => ({
		page: status,
		manifest: status,
		file: status
	})

	const move = async () =>
		world.save({
			sceneId: scene.id,
			targetProjectId: to.id,
			sceneAssetIds: [await world.asset(to)]
		})

	const change = (
		project: Project,
		values: Partial<typeof world.schema.projects.$inferInsert>
	) =>
		world.db
			.update(world.schema.projects)
			.set(values)
			.where(eq(world.schema.projects.id, project.id))

	const listSites = (project: Project) =>
		change(project, {
			allowedEmbedDomains: 'shop.example',
			embedRestricted: true
		})

	const keyFor = async (...projects: Project[]) => {
		const { plaintext } = await app.createApiKey({
			userId: world.people.owner,
			organizationId: from.organizationId,
			name: 'Storefront',
			projectIds: projects.map(({ id }) => id)
		})
		return plaintext
	}

	beforeAll(async () => {
		vi.stubEnv('EMBED_TOKEN_ENCRYPTION_KEY', 'moved-scene-integration-key')
		world = await createSaveAccessWorld()
		app = await load()
	})
	afterAll(async () => {
		vi.unstubAllEnvs()
		await world.dispose()
	})

	beforeEach(async () => {
		vi.stubEnv('PRIVATE_SAVES_ENABLED', '')
		await world.db
			.delete(world.schema.apiKeys)
			.where(eq(world.schema.apiKeys.organizationId, world.home.organizationId))
		from = await world.project(world.home.organizationId)
		to = await world.project(world.home.organizationId)
		scene = await world.scene(from, { published: true })
		world.signIn('owner')
	})

	/** Moves the scene as its owner, then looks at it as a visitor. */
	const moveAndSignOut = async () => {
		expect((await move()).status).toBe(200)
		expect((await world.stored(scene.id))?.projectId).toBe(to.id)
		world.signOut()
	}

	it('keep showing it', async () => {
		world.signOut()
		expect(await embed()).toEqual(all(200))
		world.signIn('owner')

		await moveAndSignOut()

		expect(await embed()).toEqual(all(200))
		expect(await embed({ address: to })).toEqual(all(200))
		expect(await app.findOEmbedScene(scene.id)).toMatchObject({
			found: true
		})
	})

	it('show only on the sites of the project it is in now', async () => {
		await listSites(to)
		await moveAndSignOut()

		expect(await embed({ site: ANY_SITE })).toEqual(all(403))
		expect(await embed({ site: LISTED_SITE })).toEqual(all(200))
		expect(await app.findOEmbedScene(scene.id)).toEqual({
			found: false,
			reason: 'restricted'
		})
	})

	it('are free of the sites of the project it left', async () => {
		await listSites(from)
		await moveAndSignOut()

		expect(await embed({ site: ANY_SITE })).toEqual(all(200))
	})

	it('work with a key that covers the project it is in now', async () => {
		const token = await keyFor(from, to)
		await moveAndSignOut()

		expect(await embed({ token })).toEqual(all(200))
	})

	it('are refused with a key that does not', async () => {
		const token = await keyFor(from)
		await moveAndSignOut()

		expect(await embed({ token })).toEqual(all(404))
		expect(await embed({ address: to, token })).toEqual(all(404))
	})

	it('are held to the new sites with a key, too', async () => {
		await listSites(to)
		const token = await keyFor(from, to)
		await moveAndSignOut()

		expect(await embed({ token, site: ANY_SITE })).toEqual(all(403))
		expect(await embed({ token, site: LISTED_SITE })).toEqual(all(200))
	})

	it('go by the plan of the organization it is in now', async () => {
		to = await world.project(world.elsewhere.organizationId)
		await moveAndSignOut()

		expect(
			await app.authorizeEmbedAccess({
				request: new Request(ORIGIN),
				projectId: from.id,
				sceneId: scene.id
			})
		).toMatchObject({ ok: true, organizationId: to.organizationId })
	})

	/** Links a loading thumbnail, which the live version then uses. */
	const linkThumbnail = async () => {
		const id = await world.asset(from, SCENE_THUMBNAIL_FILENAME)
		const [settings] = await world.db
			.update(world.schema.sceneSettings)
			.set({ presentation: { showLoadingThumbnail: true } })
			.where(eq(world.schema.sceneSettings.sceneId, scene.id))
			.returning()
		await world.db
			.insert(world.schema.sceneAssets)
			.values({ sceneSettingsId: settings.id, assetId: id })
		return id
	}

	it('keep the version that is live when saves are private', async () => {
		vi.stubEnv('PRIVATE_SAVES_ENABLED', 'true')
		const liveFile = await linkThumbnail()
		await moveAndSignOut()

		expect(await world.stored(scene.id)).toMatchObject({ name: 'Saved' })
		expect(await embed()).toEqual(all(200))
		expect(await embed({ assetId: liveFile })).toEqual(all(200))
		expect(await app.findOEmbedScene(scene.id)).toEqual({
			found: true,
			title: 'Chair'
		})
	})

	it('show nothing of a scene that is not published', async () => {
		scene = await world.scene(from)
		await moveAndSignOut()

		expect(await embed()).toEqual(all(404))
		expect(await app.findOEmbedScene(scene.id)).toEqual({
			found: false,
			reason: 'unknown'
		})
	})

	it('show nothing of a scene that went back to draft', async () => {
		await moveAndSignOut()
		await world.db
			.update(world.schema.scenes)
			.set({ status: 'draft' })
			.where(eq(world.schema.scenes.id, scene.id))

		expect(await embed()).toEqual(all(404))
		expect(await app.findOEmbedScene(scene.id)).toMatchObject({ found: false })
	})

	it('do not tell a key holder a draft moved', async () => {
		await listSites(from)
		const token = await keyFor(from)
		await moveAndSignOut()
		await world.db
			.update(world.schema.scenes)
			.set({ status: 'draft' })
			.where(eq(world.schema.scenes.id, scene.id))

		for (const site of [ANY_SITE, LISTED_SITE]) {
			expect(await embed({ token, site })).toEqual(
				await embed({ token, site, sceneId: randomUUID() })
			)
		}
	})

	it('give a member the manifest of a draft at its new address only', async () => {
		scene = await world.scene(from)
		await moveAndSignOut()
		world.signIn('member')

		expect((await embed({ address: to })).manifest).toBe(200)
		expect((await embed({ address: from })).manifest).toBe(404)
	})

	it('keep showing it on a page of ours that names it by its embed URL', async () => {
		const ref = { projectId: from.id, sceneId: scene.id, token: null }
		await moveAndSignOut()

		expect(
			await app.resolvePublishedEmbedScene(new Request(ORIGIN), ref, [])
		).toMatchObject({ title: 'Saved' })
	})

	it('show it to somebody signed in who cannot open its new project', async () => {
		await change(to, { access: 'private' })
		await moveAndSignOut()
		world.signIn('member')

		expect(await embed()).toEqual(all(200))
	})

	it('show it to somebody signed in who can', async () => {
		await moveAndSignOut()
		world.signIn('owner')

		expect(await embed()).toEqual(all(200))
	})

	describe('once the project it left is deleted', () => {
		const pathOf = async (assetId: string) => {
			const [row] = await world.db
				.select({ filePath: world.schema.assets.filePath })
				.from(world.schema.assets)
				.where(eq(world.schema.assets.id, assetId))
			return row?.filePath
		}
		const projectOf = async (assetId: string) => {
			const [row] = await world.db
				.select({ projectId: world.schema.folders.projectId })
				.from(world.schema.assets)
				.innerJoin(
					world.schema.folders,
					eq(world.schema.folders.id, world.schema.assets.folderId)
				)
				.where(eq(world.schema.assets.id, assetId))
			return row?.projectId
		}
		const removed = async (work: () => Promise<unknown>) => {
			world.storageCalls.length = 0
			await work()
			return world.storageCalls.map((call) => call.replace('remove ', ''))
		}
		const deleteLeft = () => app.deleteProject(from.id, world.people.owner)

		it('keep showing it, and only its files stay', async () => {
			const live = scene.publishedAssetId as string
			const livePath = await pathOf(live)
			const leftover = await pathOf(await world.asset(from))
			await moveAndSignOut()

			const gone = await removed(deleteLeft)

			expect(await embed()).toEqual(all(200))
			expect(gone).toContain(leftover)
			expect(gone).not.toContain(livePath)
			expect(await projectOf(live)).toBe(to.id)
		})

		it('keep the files of the version that is live', async () => {
			vi.stubEnv('PRIVATE_SAVES_ENABLED', 'true')
			const liveFile = await linkThumbnail()
			const path = await pathOf(liveFile)
			await moveAndSignOut()

			const gone = await removed(deleteLeft)

			expect(await embed({ assetId: liveFile })).toEqual(all(200))
			expect(gone).not.toContain(path)
		})

		it('keep the files its saved version still uses', async () => {
			const [file] = scene.files.sceneAssetIds
			await world.db
				.update(world.schema.scenes)
				.set({ projectId: to.id })
				.where(eq(world.schema.scenes.id, scene.id))

			await removed(deleteLeft)

			expect(await projectOf(file)).toBe(to.id)
		})

		it('keep showing it in a project that had no files yet', async () => {
			await moveAndSignOut()
			await world.db
				.update(world.schema.folders)
				.set({ name: 'Other' })
				.where(eq(world.schema.folders.id, to.assetFolderId))

			await removed(deleteLeft)

			expect(await embed()).toEqual(all(200))
		})

		it('keep showing it when the whole organization goes', async () => {
			const organizationId = randomUUID()
			await world.db.insert(world.schema.organizations).values({
				id: organizationId,
				name: 'Ending',
				ownerId: world.people.owner
			})
			await world.db.insert(world.schema.organizationMemberships).values({
				organizationId,
				userId: world.people.owner,
				role: 'owner'
			})
			from = await world.project(organizationId)
			scene = await world.scene(from, { published: true })
			const livePath = await pathOf(scene.publishedAssetId as string)
			const leftover = await pathOf(await world.asset(from))
			await moveAndSignOut()

			const files = await world.db.transaction((tx) =>
				app.deleteOrganizationRows(tx, [organizationId])
			)

			expect(files).toContain(leftover)
			expect(files).not.toContain(livePath)
			expect(await embed()).toEqual(all(200))
		})

		it('keep showing it when the move was still being written', async () => {
			let deletion: Promise<unknown> | undefined
			await world.db.transaction(async (tx) => {
				await tx
					.update(world.schema.scenes)
					.set({ projectId: to.id })
					.where(eq(world.schema.scenes.id, scene.id))
				deletion = deleteLeft()
				await new Promise((resolve) => setTimeout(resolve, 300))
			})
			await deletion
			world.signOut()

			expect(await embed()).toEqual(all(200))
		})

		it('do not stop the delete when its new project is being deleted, too', async () => {
			await moveAndSignOut()
			let deletion: Promise<unknown> | undefined
			await world.db.transaction(async (tx) => {
				await tx
					.delete(world.schema.projects)
					.where(eq(world.schema.projects.id, to.id))
				deletion = deleteLeft().then(
					() => 'deleted',
					(error: Error) => error.message
				)
				await new Promise((resolve) => setTimeout(resolve, 300))
			})

			expect(await deletion).toBe('deleted')
			expect(await world.stored(scene.id)).toBeNull()
		})

		it('take a scene that never moved with it, files included', async () => {
			const livePath = await pathOf(scene.publishedAssetId as string)

			expect(await removed(deleteLeft)).toContain(livePath)
			expect(await world.stored(scene.id)).toBeNull()
		})
	})

	describe('and a private project', () => {
		beforeEach(() => world.signIn('member'))

		it.each([
			['into', () => to],
			['out of', () => from]
		])('is not moved %s one by somebody it is closed to', async (_, closed) => {
			await change(closed(), { access: 'private' })
			const before = await world.stored(scene.id)

			expect((await move()).status).toBe(404)
			expect(await world.stored(scene.id)).toEqual(before)
		})
	})
})
