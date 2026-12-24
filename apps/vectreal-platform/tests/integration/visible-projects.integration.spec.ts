/**
 * Every lookup that finds projects, or what is in them, for a person: each
 * must answer for exactly the projects that person can open. A lookup that
 * decides on its own shows up here as the one that disagrees.
 */
import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { MembershipRole } from '../../app/lib/domain/dashboard/dashboard-operations'

const session = vi.hoisted(() => ({ userId: '', opensNothing: false }))
vi.mock('../../app/lib/http/auth.server', () => ({
	getAuthUser: async () => ({
		user: { id: session.userId },
		headers: new Headers()
	})
}))

// Stands in for somebody who can open only part of an organization.
vi.mock(
	'../../app/lib/domain/project/project-repository.server',
	async (importOriginal) => {
		const original =
			await importOriginal<
				typeof import('../../app/lib/domain/project/project-repository.server')
			>()
		return {
			...original,
			getUserProjects: async (userId: string) =>
				session.opensNothing ? [] : original.getUserProjects(userId)
		}
	}
)

const PEOPLE = [
	'owner',
	'admin',
	'member',
	'added',
	'external',
	'idle',
	'both',
	'former'
] as const
type Person = (typeof PEOPLE)[number]

const PROJECTS = ['chairs', 'lamps', 'elsewhere'] as const
type ProjectName = (typeof PROJECTS)[number]

/** Of 1000 bytes each. The biggest cut is in the project fewest can open. */
const PUBLISHED_BYTES: Record<ProjectName, number> = {
	chairs: 500,
	lamps: 300,
	elsewhere: 100
}

/**
 * Who can open what, and as whom. Chairs is open to its organization and Lamps
 * is private, with `added` and `external` on it. `idle` is external and on
 * nothing. Anybody else can open nothing.
 */
const CAN_OPEN: Record<Person, Partial<Record<ProjectName, MembershipRole>>> = {
	owner: { chairs: 'owner', lamps: 'owner' },
	admin: { chairs: 'admin', lamps: 'admin' },
	member: { chairs: 'member' },
	added: { chairs: 'member', lamps: 'member' },
	external: { lamps: 'external' },
	idle: {},
	both: { chairs: 'member', elsewhere: 'owner' },
	former: {}
}

async function createWorld() {
	const schema = await import('../../app/db/schema')
	const db = (await import('../../app/db/client')).getDbClient()

	const people = Object.fromEntries(
		PEOPLE.map((name) => [name, randomUUID()])
	) as Record<Person, string>
	await db.insert(schema.users).values(
		PEOPLE.map((name) => ({
			id: people[name],
			name,
			email: `${name}-${people[name]}@visible.test`
		}))
	)

	const organizations = { studio: randomUUID(), other: randomUUID() }
	await db.insert(schema.organizations).values([
		{ id: organizations.studio, name: 'Studio', ownerId: people.owner },
		{ id: organizations.other, name: 'Other', ownerId: people.both }
	])
	const { studio, other } = organizations
	await db.insert(schema.organizationMemberships).values([
		{ organizationId: studio, userId: people.owner, role: 'owner' },
		{ organizationId: studio, userId: people.admin, role: 'admin' },
		{ organizationId: studio, userId: people.member, role: 'member' },
		{ organizationId: studio, userId: people.added, role: 'member' },
		{ organizationId: studio, userId: people.external, role: 'external' },
		{ organizationId: studio, userId: people.idle, role: 'external' },
		{ organizationId: studio, userId: people.both, role: 'member' },
		{ organizationId: studio, userId: people.former, role: 'member' },
		{ organizationId: other, userId: people.both, role: 'owner' }
	])
	await db
		.delete(schema.organizationMemberships)
		.where(eq(schema.organizationMemberships.userId, people.former))

	const project = async (name: ProjectName, organizationId: string) => {
		const id = randomUUID()
		const folderId = randomUUID()
		const sceneId = randomUUID()
		await db.insert(schema.projects).values({ id, organizationId, name })
		await db.insert(schema.sceneFolders).values({
			id: folderId,
			projectId: id,
			ownerId: people.member,
			name: `${name} folder`
		})
		await db
			.insert(schema.scenes)
			.values({ id: sceneId, projectId: id, name: `${name} scene` })

		const assetFolderId = randomUUID()
		const assetId = randomUUID()
		await db
			.insert(schema.folders)
			.values({ id: assetFolderId, projectId: id, name: 'Scene Assets' })
		await db.insert(schema.assets).values({
			id: assetId,
			folderId: assetFolderId,
			name: 'scene.glb',
			type: 'model',
			filePath: `visible/${assetId}/scene.glb`,
			fileSize: PUBLISHED_BYTES[name],
			ownerId: people.owner
		})
		await db
			.insert(schema.scenePublished)
			.values({ sceneId, assetId, publishedBy: people.owner })
		await db.insert(schema.sceneStats).values({
			sceneId,
			createdBy: people.owner,
			initialSceneBytes: 1000
		})
		return { id, organizationId, folderId, sceneId }
	}

	const projects = {
		chairs: await project('chairs', studio),
		lamps: await project('lamps', studio),
		elsewhere: await project('elsewhere', other)
	} satisfies Record<ProjectName, unknown>
	await db
		.update(schema.projects)
		.set({ access: 'private' })
		.where(eq(schema.projects.id, projects.lamps.id))
	await db.insert(schema.projectMembers).values(
		[people.added, people.external].map((userId) => ({
			projectId: projects.lamps.id,
			organizationId: studio,
			userId
		}))
	)

	return {
		people,
		organizations,
		projects,
		dispose: async () => {
			await db
				.delete(schema.organizations)
				.where(inArray(schema.organizations.id, Object.values(organizations)))
			await db
				.delete(schema.users)
				.where(inArray(schema.users.id, Object.values(people)))
		}
	}
}

