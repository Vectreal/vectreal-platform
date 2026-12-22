/**
 * Which profile a sign-in gets, against real tables: the one with its id, and
 * no other. The profile's email is a copy that follows the sign-in's.
 *
 * Opt-in:
 *   pnpm nx run vectreal-platform:supabase-start
 *   pnpm nx run vectreal-platform:test-integration
 */

import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { User } from '@supabase/supabase-js'

const { reportServerError } = vi.hoisted(() => ({ reportServerError: vi.fn() }))
vi.mock('../../app/lib/observability/report-server-error.server', () => ({
	reportServerError
}))

type Schema = typeof import('../../app/db/schema')
type Db = ReturnType<typeof import('../../app/db/client').getDbClient>
type UserRepository =
	typeof import('../../app/lib/domain/user/user-repository.server')

describe('the profile of a sign-in', () => {
	let schema: Schema
	let db: Db
	let userRepository: UserRepository

	const userIds: string[] = []

	const newId = () => {
		const id = randomUUID()
		userIds.push(id)
		return id
	}
	const newEmail = () => `${randomUUID()}@matched-by-id.test`

	const signIn = (id: string, email: string | undefined) =>
		userRepository.initializeUserDefaults({
			id,
			email,
			user_metadata: {}
		} as unknown as User)

	const profileOf = (id: string) =>
		db
			.select()
			.from(schema.users)
			.where(eq(schema.users.id, id))
			.then((rows) => rows[0])

	beforeAll(async () => {
		schema = await import('../../app/db/schema')
		db = (await import('../../app/db/client')).getDbClient()
		userRepository =
			await import('../../app/lib/domain/user/user-repository.server')
	})

	afterEach(async () => {
		reportServerError.mockReset()
		const ids = userIds.splice(0)
		await db
			.delete(schema.organizations)
			.where(inArray(schema.organizations.ownerId, ids))
		await db.delete(schema.users).where(inArray(schema.users.id, ids))
	})

	it('is not one that only shares the email', async () => {
		const [holder, other] = [newId(), newId()]
		const email = newEmail()
		await signIn(holder, email)

		const failure = await signIn(other, email.toUpperCase()).then(
			() => null,
			(error: unknown) => error
		)

		expect(failure).toMatchObject({ name: 'EmailConflictError' })
		const { message } = failure as Error
		expect(message).toContain(other)
		expect(message).toContain(holder)
		expect(message).not.toContain('@')
		expect(await profileOf(other)).toBeUndefined()
	})

	it('takes over an email that changed', async () => {
		const id = newId()
		const [before, after] = [newEmail(), newEmail()]
		await signIn(id, before)

		const { user, isNewUser } = await signIn(id, ` ${after.toUpperCase()} `)

		expect(isNewUser).toBe(false)
		expect(user.email).toBe(after)
		expect((await profileOf(id)).email).toBe(after)
	})

	it('takes it over once when two requests see the change together', async () => {
		const id = newId()
		const after = newEmail()
		await signIn(id, newEmail())

		const results = await Promise.all(
			Array.from({ length: 6 }, () => signIn(id, after))
		)

		expect(results.map(({ user }) => user.email)).toEqual(
			Array.from({ length: 6 }, () => after)
		)
		expect(reportServerError).not.toHaveBeenCalled()
	})

	it('frees the old email for the next person', async () => {
		const [first, second] = [newId(), newId()]
		const email = newEmail()
		await signIn(first, email)
		await signIn(first, newEmail())

		const { user } = await signIn(second, email)

		expect(user.id).toBe(second)
	})

	it('keeps its own profile, and reports, when the new email is taken', async () => {
		const [holder, changed] = [newId(), newId()]
		const [taken, own] = [newEmail(), newEmail()]
		await signIn(holder, taken)
		await signIn(changed, own)

		const { user, organization } = await signIn(changed, taken)

		expect(user.id).toBe(changed)
		expect((await profileOf(changed)).email).toBe(own)
		expect((await profileOf(holder)).email).toBe(taken)
		// The rest of the setup still ran after the refused update.
		expect(organization.ownerId).toBe(changed)
		expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ name: 'EmailConflictError' })
		)
	})

	it('keeps its email when the sign-in carries none', async () => {
		const id = newId()
		const email = newEmail()
		await signIn(id, email)

		const { user } = await signIn(id, undefined)

		expect(user.email).toBe(email)
	})
})
