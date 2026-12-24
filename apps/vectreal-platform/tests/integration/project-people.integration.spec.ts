/**
 * Choosing who can open a project, against real tables. Which routes ask for
 * it is `route-access.integration.spec.ts`; the form is
 * `project-people-form.spec.tsx`.
 */
import { randomUUID } from 'node:crypto'

import { and, eq, inArray } from 'drizzle-orm'
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vitest'

const session = vi.hoisted(() => ({ userId: '' }))
vi.mock('../../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedSession: async () => ({ user: { id: session.userId } })
}))

const PEOPLE = [
	'owner',
	'admin',
	'creator',
	'member',
	'external',
	'stranger'
] as const
type Person = (typeof PEOPLE)[number]

async function load() {
	return {
		schema: await import('../../app/db/schema'),
		db: (await import('../../app/db/client')).getDbClient(),
		...(await import('../../app/lib/domain/project/project-people.server')),
		projects:
			await import('../../app/lib/domain/project/project-repository.server'),
		...(await import('../../app/lib/domain/organization/end-organization.server')),
		list: await import('../../app/routes/dashboard-page/projects/projects')
	}
}

let app: Awaited<ReturnType<typeof load>>
const people = Object.fromEntries(
	PEOPLE.map((name) => [name, randomUUID()])
) as Record<Person, string>
let organizationId: string
let projectId: string

const sharing = (on: boolean) =>
	vi.stubEnv('PROJECT_SHARING_ENABLED', on ? 'true' : 'false')

const change = (
	as: Person,
	{
		access,
		add = [],
		remove = [],
		...invitations
	}: {
		access?: 'organization' | 'private'
		add?: Person[]
		remove?: Person[]
		invite?: string[]
		withdraw?: string[]
	}
) =>
	app.changeProjectPeople(projectId, people[as], {
		access,
		add: add.map((name) => people[name]),
		remove: remove.map((name) => people[name]),
		...invitations
	})

const opens = async (name: Person) =>
	(await app.projects.getProject(projectId, people[name])) !== null

const whoOpens = async () => {
	const open: Person[] = []
	for (const name of PEOPLE) if (await opens(name)) open.push(name)
	return open
}

const project = async () => {
	const [row] = await app.db
		.select()
		.from(app.schema.projects)
		.where(eq(app.schema.projects.id, projectId))
	return row
}

beforeAll(async () => {
	app = await load()
	await app.db.insert(app.schema.users).values(
		PEOPLE.map((name) => ({
			id: people[name],
			name,
			email: `${name}-${people[name]}@people.test`
		}))
	)
}, 60_000)

beforeEach(async () => {
	sharing(true)
	const { db, schema } = app
	await db
		.delete(schema.organizations)
		.where(inArray(schema.organizations.ownerId, Object.values(people)))
	organizationId = randomUUID()
	projectId = randomUUID()
	await db
		.insert(schema.organizations)
		.values({ id: organizationId, name: 'Studio', ownerId: people.owner })
	await db
		.insert(schema.orgSubscriptions)
		.values({ organizationId, plan: 'business', billingState: 'active' })
	const roles = {
		owner: 'owner',
		admin: 'admin',
		creator: 'member',
		member: 'member',
		external: 'external'
	} as const
	await db.insert(schema.organizationMemberships).values(
		Object.entries(roles).map(([name, role]) => ({
			organizationId,
			userId: people[name as Person],
			role
		}))
	)
	await db.insert(schema.projects).values({
		id: projectId,
		organizationId,
		name: 'Chairs',
		createdBy: people.creator
	})
})

afterEach(() => vi.unstubAllEnvs())

afterAll(async () => {
	const { db, schema } = app
	await db
		.delete(schema.organizations)
		.where(inArray(schema.organizations.ownerId, Object.values(people)))
	await db
		.delete(schema.users)
		.where(inArray(schema.users.id, Object.values(people)))
})