let world: Awaited<ReturnType<typeof createWorld>>
let lookups: Awaited<ReturnType<typeof loadLookups>>
let pages: Awaited<ReturnType<typeof loadPages>>

async function loadLookups() {
	return {
		...(await import('../../app/lib/domain/dashboard/dashboard-permissions.server')),
		...(await import('../../app/lib/domain/dashboard/dashboard-entity-loader.server')),
		...(await import('../../app/lib/domain/dashboard/dashboard-facts-repository.server')),
		...(await import('../../app/lib/domain/project/project-repository.server')),
		...(await import('../../app/lib/domain/scene/server/scene-folder-repository.server'))
	}
}

async function loadPages() {
	return {
		projects: await import('../../app/routes/dashboard-page/projects/projects'),
		'projects-new':
			await import('../../app/routes/dashboard-page/projects/projects-new')
	}
}

beforeAll(async () => {
	world = await createWorld()
	lookups = await loadLookups()
	pages = await loadPages()
})
afterAll(() => world?.dispose())

const names = (found: Iterable<{ name: string }>) =>
	[...found].map(({ name }) => name).sort()
const opens = (person: Person) =>
	PROJECTS.filter((name) => CAN_OPEN[person][name]).sort()

describe.each(PEOPLE)('%s', (person) => {
	it('lists the projects they can open', async () => {
		const id = world.people[person]
		const [listed, sidebar] = await Promise.all([
			lookups.getUserProjects(id),
			lookups.getSidebarProjects(id, 10)
		])

		expect(names(listed.map(({ project }) => project))).toEqual(opens(person))
		expect(names(sidebar)).toEqual(opens(person))
	})

	it('lists the scenes in them', async () => {
		const id = world.people[person]
		const scenes = opens(person).map((name) => `${name} scene`)
		const projectIds = PROJECTS.map((name) => world.projects[name].id)

		expect(names(await lookups.getRecentScenesForUser(id, 10))).toEqual(scenes)
		expect(
			names(
				[...(await lookups.getProjectsScenes(projectIds, id)).values()].flat()
			)
		).toEqual(scenes)
	})

	it('counts only what is in them', async () => {
		const facts = await lookups.getDashboardFactsForUser(world.people[person])

		expect(facts).toMatchObject({
			projectCount: opens(person).length,
			sceneCount: opens(person).length
		})
		const smallest = opens(person).sort(
			(a, b) => PUBLISHED_BYTES[a] - PUBLISHED_BYTES[b]
		)[0]
		expect(facts.biggestCut?.sceneName).toBe(smallest && `${smallest} scene`)
	})

	it('finds each project, folder and scene, or nothing', async () => {
		const id = world.people[person]

		for (const name of PROJECTS) {
			const { id: projectId, folderId, sceneId } = world.projects[name]
			const role = CAN_OPEN[person][name]
			const open = Boolean(role)

			expect(Boolean(await lookups.getProject(projectId, id))).toBe(open)
			expect(Boolean(await lookups.getSceneFolder(folderId, id))).toBe(open)
			expect(Boolean(await lookups.getScene(sceneId, id))).toBe(open)
			for (const list of [
				lookups.getRootScenes,
				lookups.getRootSceneFolders,
				lookups.getSceneFolderTree
			]) {
				const answer = list(projectId, id)
				await (open
					? expect(answer).resolves.toHaveLength(1)
					: expect(answer).rejects.toThrow('does not have access'))
			}

			expect(await lookups.getSceneFolderAncestry(folderId, id)).toHaveLength(
				open ? 1 : 0
			)
			for (const list of [lookups.getFolderScenes, lookups.getChildFolders]) {
				const answer = list(folderId, id)
				await (open
					? expect(answer).resolves.toEqual([])
					: expect(answer).rejects.toThrow('not found or access denied'))
			}
			if (!open) {
				await expect(
					lookups.updateProject(projectId, { name: 'Taken' }, id)
				).rejects.toThrow('not found or access denied')
				await expect(lookups.deleteProject(projectId, id)).rejects.toThrow(
					'not found or access denied'
				)
			}
		}
	})

	it('acts with their role there, or with none', async () => {
		const id = world.people[person]

		for (const name of PROJECTS) {
			const {
				id: projectId,
				organizationId,
				folderId,
				sceneId
			} = world.projects[name]
			const role = CAN_OPEN[person][name]
			const place = role ? { projectId, organizationId, role } : null

			for (const answer of [
				await lookups.resolveProjectMembership(projectId, id),
				await lookups.resolveSceneMembership(sceneId, id),
				await lookups.resolveSceneFolderMembership(folderId, id)
			]) {
				if (place) expect(answer).toMatchObject(place)
				else expect(answer).toBeNull()
			}

			const loaded = await lookups.loadDashboardEntityRefs(
				[
					{ type: 'project', id: projectId },
					{ type: 'folder', id: folderId },
					{ type: 'scene', id: sceneId }
				],
				id
			)
			expect([...loaded.keys()].sort()).toEqual(
				role ? [projectId, folderId, sceneId].sort() : []
			)
			expect([...loaded.values()].every((entity) => entity.role === role)).toBe(
				true
			)
		}
	})
})

