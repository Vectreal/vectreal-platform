// @vitest-environment jsdom
/** The onboarding answers come from the page itself, which sends its token. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'
import { beforeEach, expect, it, vi } from 'vitest'

import OnboardingPage, {
	action
} from '../app/routes/onboarding-page/onboarding-page'

import type { ComponentProps } from 'react'

const mocks = vi.hoisted(() => ({
	updateUserProfile: vi.fn(async () => undefined)
}))

vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	updateUserProfile: mocks.updateUserProfile
}))
vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: async () => ({
		userWithDefaults: { user: { id: 'user-1' } }
	})
}))
vi.mock('../app/routes/onboarding-page/onboarding-visuals', () => ({
	WelcomeVisual: () => null
}))

const answer = (origin: string) =>
	action({
		request: new Request('http://localhost/onboarding', {
			method: 'POST',
			headers: { origin },
			body: new FormData()
		})
	} as never) as Promise<Response>

beforeEach(() => {
	vi.clearAllMocks()
})

it('saves nothing for another site', async () => {
	expect((await answer('https://elsewhere.test')).status).toBe(403)
	expect(mocks.updateUserProfile).not.toHaveBeenCalled()
})

it('saves and moves on for the page itself', async () => {
	expect((await answer('http://localhost')).status).toBe(302)
	expect(mocks.updateUserProfile).toHaveBeenCalledOnce()
})

it('gets the token from the page', async () => {
	// jsdom resolves no CSS variable, which the step dots animate to.
	vi.spyOn(console, 'warn').mockImplementation(() => {})
	let sent: FormData | undefined
	const Stub = createRoutesStub([
		{
			path: '/onboarding',
			Component: () => (
				<AuthenticityTokenProvider token="csrf-token">
					<OnboardingPage
						{...({ loaderData: {} } as unknown as ComponentProps<
							typeof OnboardingPage
						>)}
					/>
				</AuthenticityTokenProvider>
			),
			action: async ({ request }: { request: Request }) => {
				sent = await request.formData()
				return null
			}
		}
	])
	render(<Stub initialEntries={['/onboarding']} />)

	fireEvent.click(await screen.findByRole('button', { name: 'Skip' }))

	await waitFor(() => expect(sent?.get('csrf')).toBe('csrf-token'))
})
