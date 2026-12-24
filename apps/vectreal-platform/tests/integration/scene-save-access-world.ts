/**
 * Two organizations, their people and a way to post to `/api/scenes` as any of
 * them. `owner` owns both organizations and `member` belongs to both.
 */

import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'
import { vi } from 'vitest'

const session = vi.hoisted(() => ({
	user: { id: '', email: '', user_metadata: {} }
}))
/** Every file written to or removed from storage. */
const storageCalls = vi.hoisted((): string[] => [])

vi.mock('../../app/lib/http/auth.server', () => ({
	getAuthUser: async () =>
		session.user.id
			? { user: session.user, headers: new Headers() }
			: new Response('Unauthorized', { status: 401 })
}))

/*
  Two saves at a time, kept in the database, so for every spec file at once:
  the files run side by side and would refuse each other's saves. The limit
  has its own spec, `save-limit.integration.spec.ts`.
*/
vi.mock(
	'../../app/lib/domain/scene/server/scene-action-guard.server',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		acquireHeavySceneActionToken: async () => ({ place: '', takenAt: '' }),
		releaseHeavySceneActionToken: async () => undefined
	})
)

vi.mock('@supabase/supabase-js', () => ({
	createClient: () => ({
		storage: {
			getBucket: async () => ({ data: { name: 'assets' }, error: null }),
			createBucket: async () => ({ data: null, error: null }),
			from: () => ({
				upload: async (path: string) => {
					storageCalls.push(`upload ${path}`)
					return { data: { path }, error: null }
				},
				remove: async (paths: string[]) => {
					storageCalls.push(...paths.map((path) => `remove ${path}`))
					return { data: null, error: null }
				},
				download: async () => ({ data: new Blob(['file']), error: null })
			})
		}
	})
}))

type Project = { id: string; organizationId: string; assetFolderId: string }
type Person = 'owner' | 'member'
export type SaveAccessWorld = Awaited<ReturnType<typeof createSaveAccessWorld>>

