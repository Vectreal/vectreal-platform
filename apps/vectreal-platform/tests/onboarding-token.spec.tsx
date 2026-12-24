// @vitest-environment jsdom
/**
 * The onboarding answers come from the page itself, which sends its token, and
 * a name goes both ways.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { AuthenticityTokenProvider } from 'remix-utils/csrf/react'
import { beforeEach, expect, it, vi } from 'vitest'

import OnboardingPage, {
	action,
	loader
} from '../app/routes/onboarding-page/onboarding-page'

import type { ComponentProps } from 'react'

const mocks = vi.hoisted(() => ({
	saveOnboarding: vi.fn(async () => undefined),
	storedName: ''
}))

vi.mock('../app/lib/domain/user/user-repository.server', () => ({
	saveOnboarding: mocks.saveOnboarding
}))
vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({
	loadAuthenticatedUser: async () => ({
		user: { id: 'user-1' },
		userWithDefaults: { user: { id: 'user-1', name: mocks.storedName } }
	})
}))
vi.mock('../app/routes/onboarding-page/onboarding-visuals', () => ({
	WelcomeVisual: () => null
}))

const answer = (origin: string, body = new FormData(), query = '') =>
	action({
		request: new Request(`http://localhost/onboarding${query}`, {
			method: 'POST',
			headers: { origin },
			body
		})
	} as never) as Promise<Response>

beforeEach(() => {
	vi.clearAllMocks()
})

it('saves nothing for another site', async () => {
	expect((await answer('https://elsewhere.test')).status).toBe(403)
	expect(mocks.saveOnboarding).not.toHaveBeenCalled()
})

it('saves and moves on for the page itself', async () => {
	expect((await answer('http://localhost')).status).toBe(302)
	expect(mocks.saveOnboarding).toHaveBeenCalledOnce()
})

it('saves the name with the other answers', async () => {
	const body = new FormData()
	body.set('name', ' Lena Hoff ')
	body.set('companyName', 'Nordform')
	await answer('http://localhost', body)
	expect(mocks.saveOnboarding).toHaveBeenCalledWith(
		'user-1',
		{
			name: 'Lena Hoff',
			role: null,
			useCase: null,
			companyName: 'Nordform',
			referralSource: null
		},
		{ isInvited: false }
	)
})

it('knows somebody on their way to an invitation, and leads them on', async () => {
	const response = await answer(
		'http://localhost',
		new FormData(),
		'?next=%2Finvite%2Fabc'
	)
	expect(response.headers.get('Location')).toBe('/invite/abc')
	expect(mocks.saveOnboarding).toHaveBeenCalledWith(
		'user-1',
		expect.anything(),
		{ isInvited: true }
	)
})

it.each([
	['Lena Hoff', 'Lena Hoff'],
	['lena@nordform.example', null]
])('stored as %s, the page gets %s', async (stored, name) => {
	mocks.storedName = stored
	const request = new Request('http://localhost/onboarding')
	expect(await loader({ request } as never)).toMatchObject({ data: { name } })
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
						{...({ loaderData: { name: null } } as unknown as ComponentProps<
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
