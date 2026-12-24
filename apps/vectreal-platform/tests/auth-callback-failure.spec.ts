/** Where the OAuth callback sends a person, also when their profile fails. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EmailConflictError } from '../app/lib/domain/user/email-conflict'
import { loader } from '../app/routes/api/auth/callback'

const { initializeUserDefaults, reportServerError, signOut } = vi.hoisted(
	() => ({
		initializeUserDefaults: vi.fn(),
		reportServerError: vi.fn(),
		signOut: vi.fn()
	})
)

vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	initializeUserDefaults
}))
vi.mock('../app/lib/domain/analytics/server-events.server', () => ({
	captureServerEvent: vi.fn()
}))
vi.mock('../app/lib/observability/report-server-error.server', () => ({
	reportServerError
}))
vi.mock('../app/lib/supabase.server', () => ({
	createSupabaseClient: async () => ({
		client: {
			auth: {
				exchangeCodeForSession: async () => ({ error: null }),
				getUser: async () => ({ data: { user: { id: 'user-1' } } }),
				signOut
			}
		}
	})
}))

const visit = async (query = '') => {
	const response = await loader({
		request: new Request(
			`https://vectreal.com/api/auth/callback?code=abc${query}`
		),
		context: {}
	} as unknown as Parameters<typeof loader>[0])
	const { pathname, searchParams } = new URL(
		response.headers.get('Location') ?? '',
		'https://vectreal.com'
	)
	return {
		pathname,
		error: searchParams.get('error'),
		next: searchParams.get('next')
	}
}

beforeEach(() => {
	vi.clearAllMocks()
})

describe('the OAuth callback', () => {
	it.each([
		['email_conflict', new EmailConflictError('user-1', 'user-2')],
		['user_init_failed', new Error('connection lost')]
	])('answers %s, reports it and ends the session', async (code, failure) => {
		initializeUserDefaults.mockRejectedValue(failure)

		expect(await visit()).toMatchObject({
			pathname: '/sign-in',
			error: code
		})
		expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
		expect(reportServerError).toHaveBeenCalledWith(failure, expect.anything())
	})

	it('brings an invited person back to their invitation', async () => {
		const query = '&next=%2Finvite%2Fabc'

		initializeUserDefaults.mockResolvedValue({ isNewUser: true })
		expect(await visit(query)).toMatchObject({
			pathname: '/onboarding',
			next: '/invite/abc'
		})

		initializeUserDefaults.mockResolvedValue({ isNewUser: false })
		expect(await visit(query)).toMatchObject({ pathname: '/invite/abc' })
	})
})