describe('making a project private', () => {
	it.each(['owner', 'admin', 'creator'] as const)(
		'by the %s keeps them and its creator, and nobody else',
		async (as) => {
			expect(await whoOpens()).toEqual(['owner', 'admin', 'creator', 'member'])
			await change(as, { access: 'private' })
			expect(await whoOpens()).toEqual(['owner', 'admin', 'creator'])
		}
	)

	it('puts whoever does it on the list, for the day they run nothing', async () => {
		await change('admin', { access: 'private' })
		await app.db
			.update(app.schema.organizationMemberships)
			.set({ role: 'member' })
			.where(eq(app.schema.organizationMemberships.userId, people.admin))
		expect(await opens('admin')).toBe(true)
	})

	it('can leave its creator out, whose right then ends for good', async () => {
		await change('owner', { access: 'private', remove: ['creator'] })
		expect(await opens('creator')).toBe(false)

		await change('owner', { access: 'organization' })
		expect(await opens('creator')).toBe(true)
		await expect(change('creator', { access: 'private' })).rejects.toThrow(
			'Your role is member.'
		)
	})

	it.each([
		['admin', true],
		['external', false],
		[null, false]
	] as const)(
		'lists a creator whose role is now %s: %s',
		async (role, listed) => {
			const { organizationMemberships, projectMembers } = app.schema
			const theirs = eq(organizationMemberships.userId, people.creator)
			if (role) {
				await app.db.update(organizationMemberships).set({ role }).where(theirs)
			} else await app.db.delete(organizationMemberships).where(theirs)

			await change('owner', { access: 'private' })
			expect((await project()).access).toBe('private')
			expect(
				await app.db.$count(
					projectMembers,
					eq(projectMembers.userId, people.creator)
				)
			).toBe(listed ? 1 : 0)
		}
	)

	it('is refused to a member who did not create it, and to an external person', async () => {
		await expect(change('member', { access: 'private' })).rejects.toThrow(
			'Your role is member.'
		)
		await change('admin', { add: ['external'] })
		await expect(change('external', { access: 'private' })).rejects.toThrow(
			'Your role is external.'
		)
		await expect(change('stranger', { access: 'private' })).rejects.toThrow(
			'Project not found or access denied'
		)
		expect((await project()).access).toBe('organization')
	})
})

describe('adding and taking off', () => {
	it('opens and closes the project on the next request', async () => {
		await change('creator', { access: 'private', add: ['member'] })
		expect(await opens('member')).toBe(true)
		// Again, as a second tab would.
		await change('creator', { add: ['member'] })
		await change('creator', { remove: ['member'] })
		expect(await opens('member')).toBe(false)
	})

	it('lets only owners and admins add external people', async () => {
		await expect(change('creator', { add: ['external'] })).rejects.toThrow(
			'Your role is member.'
		)
		expect(await opens('external')).toBe(false)
		await change('admin', { add: ['external'] })
		expect(await opens('external')).toBe(true)
		// Taking somebody off is the creator's too, whoever added them.
		await change('creator', { remove: ['external'] })
		expect(await opens('external')).toBe(false)
	})

	it('adds nobody from outside, and nothing with them', async () => {
		await expect(
			change('owner', { access: 'private', add: ['member', 'stranger'] })
		).rejects.toThrow('no longer in the organization')
		expect((await project()).access).toBe('organization')
		expect(await opens('member')).toBe(true)
		await change('owner', { access: 'private' })
		expect(await opens('member')).toBe(false)
	})

	it('does not let a member take themselves off', async () => {
		await expect(change('creator', { remove: ['creator'] })).rejects.toThrow(
			'You cannot take yourself off'
		)
	})

	it('waits for a removal under way, and then changes nothing', async () => {
		let removed!: () => void
		const removal = app.db.transaction(async (tx) => {
			await app.lockOrganizations(tx, [organizationId])
			await tx
				.delete(app.schema.organizationMemberships)
				.where(
					and(
						eq(
							app.schema.organizationMemberships.organizationId,
							organizationId
						),
						eq(app.schema.organizationMemberships.userId, people.admin)
					)
				)
			await new Promise<void>((resolve) => (removed = resolve))
		})
		await vi.waitFor(() => expect(removed).toBeTypeOf('function'))
		const late = expect(change('admin', { add: ['external'] })).rejects.toThrow(
			'Project not found or access denied'
		)
		await new Promise((resolve) => setTimeout(resolve, 200))
		removed()
		await Promise.all([removal, late])
		expect(await opens('external')).toBe(false)
	})
})

