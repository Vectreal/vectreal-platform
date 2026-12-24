/**
 * What comes with private projects and external people, against real tables:
 * what the database refuses to store, what a creator and an external person
 * may do, what each is told about the organization, and where work without a
 * place of its own goes.
 *
 * Which projects each person finds is `visible-projects.integration.spec.ts`;
 * every route as each of them is `route-access.integration.spec.ts`.
 */
import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { DASHBOARD_CONFIRMATION_TOKEN } from '../../app/lib/domain/dashboard/dashboard-confirmation'

const PEOPLE = ['owner', 'admin', 'member', 'external'] as const
type Person = (typeof PEOPLE)[number]

async function load() {
	return {
		schema: await import('../../app/db/schema'),
		db: (await import('../../app/db/client')).getDbClient(),
		projects:
			await import('../../app/lib/domain/project/project-repository.server'),
		organizations:
			await import('../../app/lib/domain/organization/organization-repository.server'),
		organizationProjects:
			await import('../../app/lib/domain/organization/organization-projects.server'),
		folders:
			await import('../../app/lib/domain/scene/server/scene-folder-repository.server'),
		users: await import('../../app/lib/domain/user/user-repository.server'),
		permissions:
			await import('../../app/lib/domain/dashboard/dashboard-permissions.server'),
		mutations:
			await import('../../app/lib/domain/dashboard/dashboard-mutations.server'),
		saves:
			await import('../../app/lib/domain/scene/server/scene-operation-context.server')
	}
}

let app: Awaited<ReturnType<typeof load>>
const people = Object.fromEntries(
	PEOPLE.map((name) => [name, randomUUID()])
) as Record<Person, string>
let organizationId: string
let openId: string
let privateId: string

const addTo = (
	projectId: string,
	userId: string,
	organization = organizationId
) =>
	app.db
		.insert(app.schema.projectMembers)
		.values({ projectId, organizationId: organization, userId })

/** A second organization of the same owner and external person. */
const openElsewhere = async () => {
	const { db, schema } = app
	const [elsewhereId, projectId] = [randomUUID(), randomUUID()]
	await db
		.insert(schema.organizations)
		.values({ id: elsewhereId, name: 'Elsewhere', ownerId: people.owner })
	await db.insert(schema.organizationMemberships).values(
		(['owner', 'external'] as const).map((role) => ({
			organizationId: elsewhereId,
			userId: people[role],
			role
		}))
	)
	await db.insert(schema.projects).values({
		id: projectId,
		organizationId: elsewhereId,
		name: 'Elsewhere',
		access: 'private'
	})
	await addTo(projectId, people.external, elsewhereId)
}

const roleOf = async (person: Person) =>
	(
		await app.db
			.select({ role: app.schema.organizationMemberships.role })
			.from(app.schema.organizationMemberships)
			.where(eq(app.schema.organizationMemberships.userId, people[person]))
	).map(({ role }) => role)

beforeAll(async () => {
	app = await load()
	await app.db.insert(app.schema.users).values(
		PEOPLE.map((name) => ({
			id: people[name],
			// The owner never gave a name, which stores the address as one.
			name: name === 'owner' ? 'boss@secret.test' : `Name of ${name}`,
			email: `${name}-${people[name]}@secret.test`
		}))
	)
}, 60_000)

beforeEach(async () => {
	organizationId = randomUUID()
	// The private one sorts first, which is where a default would be looked for.
	;[privateId, openId] = [randomUUID(), randomUUID()].sort()
	const { db, schema } = app
	await db
		.delete(schema.organizations)
		.where(inArray(schema.organizations.ownerId, Object.values(people)))
	await db
		.insert(schema.organizations)
		.values({ id: organizationId, name: 'Studio', ownerId: people.owner })
	await db
		.insert(schema.organizationMemberships)
		.values(
			PEOPLE.map((role) => ({ organizationId, userId: people[role], role }))
		)
	await db
		.insert(schema.orgSubscriptions)
		.values({ organizationId, plan: 'business', billingState: 'active' })
	await db.insert(schema.projects).values([
		{ id: openId, organizationId, name: 'Open' },
		{ id: privateId, organizationId, name: 'Private', access: 'private' }
	])
	await addTo(privateId, people.external)
})

afterAll(async () => {
	const { db, schema } = app
	await db
		.delete(schema.organizations)
		.where(inArray(schema.organizations.ownerId, Object.values(people)))
	await db
		.delete(schema.users)
		.where(inArray(schema.users.id, Object.values(people)))
})

