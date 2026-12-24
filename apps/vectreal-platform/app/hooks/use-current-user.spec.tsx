// @vitest-environment jsdom
/** Signing out leaves nothing of the person's list views in the browser. */
import {
	act,
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor
} from '@testing-library/react'
import {
	createMemoryRouter,
	redirect,
	RouterProvider,
	useFetcher
} from 'react-router'
import { beforeEach, expect, it } from 'vitest'

import { encodeConsentCookieValue } from '../lib/consent/consent-cookie'
import { useCollectionView } from './use-collection-view'
import { CurrentUserProvider } from './use-current-user'

const AUTH_COOKIE = 'sb-project-auth-token'

function LogOut() {
	const { submit } = useFetcher()
	return (
		<button
			onClick={() => submit(null, { method: 'post', action: '/auth/logout' })}
		>
			Log out
		</button>
	)
}

const isSignedIn = () => document.cookie.includes(AUTH_COOKIE)

const open = (path: string) => {
	const router = createMemoryRouter(
		[
			{
				path: '/',
				element: (
					<CurrentUserProvider>
						<LogOut />
					</CurrentUserProvider>
				)
			},
			{ path: '/dashboard', element: <LogOut /> },
			{
				path: '/auth/session',
				loader: () => ({ user: isSignedIn() ? { id: 'lena' } : null })
			},
			{
				path: '/auth/logout',
				action: () => {
					document.cookie = `${AUTH_COOKIE}=; path=/; max-age=0`
					return redirect('/')
				}
			}
		],
		{ initialEntries: [path] }
	)
	return act(async () => {
		render(<RouterProvider router={router} />)
	})
}

beforeEach(() => {
	const consent = encodeConsentCookieValue({
		version: '1',
		choices: {
			necessary: true,
			functional: true,
			analytics: false,
			marketing: false
		}
	})
	document.cookie = `consent_prefs=${consent}; path=/`
	document.cookie = `${AUTH_COOKIE}=session; path=/`
})

it.each(['/', '/dashboard'])('signing out on %s', async (path) => {
	const { result } = renderHook(() => useCollectionView('folder-1'))
	act(() => result.current[1]('table'))

	await open(path)
	expect(localStorage.getItem('vr_list_views')).toBe('["folder-1"]')

	await act(async () => {
		fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
	})
	await waitFor(() => expect(localStorage.getItem('vr_list_views')).toBeNull())
	expect(
		renderHook(() => useCollectionView('folder-1')).result.current[0]
	).toBe('grid')
})
