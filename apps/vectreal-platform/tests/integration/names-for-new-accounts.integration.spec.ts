/**
 * What a new account's organization and first project are called, from signing
 * up through onboarding, against real tables. A name somebody typed stays.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { OnboardingAnswers } from '../../app/lib/domain/user/user-repository.server'
import type { User } from '@supabase/supabase-js'

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type UserRepository =
	typeof import('../../app/lib/domain/user/user-repository.server')

describe('names for new accounts', () => {
	let schema: Schema
	let db: Db
	let users: UserRepository
	const ids: string[] = []

	async function signUp(name?: string) {
		const id = randomUUID()
		ids.push(id)
		const { organization, project } = await users.initializeUserDefaults({
			id,
			email: `lena.hoff-${id}@names.test`,
			user_metadata: name ? { name } : {}
		} as unknown as User)
		return { id, organizationId: organization.id, projectId: project?.id ?? '' }
	}

	const onboard = (
		id: string,
		answers: Partial<OnboardingAnswers> = {},
		options?: Parameters<UserRepository['saveOnboarding']>[2]
	) =>
		users.saveOnboarding(
			id,
			{
				name: null,
				role: null,
				useCase: null,
				companyName: null,
				referralSource: null,
				...answers
			},
			options
		)

	async function namesOf(account: Awaited<ReturnType<typeof signUp>>) {
		const [organization] = await db
			.select()
			.from(schema.organizations)
			.where(eq(schema.organizations.id, account.organizationId))
		const [project] = await db
			.select()
			.from(schema.projects)
			.where(eq(schema.projects.id, account.projectId))
		return [organization.name, project.name]
	}

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		users = await import('../../app/lib/domain/user/user-repository.server')
	})

	afterAll(async () => {
		if (!db) return
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.ownerId, ids))
		await db.delete(schema.users).where(inArray(schema.users.id, ids))
	})

	it('uses the name given at signup', async () => {
		const account = await signUp('Lena Hoff')
		expect(await namesOf(account)).toEqual([
			"Lena's organization",
			"Lena's project"
		])
		expect(await users.getPersonalName(account.id)).toBe('Lena Hoff')
	})

	it('waits for onboarding without one, and never uses the address', async () => {
		const account = await signUp()
		expect(await namesOf(account)).toEqual(['My Organization', 'My Project'])
		expect(await users.getPersonalName(account.id)).toBeNull()

		await onboard(account.id, { name: 'Lena Hoff' })

		expect(await namesOf(account)).toEqual([
			"Lena's organization",
			"Lena's project"
		])
		expect(await users.getPersonalName(account.id)).toBe('Lena Hoff')
	})

	it('keeps the general names when the question is skipped', async () => {
		const account = await signUp()
		await onboard(account.id)
		expect(await namesOf(account)).toEqual(['My Organization', 'My Project'])
		expect(await users.getPersonalName(account.id)).toBeNull()
	})

	it('does not take an address typed as a name', async () => {
		const account = await signUp()
		await onboard(account.id, { name: 'lena@nordform.example' })
		const [stored] = await db
			.select()
			.from(schema.users)
			.where(eq(schema.users.id, account.id))
		expect(stored.name).toBe(stored.email)
		expect(await namesOf(account)).toEqual(['My Organization', 'My Project'])
	})

	it('calls the organization by the company, and the project by the person', async () => {
		const account = await signUp('Lena Hoff')
		await onboard(account.id, { companyName: 'Nordform' })
		expect(await namesOf(account)).toEqual(['Nordform', "Lena's project"])
	})

	it('makes no second Nordform of the company that invited somebody', async () => {
		const account = await signUp()
		await onboard(
			account.id,
			{ name: 'Mika Berg', companyName: 'Nordform' },
			{ isInvited: true }
		)
		expect(await namesOf(account)).toEqual([
			"Mika's organization",
			"Mika's project"
		])
		const [stored] = await db
			.select()
			.from(schema.users)
			.where(eq(schema.users.id, account.id))
		expect(stored.companyName).toBe('Nordform')
	})

	it('leaves typed names alone, also when onboarding runs again', async () => {
		const account = await signUp('Lena Hoff')
		await db
			.update(schema.projects)
			.set({ name: 'Chairs' })
			.where(eq(schema.projects.id, account.projectId))
		await onboard(account.id, { companyName: 'Nordform' })
		await onboard(account.id, { name: 'Lea', companyName: 'Other' })
		expect(await namesOf(account)).toEqual(['Nordform', 'Chairs'])
		expect(await users.getPersonalName(account.id)).toBe('Lena Hoff')
	})

	it('still knows the general names after a name was set in the settings', async () => {
		const account = await signUp()
		await users.updateUserProfile(account.id, { name: 'Lena Hoff' })
		await onboard(account.id, { companyName: 'Nordform' })
		expect(await namesOf(account)).toEqual(['Nordform', "Lena's project"])
	})

	it('finds the first project beside later ones', async () => {
		const account = await signUp()
		await db.insert(schema.projects).values(
			['Chairs', 'Lamps', 'Tables'].map((name) => ({
				name,
				organizationId: account.organizationId
			}))
		)
		await onboard(account.id, { name: 'Lena' })
		expect((await namesOf(account))[1]).toBe("Lena's project")
	})

	it('touches no organization the person only works in', async () => {
		const host = await signUp()
		const guest = await signUp()
		await db.insert(schema.organizationMemberships).values({
			userId: guest.id,
			organizationId: host.organizationId,
			role: 'member'
		})
		await onboard(guest.id, { name: 'Kim', companyName: 'Studio' })
		expect(await namesOf(host)).toEqual(['My Organization', 'My Project'])
		expect(await namesOf(guest)).toEqual(['Studio', "Kim's project"])
	})
})