describe('the people of a project', () => {
	it('are only from its own organization', async () => {
		const otherId = randomUUID()
		await app.db
			.insert(app.schema.organizations)
			.values({ id: otherId, name: 'Other', ownerId: people.owner })
		await app.db
			.insert(app.schema.organizationMemberships)
			.values({ organizationId: otherId, userId: people.owner, role: 'owner' })

		await expect(addTo(openId, people.owner, otherId)).rejects.toThrow()
		await expect(addTo(openId, randomUUID())).rejects.toThrow()
		await expect(addTo(openId, people.owner)).resolves.toBeDefined()
	})

	it('end with the membership, on the next request', async () => {
		const open = () =>
			app.permissions.resolveProjectMembership(privateId, people.external)
		expect(await open()).toMatchObject({ role: 'external' })

		await app.organizations.changeOrganizationMembership(
			organizationId,
			people.admin,
			{ type: 'remove', userId: people.external }
		)

		expect(await open()).toBeNull()
		expect(
			await app.db.$count(
				app.schema.projectMembers,
				eq(app.schema.projectMembers.projectId, privateId)
			)
		).toBe(0)
	})
})

describe('a project somebody created', () => {
	it('is theirs to rename while they are a member, and no longer after', async () => {
		const { id } = await app.projects.createProject(
			organizationId,
			'Mine',
			people.member
		)
		const rename = (name: string) =>
			app.projects.updateProject(id, { name }, people.member)
		expect(await rename('Renamed')).toMatchObject({ name: 'Renamed' })
		await expect(
			app.projects.updateProject(
				id,
				{ allowedEmbedDomains: 'example.com' },
				people.member
			)
		).rejects.toThrow('Your role is member.')
		await expect(
			app.projects.updateProject(openId, { name: 'Taken' }, people.member)
		).rejects.toThrow('Your role is member.')

		await app.db
			.update(app.schema.organizationMemberships)
			.set({ role: 'external' })
			.where(eq(app.schema.organizationMemberships.userId, people.member))
		await expect(rename('Again')).rejects.toThrow('not found')
		await addTo(id, people.member)
		await expect(rename('Again')).rejects.toThrow('Your role is external.')
	})
})

it('names what an owner or admin opens only by that role, to who changes roles', async () => {
	await addTo(privateId, people.admin)
	await openElsewhere()
	const openedByRole = async (as: Person) =>
		(
			await app.organizations.getOrganizationMembers(organizationId, people[as])
		).flatMap(({ membership, openedByRole }) =>
			openedByRole.map(({ name }) => [membership.role, name])
		)
	expect(await openedByRole('owner')).toEqual([['owner', 'Private']])
	expect(await openedByRole('admin')).toEqual([['owner', 'Private']])
	// On the private project, and still not told who else opens it how.
	await addTo(privateId, people.member)
	expect(await openedByRole('member')).toEqual([])
	expect(await openedByRole('external')).toEqual([])

	await app.organizations.changeOrganizationMembership(
		organizationId,
		people.owner,
		{ type: 'hand-over', userId: people.member }
	)
	expect(
		(await app.projects.getUserProjects(people.owner))
			.map(({ project }) => project.name)
			.sort()
	).toEqual(['Elsewhere', 'Open'])
})

