/** Signing out leads home, or back to the page that asked to switch accounts. */
import { describe, expect, it, vi } from 'vitest'

import { action } from '../app/routes/api/auth/logout'

vi.mock('../app/lib/supabase.server', () => ({
	createSupabaseClient: async () => ({
		client: { auth: { signOut: async () => ({ error: null }) } }
	})
}))
vi.mock('../app/lib/http/csrf.server', () => ({
	ensureSameOriginMutation: () => null
}))

async function signOutWith(query: string) {
	const response = (await action({
		request: new Request(`https://vectreal.test/auth/logout${query}`, {
			method: 'POST'
		})
	} as unknown as Parameters<typeof action>[0])) as Response
	return response.headers.get('Location')
}

describe('signing out', () => {
	it('leads home', async () => {
		expect(await signOutWith('')).toBe('/')
	})

	it('comes back to the invitation', async () => {
		expect(await signOutWith('?next=%2Finvite%2Fabc')).toBe('/invite/abc')
	})

	it('never leaves the site', async () => {
		expect(await signOutWith('?next=%2F%2Fevil.test%2Finvite')).toBe(
			'/dashboard'
		)
	})
})
