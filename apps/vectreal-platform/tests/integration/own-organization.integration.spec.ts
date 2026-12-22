/**
 * Which organization is a person's own, against real tables. It is a stored
 * reference, honored only while the person is an owner there. The name plays
 * no part in it.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { and, eq, inArray } from 'drizzle-orm'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import type { User } from '@supabase/supabase-js'

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type UserRepository =
	typeof import('../../app/lib/domain/user/user-repository.server')
type Role = 'owner' | 'admin' | 'member'

describe("a person's own organization", () => {
	let schema: Schema
	let db: Db
	let userRepository: UserRepository

	const userIds: string[] = []

	const signIn = (id: string) =>
		userRepository.initializeUserDefaults({
			id,
			email: `${id}@own-org.test`,
			user_metadata: {}
		} as unknown as User)

	const addPerson = async () => {
		const id = randomUUID()
		userIds.push(id)
		await db
			.insert(schema.users)
			.values({ id, email: `${id}@own-org.test`, name: 'Person' })
		return id
	}

	const addOrganization = async (
		createdBy: string,
		members: Record<string, Role>,
		createdAt = new Date()
	) => {
		const [organization] = await db
			.insert(schema.organizations)
			.values({ name: 'Studio', ownerId: createdBy, createdAt })
			.returning()
		await db.insert(schema.organizationMemberships).values(
			Object.entries(members).map(([userId, role]) => ({
				userId,
				role,
				organizationId: organization.id
			}))
		)
		return organization.id
	}

	const membershipOf = (userId: string, organizationId: string) =>
		and(
			eq(schema.organizationMemberships.userId, userId),
			eq(schema.organizationMemberships.organizationId, organizationId)
		)

	const ownedBy = (userId: string) =>
		db
			.select({ id: schema.organizationMemberships.organizationId })
			.from(schema.organizationMemberships)
			.where(
				and(
					eq(schema.organizationMemberships.userId, userId),
					eq(schema.organizationMemberships.role, 'owner')
				)
			)

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		userRepository =
			await import('../../app/lib/domain/user/user-repository.server')
	})

	afterEach(async () => {
		// Organizations the people created go with them.
		await db
			.delete(schema.organizationMemberships)
			.where(inArray(schema.organizationMemberships.userId, userIds))
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.ownerId, userIds))
		await db.delete(schema.users).where(inArray(schema.users.id, userIds))
		userIds.length = 0
	})

	it('stays the same organization after a rename', async () => {
		const id = randomUUID()
		userIds.push(id)
		const first = await signIn(id)
		await db
			.update(schema.organizations)
			.set({ name: 'Lamps & Co' })
			.where(eq(schema.organizations.id, first.organization.id))

		const next = await signIn(id)

		expect(next.organization).toMatchObject({
			id: first.organization.id,
			name: 'Lamps & Co'
		})
		expect((await userRepository.getOrCreateDefaultOrganization(id)).id).toBe(
			first.organization.id
		)
		expect(await userRepository.findDefaultOrganizationId(id)).toBe(
			first.organization.id
		)
		expect(await ownedBy(id)).toHaveLength(1)
	})

	it('is the one the person created, before an older one they co-own', async () => {
		const [person, colleague] = [await addPerson(), await addPerson()]
		await addOrganization(
			colleague,
			{ [colleague]: 'owner', [person]: 'owner' },
			new Date('2024-01-01')
		)
		const later = await addOrganization(
			person,
			{ [person]: 'owner' },
			new Date('2026-02-01')
		)
		const created = await addOrganization(
			person,
			{ [person]: 'owner' },
			new Date('2026-01-01')
		)

		expect(await userRepository.findDefaultOrganizationId(person)).toBe(created)
		expect((await signIn(person)).organization.id).toBe(created)
		expect(created).not.toBe(later)
	})

	it('is stored once chosen, whatever the person comes to own later', async () => {
		const [person, colleague] = [await addPerson(), await addPerson()]
		const coOwned = await addOrganization(colleague, {
			[colleague]: 'owner',
			[person]: 'owner'
		})
		expect((await signIn(person)).organization.id).toBe(coOwned)

		await addOrganization(person, { [person]: 'owner' }, new Date('2020-01-01'))

		expect((await signIn(person)).organization.id).toBe(coOwned)
		expect(await userRepository.findDefaultOrganizationId(person)).toBe(coOwned)
	})

	it('is chosen again once the person is no longer an owner there', async () => {
		const [person, colleague] = [await addPerson(), await addPerson()]
		const first = await addOrganization(
			person,
			{ [person]: 'owner', [colleague]: 'owner' },
			new Date('2025-01-01')
		)
		const second = await addOrganization(
			colleague,
			{ [colleague]: 'owner', [person]: 'owner' },
			new Date('2025-06-01')
		)
		expect((await signIn(person)).organization.id).toBe(first)

		await db
			.update(schema.organizationMemberships)
			.set({ role: 'member' })
			.where(membershipOf(person, first))
		expect(await userRepository.findDefaultOrganizationId(person)).toBe(second)
		expect((await signIn(person)).organization.id).toBe(second)

		await db
			.delete(schema.organizationMemberships)
			.where(membershipOf(person, second))
		expect(await userRepository.findDefaultOrganizationId(person)).toBeNull()

		const fresh = (await signIn(person)).organization.id
		expect([first, second]).not.toContain(fresh)
		expect(await ownedBy(person)).toEqual([{ id: fresh }])
	})

	it('does not go with the account when somebody else created it', async () => {
		const [person, colleague] = [await addPerson(), await addPerson()]
		const coOwned = await addOrganization(colleague, {
			[colleague]: 'owner',
			[person]: 'owner'
		})
		expect((await signIn(person)).organization.id).toBe(coOwned)
		expect(
			await userRepository.findOrganizationIdsDeletedWithUser(person)
		).toEqual([])
		const created = await addOrganization(person, { [person]: 'owner' })
		expect(
			await userRepository.findOrganizationIdsDeletedWithUser(person)
		).toEqual([created])

		await userRepository.deleteUserAndRelatedData(person)

		const left = await db
			.select({ id: schema.organizations.id })
			.from(schema.organizations)
			.where(inArray(schema.organizations.id, [coOwned, created]))
		expect(left).toEqual([{ id: coOwned }])
	})

	it('is replaced after the organization is deleted', async () => {
		const id = randomUUID()
		userIds.push(id)
		const first = await signIn(id)
		await db
			.delete(schema.organizations)
			.where(eq(schema.organizations.id, first.organization.id))

		const next = await signIn(id)

		expect(next.organization.id).not.toBe(first.organization.id)
		expect(await ownedBy(id)).toEqual([{ id: next.organization.id }])
	})

	it('is created once when first requests arrive together', async () => {
		const signingUp = randomUUID()
		userIds.push(signingUp)
		const withoutOne = await addPerson()

		const signedIn = await Promise.all(
			Array.from({ length: 4 }, () => signIn(signingUp))
		)
		const asked = await Promise.all(
			Array.from({ length: 4 }, () =>
				userRepository.getOrCreateDefaultOrganization(withoutOne)
			)
		)

		expect(new Set(signedIn.map((it) => it.organization.id)).size).toBe(1)
		expect(await ownedBy(signingUp)).toHaveLength(1)
		expect(new Set(asked.map((it) => it.id)).size).toBe(1)
		expect(await ownedBy(withoutOne)).toHaveLength(1)
	})

	it('keeps answering with the same project when there are several', async () => {
		const id = randomUUID()
		userIds.push(id)
		const { organization } = await signIn(id)
		await db
			.insert(schema.projects)
			.values({ organizationId: organization.id, name: 'Second' })
		const answered = (await signIn(id)).project
		if (!answered) throw new Error('A new person gets a project')

		// Rewrites the row, which moves it behind the other in an unordered read.
		await db
			.update(schema.projects)
			.set({ name: 'Renamed' })
			.where(eq(schema.projects.id, answered.id))

		expect((await signIn(id)).project?.id).toBe(answered.id)
		expect((await userRepository.getOrCreateDefaultProject(id)).id).toBe(
			answered.id
		)
	})
})
