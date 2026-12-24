// @vitest-environment jsdom
/** Signing out leaves nothing of the person's list views in the browser. */
import { act, render, renderHook } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, expect, it } from 'vitest'

import { encodeConsentCookieValue } from '../lib/consent/consent-cookie'
import { useCollectionView } from './use-collection-view'
import { CurrentUserProvider } from './use-current-user'

const AUTH_COOKIE = 'sb-project-auth-token'

/** A public page, where every way of signing out ends. */
const openPublicPage = async () => {
	const router = createMemoryRouter([
		{ path: '/', element: <CurrentUserProvider>Home</CurrentUserProvider> },
		{ path: '/auth/session', loader: () => ({ user: { id: 'lena' } }) }
	])
	await act(async () => {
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

it('keeps the views while signed in, and forgets them after', async () => {
	const { result } = renderHook(() => useCollectionView('folder-1'))
	act(() => result.current[1]('table'))

	await openPublicPage()
	expect(localStorage.getItem('vr_list_views')).toBe('["folder-1"]')

	document.cookie = `${AUTH_COOKIE}=; path=/; max-age=0`
	await openPublicPage()
	expect(localStorage.getItem('vr_list_views')).toBeNull()
	expect(
		renderHook(() => useCollectionView('folder-1')).result.current[0]
	).toBe('grid')
})