export async function createSaveAccessWorld() {
	process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321'
	process.env.SUPABASE_SECRET_KEY ??= 'integration-test-key'

	const schema = await import('../../app/db/schema')
	const db = (await import('../../app/db/client')).getDbClient()
	const { action } = await import('../../app/routes/api/scenes.$sceneId')

	const people: Record<Person, string> = {
		owner: randomUUID(),
		member: randomUUID()
	}
	await db.insert(schema.users).values(
		Object.entries(people).map(([name, id]) => ({
			id,
			name,
			email: `${name}-${id}@access.test`
		}))
	)

	const organization = async (owner: string, member?: string) => {
		const id = randomUUID()
		await db
			.insert(schema.organizations)
			.values({ id, name: `access-${id}`, ownerId: owner })
		await db
			.insert(schema.organizationMemberships)
			.values([
				{ organizationId: id, userId: owner, role: 'owner' as const },
				...(member
					? [{ organizationId: id, userId: member, role: 'member' as const }]
					: [])
			])
		return id
	}

	const project = async (organizationId: string): Promise<Project> => {
		const id = randomUUID()
		const assetFolderId = randomUUID()
		await db
			.insert(schema.projects)
			.values({ id, organizationId, name: 'Access' })
		await db
			.insert(schema.folders)
			.values({ id: assetFolderId, projectId: id, name: 'Scene Assets' })
		return { id, organizationId, assetFolderId }
	}

	const homeOrganization = await organization(people.owner, people.member)
	const home = await project(homeOrganization)
	const sibling = await project(homeOrganization)
	const elsewhere = await project(
		await organization(people.owner, people.member)
	)
	const full = await project(await organization(people.owner))

	const asset = async (
		inside: Project,
		name = 'scene.gltf',
		ownerId = people.owner
	) => {
		const id = randomUUID()
		await db.insert(schema.assets).values({
			id,
			folderId: inside.assetFolderId,
			name,
			type: 'model',
			filePath: `access/${id}/${name}`,
			fileSize: 10,
			metadata: { contentHash: id },
			ownerId
		})
		return id
	}

	const folder = async (inside: Project, ownerId = people.owner) => {
		const [row] = await db
			.insert(schema.sceneFolders)
			.values({ projectId: inside.id, ownerId, name: 'Folder' })
			.returning({ id: schema.sceneFolders.id })
		return row.id
	}

	/** A saved scene with two files, optionally published from a third. */
	const scene = async (inside: Project, { published = false } = {}) => {
		const id = randomUUID()
		await db
			.insert(schema.scenes)
			.values({ id, projectId: inside.id, name: 'Chair' })
		const [settings] = await db
			.insert(schema.sceneSettings)
			.values({ sceneId: id, createdBy: people.owner })
			.returning({ id: schema.sceneSettings.id })
		const sceneAssetIds = [
			await asset(inside),
			await asset(inside, 'texture.png')
		]
		await db.insert(schema.sceneAssets).values(
			sceneAssetIds.map((assetId) => ({
				sceneSettingsId: settings.id,
				assetId
			}))
		)
		const publishedAssetId = published
			? await asset(inside, 'published.glb')
			: null
		if (publishedAssetId) {
			await db.insert(schema.scenePublished).values({
				sceneId: id,
				assetId: publishedAssetId,
				publishedBy: people.owner
			})
			await db
				.update(schema.scenes)
				.set({ status: 'published' })
				.where(eq(schema.scenes.id, id))
		}
		return { id, files: { sceneAssetIds }, publishedAssetId }
	}

	/** Everything a write to the scene could have changed. */
	const stored = async (sceneId: string) => {
		const [row] = await db
			.select()
			.from(schema.scenes)
			.where(eq(schema.scenes.id, sceneId))
		if (!row) return null
		const [settings] = await db
			.select()
			.from(schema.sceneSettings)
			.where(eq(schema.sceneSettings.sceneId, sceneId))
		const links = settings
			? await db
					.select({ id: schema.sceneAssets.assetId })
					.from(schema.sceneAssets)
					.where(eq(schema.sceneAssets.sceneSettingsId, settings.id))
			: []
		const publications = await db
			.select()
			.from(schema.scenePublished)
			.where(eq(schema.scenePublished.sceneId, sceneId))
		return {
			...row,
			settings: settings?.presentation ?? null,
			settingsUpdatedAt: settings?.updatedAt ?? null,
			assetIds: links.map(({ id }) => id).sort(),
			publications
		}
	}

	/** What the request guard recorded for a request, which it would replay. */
	const recorded = (requestId: string) =>
		db
			.select()
			.from(schema.sceneActionRequests)
			.where(eq(schema.sceneActionRequests.requestId, requestId))

	const post = async (body: Record<string, unknown>, routeSceneId?: string) =>
		(await action({
			request: new Request(
				`http://localhost/api/scenes${routeSceneId ? `/${routeSceneId}` : ''}`,
				{
					method: 'POST',
					headers: {
						origin: 'http://localhost',
						'content-type': 'application/json'
					},
					body: JSON.stringify(body)
				}
			),
			params: { sceneId: routeSceneId }
		} as never)) as Response

	const save = (body: Record<string, unknown>) =>
		post({
			action: 'commit-scene-save',
			requestId: randomUUID(),
			meta: { name: 'Saved', description: '', thumbnailUrl: '' },
			settings: { presentation: { showInfoPopover: false } },
			...body
		})

	const world = {
		db,
		schema,
		people,
		project,
		home,
		sibling,
		elsewhere,
		full,
		asset,
		folder,
		scene,
		stored,
		recorded,
		post,
		save,
		storageCalls,
		signOut: () => {
			session.user = { id: '', email: '', user_metadata: {} }
		},
		signInAs: (id: string, name: string) => {
			session.user = {
				id,
				email: `${name}-${id}@access.test`,
				user_metadata: {}
			}
		},
		signIn: (person: Person) => {
			world.signInAs(people[person], person)
		},
		dispose: async () => {
			await db
				.delete(schema.organizations)
				.where(inArray(schema.organizations.ownerId, Object.values(people)))
			await db
				.delete(schema.users)
				.where(inArray(schema.users.id, Object.values(people)))
		}
	}
	return world
}
