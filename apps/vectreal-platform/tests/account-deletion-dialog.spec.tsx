// @vitest-environment jsdom
/**
 * The settings page's deletion dialog, rendered and submitted: it names the
 * organizations, sends the ones it named as ending, and says why it cannot go
 * on.
 */

import {
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../app/db/client', () => ({ getDbClient: () => ({}) }))
vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({}))
vi.mock('../app/lib/domain/billing/stripe-subscription-sync.server', () => ({}))
vi.mock('../app/lib/domain/user/account-deletion.server', () => ({}))
vi.mock('../app/lib/domain/user/user-repository.server', () => ({}))
vi.mock('../app/lib/http/csrf.server', () => ({}))
vi.mock('../app/lib/supabase.server', () => ({}))
vi.mock('../app/components/consent/consent-context', () => ({
	useConsent: () => ({ setPreferencesOpen: vi.fn() })
}))
vi.mock('remix-utils/csrf/react', () => ({
	AuthenticityTokenInput: () => null,
	useAuthenticityToken: () => 'csrf-1'
}))

import SettingsPage from '../app/routes/dashboard-page/settings'

import type { AccountDeletionPlan } from '../app/lib/domain/user/account-deletion-confirmation'

const openDialog = async (
	accountDeletion: AccountDeletionPlan,
	action = vi.fn(async (_body: FormData): Promise<unknown> => null)
) => {
	const Stub = createRoutesStub([
		{
			path: '/',
			Component: SettingsPage as never,
			HydrateFallback: () => null,
			loader: () => ({
				accountDeletion,
				themeMode: 'system',
				userWithDefaults: {
					user: { id: 'user-1', name: 'Mara', email: 'mara@example.test' },
					organization: { id: 'org-1', name: 'Acme' }
				}
			}),
			action: async ({ request }) => action(await request.formData())
		}
	])
	render(<Stub />)
	fireEvent.click(
		await screen.findByRole('button', { name: /delete account/i })
	)
	await screen.findByRole('dialog')
	return action
}

const confirm = () => {
	fireEvent.change(screen.getByLabelText(/to confirm/i), {
		target: { value: 'DELETE MY ACCOUNT' }
	})
	fireEvent.click(
		screen
			.getAllByRole('button', { name: /delete account/i })
			.at(-1) as HTMLElement
	)
}

describe('the account deletion dialog', () => {
	it('names the organizations and sends the ones that end', async () => {
		const action = await openDialog({
			ends: [
				{ id: 'org-1', name: 'Acme' },
				{ id: 'org-2', name: 'Studio' }
			],
			stays: [{ id: 'org-3', name: 'Lamps' }],
			needsOwner: [],
			cancelsSubscription: false
		})

		expect(screen.getByText(/"Acme" and "Studio" are deleted/)).toBeDefined()
		expect(screen.getByText(/"Lamps" stays/)).toBeDefined()
		confirm()

		await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
		const [body] = action.mock.calls[0]
		expect(body.get('intent')).toBe('delete-account')
		expect(body.get('csrf')).toBe('csrf-1')
		expect(body.get('confirmationText')).toBe('DELETE MY ACCOUNT')
		expect(body.getAll('endingOrganizationId')).toEqual(['org-1', 'org-2'])
	})

	it('names and sends every one of many', async () => {
		const ends = Array.from({ length: 40 }, (_, index) => ({
			id: `org-${index}`,
			name: `Studio ${index}`
		}))
		const action = await openDialog({
			ends,
			stays: [],
			needsOwner: [],
			cancelsSubscription: false
		})

		expect(
			within(
				screen.getByRole('region', { name: /40 organizations are deleted/ })
			)
				.getAllByRole('listitem')
				.map(({ textContent }) => textContent)
		).toEqual(ends.map(({ name }) => name))
		confirm()

		await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
		expect(action.mock.calls[0][0].getAll('endingOrganizationId')).toEqual(
			ends.map(({ id }) => id)
		)
	})

	it('stays shut while an organization would be left without an owner', async () => {
		await openDialog({
			ends: [],
			stays: [],
			needsOwner: [{ id: 'org-1', name: 'Acme' }],
			cancelsSubscription: false
		})

		expect(screen.getByText(/only owner of "Acme"/)).toBeDefined()
		// Typed, so that the missing owner is all that holds the button.
		fireEvent.change(screen.getByLabelText(/to confirm/i), {
			target: { value: 'DELETE MY ACCOUNT' }
		})
		expect(
			screen
				.getAllByRole('button', { name: /delete account/i })
				.at(-1)
				?.hasAttribute('disabled')
		).toBe(true)
	})

	it('shows a refusal in the dialog', async () => {
		await openDialog(
			{ ends: [], stays: [], needsOwner: [], cancelsSubscription: false },
			vi.fn(async () => ({
				intent: 'delete-account',
				error: 'Your organizations changed.'
			}))
		)
		confirm()

		expect((await screen.findByRole('alert')).textContent).toContain(
			'Your organizations changed.'
		)
	})
})
