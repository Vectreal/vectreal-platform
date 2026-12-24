// @vitest-environment jsdom
/** Onboarding asks for a name only where signing up left none. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'

import OnboardingPage from '../app/routes/onboarding-page/onboarding-page'

import type { ComponentProps } from 'react'

vi.mock('../app/lib/domain/user/user-repository.server', () => ({}))
vi.mock('../app/lib/domain/auth/auth-loader.server', () => ({}))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'token'
}))
vi.mock('../app/routes/onboarding-page/onboarding-visuals', () => ({
	WelcomeVisual: () => null
}))

let sent: FormData | undefined

beforeEach(() => {
	sent = undefined
	// jsdom resolves no CSS variable, which the step dots animate to.
	vi.spyOn(console, 'warn').mockImplementation(() => {})
})

function open(name: string | null) {
	const Stub = createRoutesStub([
		{
			path: '/onboarding',
			Component: () => (
				<OnboardingPage
					{...({
						loaderData: { user: { email: 'lena.hoff@nordform.example' }, name }
					} as unknown as ComponentProps<typeof OnboardingPage>)}
				/>
			),
			action: async ({ request }: { request: Request }) => {
				sent = await request.formData()
				return null
			}
		}
	])
	render(<Stub initialEntries={['/onboarding']} />)
}

it('greets someone whose name is known, and does not ask', async () => {
	open('Lena Hoff')
	await screen.findByRole('heading', { name: 'Hey Lena Hoff, welcome.' })
	expect(screen.queryByText('01 / 04')).not.toBeNull()
})

it('asks for a missing name first, then uses it', async () => {
	open(null)
	const field = await screen.findByRole('textbox', {
		name: 'What should we call you?'
	})
	expect(screen.queryByText('01 / 05')).not.toBeNull()
	fireEvent.change(field, { target: { value: 'Lena' } })
	fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
	await screen.findByRole('heading', { name: 'Hey Lena, welcome.' })

	fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
	await waitFor(() => expect(sent?.get('name')).toBe('Lena'))
})

it.each(['', 'lena@nordform.example'])(
	'greets nobody by "%s"',
	async (typed) => {
		open(null)
		fireEvent.change(await screen.findByRole('textbox'), {
			target: { value: typed }
		})
		fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
		await screen.findByRole('heading', { name: 'Tell us about yourself.' })
		expect(document.body.textContent).not.toMatch(/lena/i)
	}
)
