/**
 * What the settings page does with an account deletion: it hands over the
 * organizations the person confirmed, removes the sign-in only after the data
 * went, and shows a refusal as one.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
	createAdminClient,
	deleteAccount,
	deleteAccountFiles,
	deleteAuthUser,
	deleteRecreatedProfile,
	planAccountDeletion,
	Refused,
	reportServerError
} = vi.hoisted(() => ({
	createAdminClient: vi.fn(),
	deleteAccount: vi.fn(),
	deleteAccountFiles: vi.fn(),
	deleteAuthUser: vi.fn(),
	deleteRecreatedProfile: vi.fn(),
	planAccountDeletion: vi.fn(),
	Refused: class extends Error {},
	reportServerError: vi.fn()
}))

vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: vi.fn(async () => ({
		user: { id: 'auth-1' },
		userWithDefaults: { user: { id: 'user-1' }, organization: { id: 'own' } }
	}))
}))
vi.mock('../app/lib/domain/user/account-deletion.server', () => ({
	AccountDeletionRefusedError: Refused,
	deleteAccount,
	deleteAccountFiles,
	deleteRecreatedProfile,
	planAccountDeletion
}))
vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../app/lib/observability/report-server-error.server', () => ({
	reportServerError
}))
vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	updateUserProfile: vi.fn()
}))
vi.mock('../app/lib/http/csrf.server', () => ({
	ensureValidCsrfFormData: vi.fn(async () => null)
}))
vi.mock('../app/lib/supabase.server', () => ({
	createSupabaseAdminClient: createAdminClient,
	createSupabaseClient: async () => ({
		client: { auth: { signOut: async () => undefined } }
	})
}))

import { SubscriptionNotCanceledError } from '../app/lib/domain/billing/stripe-subscription-sync.server'
import { OrganizationNotDeletedError } from '../app/lib/domain/organization/end-organization.server'
import { action, loader } from '../app/routes/dashboard-page/settings'

const submitDeletion = () => {
	const body = new FormData()
	body.set('intent', 'delete-account')
	body.set('confirmationText', 'DELETE MY ACCOUNT')
	body.append('endingOrganizationId', 'org-1')
	body.append('endingOrganizationId', 'org-2')
	return action({
		request: new Request('http://localhost/dashboard/settings', {
			method: 'POST',
			body
		})
	} as unknown as Parameters<typeof action>[0])
}

describe('deleting an account from settings', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		createAdminClient.mockReturnValue({
			auth: { admin: { deleteUser: deleteAuthUser } }
		})
		deleteAccount.mockImplementation(async () => ['scenes/a.glb'])
		deleteAuthUser.mockResolvedValue({ error: null })
		deleteRecreatedProfile.mockResolvedValue([])
	})

	it('deletes with the organizations the person confirmed, then the sign-in', async () => {
		const response = await submitDeletion()

		expect((response as Response).headers.get('Location')).toBe(
			'/sign-up?account_deleted=true'
		)
		expect(deleteAccount.mock.calls).toEqual([['user-1', ['org-1', 'org-2']]])
		expect(deleteAuthUser.mock.calls).toEqual([['auth-1']])
		expect(deleteAccountFiles.mock.calls).toEqual([[['scenes/a.glb']]])
		const order = [
			deleteAccount,
			deleteAuthUser,
			deleteRecreatedProfile,
			deleteAccountFiles
		].map((step) => step.mock.invocationCallOrder[0])
		expect(order).toEqual([...order].sort((a, b) => a - b))
	})

	it('removes a profile that another tab created again, with its files', async () => {
		deleteRecreatedProfile.mockResolvedValue(['scenes/b.glb'])

		await submitDeletion()

		expect(deleteRecreatedProfile.mock.calls).toEqual([['user-1']])
		expect(deleteAccountFiles.mock.calls).toEqual([
			[['scenes/a.glb', 'scenes/b.glb']]
		])
	})

	it('answers a refusal with its reason and keeps the sign-in', async () => {
		deleteAccount.mockRejectedValue(new Refused('You are the only owner'))

		expect(await submitDeletion()).toMatchObject({
			data: { error: 'You are the only owner', intent: 'delete-account' },
			init: { status: 409 }
		})
		expect(deleteAuthUser).not.toHaveBeenCalled()
	})

	it('keeps an unexpected failure to itself and reports it', async () => {
		const failure = new Error('Failed query: delete from "users"')
		deleteAccount.mockRejectedValue(failure)

		const answer = await submitDeletion()

		expect(answer).toMatchObject({ init: { status: 500 } })
		expect(JSON.stringify(answer)).not.toContain('Failed query')
		expect(reportServerError).toHaveBeenCalledWith(failure, expect.anything())
		expect(deleteAuthUser).not.toHaveBeenCalled()
	})

	it('says so when Stripe did not confirm', async () => {
		deleteAccount.mockRejectedValue(new SubscriptionNotCanceledError())

		expect(await submitDeletion()).toMatchObject({
			data: { error: expect.stringContaining('nothing was deleted') },
			init: { status: 503 }
		})
		expect(deleteAuthUser).not.toHaveBeenCalled()
	})

	it('says so when the subscription is already canceled', async () => {
		deleteAccount.mockRejectedValue(
			new OrganizationNotDeletedError(new Error('changed'))
		)

		expect(await submitDeletion()).toMatchObject({
			data: { error: expect.stringContaining('was already canceled') },
			init: { status: 503 }
		})
		expect(deleteAuthUser).not.toHaveBeenCalled()
	})

	it('deletes nothing when the sign-in could not be removed anyway', async () => {
		createAdminClient.mockImplementation(() => {
			throw new Error('SUPABASE_SECRET_KEY must be set')
		})

		const answer = await submitDeletion()

		expect(answer).toMatchObject({ init: { status: 500 } })
		expect(JSON.stringify(answer)).not.toContain('SUPABASE')
		expect(deleteAccount).not.toHaveBeenCalled()
		expect(reportServerError).toHaveBeenCalledTimes(1)
	})

	it.each([
		['answers with an error', async () => ({ error: new Error('down') })],
		[
			'throws',
			async () => {
				throw new Error('down')
			}
		]
	])('reports a sign-in that stays when Supabase %s', async (_, answer) => {
		deleteAuthUser.mockImplementation(answer)

		expect(await submitDeletion()).toMatchObject({
			data: { error: expect.stringContaining('could not remove your sign-in') },
			init: { status: 500 }
		})
		expect(reportServerError).toHaveBeenCalledTimes(1)
		expect(deleteAccountFiles).toHaveBeenCalledTimes(1)
		// It still works, so they need the profile to try again.
		expect(deleteRecreatedProfile).not.toHaveBeenCalled()
	})

	it('is done when the sign-in is gone already', async () => {
		deleteAuthUser.mockResolvedValue({ error: { code: 'user_not_found' } })

		expect(await submitDeletion()).toBeInstanceOf(Response)
		expect(reportServerError).not.toHaveBeenCalled()
	})

	it('loads what the deletion would do for the person signed in', async () => {
		const plan = { ends: [], stays: [], needsOwner: [] }
		planAccountDeletion.mockResolvedValue(plan)

		const loaded = await loader({
			request: new Request('http://localhost/dashboard/settings')
		} as unknown as Parameters<typeof loader>[0])

		expect(loaded.accountDeletion).toBe(plan)
		expect(planAccountDeletion).toHaveBeenCalledWith('user-1')
	})
})
