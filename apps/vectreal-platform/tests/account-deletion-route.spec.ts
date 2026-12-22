/**
 * What deleting an account cancels in Stripe: the subscriptions of the
 * organizations that go with it, and no other.
 */

import { describe, expect, it, vi } from 'vitest'

const { cancelSubscriptions, deleteUser } = vi.hoisted(() => ({
	cancelSubscriptions: vi.fn(async () => undefined),
	deleteUser: vi.fn(async () => undefined)
}))

vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: vi.fn(async () => ({
		user: { id: 'user-1' },
		userWithDefaults: {
			user: { id: 'user-1' },
			organization: { id: 'co-owned' }
		}
	}))
}))
vi.mock('../app/lib/domain/billing/stripe-subscription-sync.server', () => ({
	cancelStripeSubscriptionsForOrganization: cancelSubscriptions
}))
vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	deleteUserAndRelatedData: deleteUser,
	findOrganizationIdsDeletedWithUser: vi.fn(async () => ['own-1', 'own-2']),
	updateUserProfile: vi.fn()
}))
vi.mock('../app/lib/http/csrf.server', () => ({
	ensureValidCsrfFormData: vi.fn(async () => null)
}))
vi.mock('../app/lib/supabase.server', () => ({
	createSupabaseAdminClient: () => ({
		auth: { admin: { deleteUser: async () => ({ error: null }) } }
	}),
	createSupabaseClient: async () => ({
		client: { auth: { signOut: async () => undefined } }
	})
}))

import { action } from '../app/routes/dashboard-page/settings'

describe('deleting an account', () => {
	it('cancels every organization that goes, before the rows do', async () => {
		const body = new FormData()
		body.set('intent', 'delete-account')
		body.set('confirmationText', 'DELETE MY ACCOUNT')

		const response = await action({
			request: new Request('http://localhost/dashboard/settings', {
				method: 'POST',
				body
			})
		} as unknown as Parameters<typeof action>[0])

		expect((response as Response).headers.get('Location')).toBe(
			'/sign-up?account_deleted=true'
		)
		expect(cancelSubscriptions.mock.calls).toEqual([['own-1'], ['own-2']])
		expect(cancelSubscriptions.mock.invocationCallOrder[1]).toBeLessThan(
			deleteUser.mock.invocationCallOrder[0]
		)
	})
})