describe('while sharing is switched off', () => {
	it('nothing is made private and nobody is added', async () => {
		sharing(false)
		const refused: Parameters<typeof change>[1][] = [
			{ access: 'private' },
			{ add: ['member'] },
			{ add: ['external'] }
		]
		for (const wanted of refused) {
			await expect(change('owner', wanted)).rejects.toThrow(
				'This is not available yet.'
			)
		}
		await expect(
			app.projects.createProject(
				organizationId,
				'Secret',
				people.member,
				undefined,
				'private'
			)
		).rejects.toThrow('This is not available yet.')
		expect(
			await app.db.$count(
				app.schema.projects,
				eq(app.schema.projects.organizationId, organizationId)
			)
		).toBe(1)
	})

	it('taking access away and opening a project again still work', async () => {
		await change('owner', { access: 'private', add: ['member', 'external'] })
		sharing(false)
		await change('owner', { remove: ['external'] })
		expect(await opens('external')).toBe(false)
		// A page that still says private changes nothing by it.
		await change('owner', { access: 'private', remove: ['member'] })
		expect(await opens('member')).toBe(false)
		await change('creator', { access: 'organization' })
		expect(await opens('member')).toBe(true)
	})

	it('members left on the list of an open project do not bring the page back', async () => {
		await change('owner', { access: 'private', add: ['member'] })
		await change('owner', { access: 'organization' })
		sharing(false)
		expect(
			await app.offersProjectPeople(await project(), { role: 'owner' })
		).toBe(false)
		const [row] = await app.projects.getUserProjects(people.owner)
		expect(row.hasExternalPeople).toBe(false)
	})

	it.each([
		['open, with nobody on it', {}, false],
		['open, with an external person', { add: ['external'] }, true],
		['private', { access: 'private' }, true]
	] as const)(
		'the page is offered for a project that is %s: %s',
		async (_, first, offered) => {
			await change('owner', {
				...first,
				add: 'add' in first ? [...first.add] : []
			})
			const [row] = await app.projects.getUserProjects(people.owner)
			const offers = async (role: 'owner' | 'member') =>
				app.offersProjectPeople(await project(), { role })
			expect([await offers('owner'), await offers('member')]).toEqual([
				true,
				false
			])
			sharing(false)
			expect(await offers('owner')).toBe(offered)
			expect(row.hasExternalPeople).toBe('add' in first)
		}
	)
})

it('the list of projects offers the page to those who may use it', async () => {
	await change('owner', { add: ['external'] })
	const offered = async (as: Person) => {
		session.userId = people[as]
		const { data } = (await app.list.loader({
			request: new Request('https://vectreal.com/dashboard/projects')
		} as never)) as unknown as {
			data: { projects: Array<{ canChoosePeople: boolean }> }
		}
		return data.projects.map(({ canChoosePeople }) => canChoosePeople)
	}
	expect(await offered('admin')).toEqual([true])
	expect(await offered('creator')).toEqual([true])
	expect(await offered('member')).toEqual([false])
	expect(await offered('external')).toEqual([false])
})

it('an invitation keeps the page, with sharing off, for who may withdraw it', async () => {
	await change('owner', { invite: ['nina@people.test'] })
	sharing(false)
	const offered = async (as: Person) => {
		session.userId = people[as]
		const { data } = (await app.list.loader({
			request: new Request('https://vectreal.com/dashboard/projects')
		} as never)) as unknown as {
			data: { projects: Array<{ canChoosePeople: boolean }> }
		}
		return data.projects[0].canChoosePeople
	}
	const offers = async (role: 'owner' | 'member', isResourceOwner: boolean) =>
		app.offersProjectPeople(await project(), { role, isResourceOwner })
	expect([await offered('admin'), await offers('owner', false)]).toEqual([
		true,
		true
	])
	// Nor does it tell the member who made the project of any invitation.
	expect([await offered('creator'), await offers('member', true)]).toEqual([
		false,
		false
	])
	const [row] = await app.projects.getUserProjects(people.creator)
	expect(row.hasExternalPeople).toBe(false)
	const seen = async (as: Person) =>
		(await app.getProjectPeople(projectId, people[as]))?.invitations
	expect(await seen('creator')).toEqual([])
	const [{ id }] = (await seen('owner')) ?? []

	await change('owner', { withdraw: [id] })
	expect(await offered('admin')).toBe(false)
})

describe('a private project from the start', () => {
	it('is open to its creator, owners and admins', async () => {
		const { id } = await app.projects.createProject(
			organizationId,
			'Drafts',
			people.member,
			undefined,
			'private'
		)
		projectId = id
		expect(await whoOpens()).toEqual(['owner', 'admin', 'member'])
	})
})

describe('what the page is sent', () => {
	const names = async (as: Person) => {
		const found = await app.getProjectPeople(projectId, people[as])
		return (
			found && {
				alwaysOpen: found.alwaysOpen.map(({ name }) => name),
				people: found.people.map(({ name }) => name)
			}
		)
	}

	it('names external people to owners and admins, and to others once they are on it', async () => {
		const alwaysOpen = ['owner', 'admin']
		expect(await names('owner')).toEqual({
			alwaysOpen,
			people: ['creator', 'member', 'external']
		})
		expect(await names('creator')).toEqual({
			alwaysOpen,
			people: ['creator', 'member']
		})
		await change('owner', { add: ['external'] })
		expect((await names('creator'))?.people).toContain('external')
		expect(await names('stranger')).toBeNull()
		await expect(names('member')).rejects.toThrow('Your role is member.')
	})
})
