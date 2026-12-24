// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { InvitationCard } from './invitation-card'

import type { InvitationView } from '../../lib/domain/invitation/invitation-copy'

afterEach(cleanup)

const PATH = '/invite/abc'

const logout = vi.fn((_url: string) => null)
const answer = vi.fn((_intent: unknown) => null)

function show(view: InvitationView) {
	const Stub = createRoutesStub([
		{
			path: PATH,
			action: async ({ request }) =>
				answer((await request.formData()).get('intent')),
			Component: () => (
				<AuthenticityTokenProvider token="t">
					<InvitationCard view={view} path={PATH} />
				</AuthenticityTokenProvider>
			)
		},
		{
			path: '/auth/logout',
			action: ({ request }) => logout(request.url),
			Component: () => null
		}
	])
	render(<Stub initialEntries={[PATH]} />)
}

const offer = {
	kind: 'offer',
	canJoin: true,
	email: 'kranz@studiokranz.example',
	offer: {
		inviter: 'Lena Hoff',
		organization: 'Nordform',
		role: 'external',
		projects: ['Lounge chairs', 'Spring catalog']
	}
} satisfies InvitationView

describe('the invitation page', () => {
	it('sends somebody without a session to sign in and back here', () => {
		show({ kind: 'signed-out' })

		for (const [name, page] of [
			['Sign in', '/sign-in'],
			['Create account', '/sign-up']
		]) {
			expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(
				`${page}?next=${encodeURIComponent(PATH)}`
			)
		}
	})

	it('names the projects, and takes either answer', async () => {
		show(offer)
		expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(
			['Lounge chairs', 'Spring catalog']
		)

		fireEvent.click(screen.getByRole('button', { name: 'Join' }))
		await waitFor(() => expect(answer).toHaveBeenLastCalledWith('join'))
		fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
		await waitFor(() => expect(answer).toHaveBeenLastCalledWith('decline'))
	})

	it('says so when nobody can join right now, and still takes a no', () => {
		show({ ...offer, canJoin: false })

		expect(screen.getByRole('status').textContent).toContain(
			"Nordform can't add people right now."
		)
		expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
		expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy()
	})

	it('signs out somebody with another address, and comes back here', async () => {
		show({ kind: 'other-address', email: 'private@mail.example' })
		fireEvent.click(screen.getByRole('button', { name: 'Use another account' }))

		await waitFor(() => expect(logout).toHaveBeenCalled())
		const { searchParams } = new URL(logout.mock.calls[0][0])
		expect(searchParams.get('next')).toBe(PATH)
	})
})