it('counts every project of an organization against its plan', async () => {
	const { studio, other } = world.organizations

	expect(await lookups.countOrganizationProjects([studio, other])).toEqual(
		new Map([
			[studio, 2],
			[other, 1]
		])
	)
})

it.each(['projects', 'projects-new'] as const)(
	'shows that count on the %s page, whatever the person can open',
	async (page) => {
		const { studio, other } = world.organizations
		session.opensNothing = true

		const counts = async (person: Person) => {
			session.userId = world.people[person]
			const answer = await pages[page].loader({
				request: new Request('http://localhost/dashboard/projects')
			} as never)
			return Object.fromEntries(
				Object.entries(answer.data.projectCreationCapabilities).map(
					([id, { projectsTotal }]) => [id, projectsTotal]
				)
			)
		}

		try {
			expect(await counts('owner')).toEqual({ [studio]: 2 })
			// Only whoever manages billing is told the number.
			expect(await counts('both')).toEqual({ [studio]: null, [other]: 1 })
		} finally {
			session.opensNothing = false
		}
	}
)

it('adds a project only for somebody in the organization', async () => {
	await expect(
		lookups.createProject(
			world.organizations.studio,
			'Tables',
			world.people.former
		)
	).rejects.toThrow('does not have access to this organization')
	await expect(
		lookups.createProject(
			world.organizations.studio,
			'Tables',
			world.people.external
		)
	).rejects.toThrow('Your role is external.')
})

it('gives an agent the projects its person can open in one organization', async () => {
	const { studio, other } = world.organizations
	const list = async (organizationId: string, person: Person) =>
		names(
			await lookups.listOrganizationProjects(
				organizationId,
				world.people[person]
			)
		)

	expect(await list(studio, 'admin')).toEqual(['chairs', 'lamps'])
	expect(await list(studio, 'both')).toEqual(['chairs'])
	expect(await list(studio, 'external')).toEqual(['lamps'])
	expect(await list(other, 'both')).toEqual(['elsewhere'])
	expect(await list(studio, 'member')).toEqual(['chairs'])
	expect(await list(other, 'member')).toEqual([])
	expect(await list(studio, 'former')).toEqual([])
})
