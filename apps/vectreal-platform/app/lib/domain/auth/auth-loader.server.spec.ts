import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EmailConflictError } from '../user/email-conflict'
import { loadAuthenticatedUser, setUpUser } from './auth-loader.server'

import type { User } from '@supabase/supabase-js'

const { getAuthUser, initializeUserDefaults, reportServerError, signOut } =
	vi.hoisted(() => ({
		getAuthUser: vi.fn(),
		initializeUserDefaults: vi.fn(),
		reportServerError: vi.fn(),
		signOut: vi.fn()
	}))

vi.mock('../../http/auth.server', () => ({ getAuthUser }))
vi.mock('../user/user-repository.server', () => ({ initializeUserDefaults }))
vi.mock('../../observability/report-server-error.server', () => ({
	reportServerError
}))
vi.mock('../../supabase.server', () => ({
	createSupabaseClient: async () => ({ client: { auth: { signOut } } })
}))

const request = new Request('https://vectreal.com/dashboard')

beforeEach(() => {
	getAuthUser.mockReset().mockResolvedValue({ user: { id: 'user-1' } })
	initializeUserDefaults.mockReset()
	reportServerError.mockReset()
	signOut.mockReset()
})

describe('loadAuthenticatedUser', () => {
	it('reports a failed initialization and answers 500 without its text', async () => {
		const failure = new Error('duplicate key value violates "users_pkey"')
		initializeUserDefaults.mockRejectedValue(failure)

		const thrown = await loadAuthenticatedUser(request).then(
			() => null,
			(error: unknown) => error
		)

		expect(thrown).toBeInstanceOf(Response)
		const response = thrown as Response
		expect(response.status).toBe(500)
		// Every dashboard boundary shows a string body as its description.
		expect(await response.text()).toBe('')
		expect(reportServerError).toHaveBeenCalledWith(failure, { request })
	})

	it('ends the session and explains when the email is on another profile', async () => {
		const conflict = new EmailConflictError('user-1', 'user-2')
		initializeUserDefaults.mockRejectedValue(conflict)

		const thrown = await loadAuthenticatedUser(request).then(
			() => null,
			(error: unknown) => error
		)

		const response = thrown as Response
		expect(response.status).toBe(302)
		expect(response.headers.get('Location')).toBe(
			'/sign-in?error=email_conflict'
		)
		expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
		expect(reportServerError).toHaveBeenCalledWith(conflict, { request })
	})

	it('sets up a loaded user without asking for the session again', async () => {
		initializeUserDefaults.mockRejectedValue(
			new EmailConflictError('user-1', 'user-2')
		)

		const thrown = await setUpUser(request, { id: 'user-1' } as User).then(
			() => null,
			(error: unknown) => error
		)

		expect((thrown as Response).headers.get('Location')).toBe(
			'/sign-in?error=email_conflict'
		)
		expect(getAuthUser).not.toHaveBeenCalled()
	})
})