describe('an external person', () => {
	const change = (
		change: Parameters<typeof app.organizations.changeOrganizationMembership>[2]
	) =>
		app.organizations.changeOrganizationMembership(
			organizationId,
			people.owner,
			change
		)

	it('becomes a member before anything else', async () => {
		const userId = people.external
		for (const refused of [
			{ type: 'set-role', userId, role: 'admin' },
			{ type: 'set-role', userId, role: 'owner' },
			{ type: 'hand-over', userId }
		] as const) {
			await expect(change(refused)).rejects.toThrow('Make them a member first')
		}
		expect(await roleOf('external')).toEqual(['external'])

		await change({ type: 'set-role', userId, role: 'member' })
		expect(await roleOf('external')).toEqual(['member'])
	})

	it('is an admin’s to remove', async () => {
		await app.organizations.changeOrganizationMembership(
			organizationId,
			people.admin,
			{ type: 'remove', userId: people.external }
		)
		expect(await roleOf('external')).toEqual([])
	})

	it('learns who the owner is and nobody’s address, and no size or plan', async () => {
		const seen = await app.organizations.getOrganizationMembers(
			organizationId,
			people.external
		)
		expect(seen.map(({ user }) => [user.name, user.email])).toEqual([
			[null, null],
			['Name of external', `external-${people.external}@secret.test`]
		])

		const sizeFor = async (person: Person) =>
			(await app.organizations.getOrganizationSizesForUser(people[person])).get(
				organizationId
			)
		expect(await sizeFor('external')).toEqual({
			members: null,
			projects: 1,
			plan: null
		})
		expect(await sizeFor('member')).toEqual({
			members: 4,
			projects: 1,
			plan: 'business'
		})
		expect(await sizeFor('owner')).toMatchObject({ projects: 2 })
	})

	it('is listed with their projects, as far as the reader opens them', async () => {
		await addTo(openId, people.external)
		const other = randomUUID()
		await app.db
			.insert(app.schema.users)
			.values({ id: other, name: 'Other', email: `${other}@secret.test` })
		await app.db
			.insert(app.schema.organizationMemberships)
			.values({ organizationId, userId: other, role: 'external' })
		await addTo(openId, other)
		await openElsewhere()
		// A member's are not said: they open what is open anyway.
		await addTo(openId, people.member)

		const listed = async (as: Person) =>
			(
				await app.organizations.getOrganizationMembers(
					organizationId,
					people[as]
				)
			).flatMap(({ user, projects }) =>
				projects.length > 0 ? [[user.id, projects.map(({ name }) => name)]] : []
			)
		try {
			for (const as of ['owner', 'admin'] as const) {
				expect(await listed(as)).toEqual([
					[people.external, ['Open', 'Private']],
					[other, ['Open']]
				])
			}
			expect(await listed('member')).toEqual([
				[people.external, ['Open']],
				[other, ['Open']]
			])
			expect(await listed('external')).toEqual([
				[people.external, ['Open', 'Private']]
			])
			// Not by the query either, before the people are cut.
			const { getProjectsOfExternalPeople } = app.organizationProjects
			expect([
				...(await getProjectsOfExternalPeople(organizationId, other)).keys()
			]).toEqual([other])
		} finally {
			await app.db
				.delete(app.schema.users)
				.where(eq(app.schema.users.id, other))
		}
	})

	it('opens the rest as a member, and keeps what they had', async () => {
		const names = async () =>
			(await app.projects.getUserProjects(people.external))
				.map(({ project }) => project.name)
				.sort()
		expect(await names()).toEqual(['Private'])
		await change({
			type: 'set-role',
			userId: people.external,
			role: 'member'
		})
		expect(await names()).toEqual(['Open', 'Private'])
	})

	it('is told whom to ask by name, and never by address', async () => {
		expect(await app.organizations.getOwnerNames(organizationId)).toEqual([])
		await app.db
			.update(app.schema.organizationMemberships)
			.set({ role: 'owner' })
			.where(eq(app.schema.organizationMemberships.userId, people.admin))
		expect(await app.organizations.getOwnerNames(organizationId)).toEqual([
			'Name of admin'
		])
	})

	it('deletes a folder of theirs, unless it holds somebody else’s', async () => {
		const folder = async (ownerId: string, parentFolderId: string | null) => {
			const [{ id }] = await app.db
				.insert(app.schema.sceneFolders)
				.values({
					projectId: privateId,
					name: 'Folder',
					ownerId,
					parentFolderId
				})
				.returning()
			return id
		}
		const remove = async (id: string, person: Person, confirm = true) =>
			(
				await app.mutations.executeDashboardMutation(
					{
						verb: 'delete',
						targets: [{ type: 'folder', id }],
						confirmationText: confirm ? DASHBOARD_CONFIRMATION_TOKEN : null
					},
					people[person]
				)
			).results[0]

		const top = await folder(people.external, null)
		const inner = await folder(people.external, top)
		const theirs = await folder(people.member, inner)
		// Said before anybody is asked to type the confirmation.
		expect(await remove(top, 'external', false)).toMatchObject({
			success: false,
			code: 'forbidden'
		})
		// And by the delete itself, whoever calls it.
		await expect(
			app.folders.deleteSceneFolder(top, people.external)
		).rejects.toThrow('Somebody else made a folder in this one')
		expect(await remove(theirs, 'external')).toMatchObject({
			code: 'forbidden'
		})

		await app.db
			.delete(app.schema.sceneFolders)
			.where(eq(app.schema.sceneFolders.id, theirs))
		expect(await remove(top, 'external')).toMatchObject({ success: true })

		// A member deletes their own with everything in it, as before.
		await addTo(privateId, people.member)
		const mine = await folder(people.member, null)
		await folder(people.external, mine)
		expect(await remove(mine, 'member')).toMatchObject({ success: true })
	})
})

describe('work without a place of its own', () => {
	const place = () =>
		app.users.getOrCreateDefaultProject(people.owner, organizationId)

	it('goes to an open project, though a private one comes first', async () => {
		expect((await place())?.id).toBe(openId)
	})

	it('is asked for one when every project is private', async () => {
		await app.db
			.update(app.schema.projects)
			.set({ access: 'private' })
			.where(eq(app.schema.projects.id, openId))
		await app.db
			.update(app.schema.users)
			.set({ defaultOrganizationId: organizationId })
			.where(eq(app.schema.users.id, people.owner))

		expect(await place()).toBeNull()
		await expect(app.saves.resolveSaveAccess({}, people.owner)).rejects.toThrow(
			'Choose a project for this scene.'
		)
		expect(
			await app.db.$count(
				app.schema.projects,
				eq(app.schema.projects.organizationId, organizationId)
			)
		).toBe(2)
	})
})
