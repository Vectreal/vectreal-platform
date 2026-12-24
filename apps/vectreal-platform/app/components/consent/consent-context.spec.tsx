// @vitest-environment jsdom
/**
 * Withdrawing functional consent also removes what it allowed to be stored,
 * unless the withdrawal itself could not be saved.
 */
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'

import { encodeConsentCookieValue } from '../../lib/consent/consent-cookie'

import type { useConsent } from './consent-context'

const STORED = '["folder-1"]'

beforeEach(() => {
	vi.resetModules()
	localStorage.setItem('vr_list_views', STORED)
	const granted = encodeConsentCookieValue({
		version: '1',
		choices: {
			necessary: true,
			functional: true,
			analytics: false,
			marketing: false
		}
	})
	document.cookie = `consent_prefs=${granted}; path=/`
})

it.each([
	['withdrawn', false, {}, null],
	['kept', true, {}, STORED],
	['withdrawn, but not saved', false, { error: 'Failed' }, STORED]
])('functional consent %s', async (_case, functional, answer, stored) => {
	const context = await import('./consent-context')
	let save: ReturnType<typeof useConsent>['saveConsent'] | undefined
	const Probe = () => {
		save = context.useConsent().saveConsent
		return null
	}
	render(
		<RouterProvider
			router={createMemoryRouter([
				{
					path: '/',
					element: (
						<context.ConsentProvider>
							<Probe />
						</context.ConsentProvider>
					)
				},
				{ path: '/api/consent', action: () => answer }
			])}
		/>
	)

	await act(async () =>
		save?.({ functional, analytics: false, marketing: false })
	)

	expect(localStorage.getItem('vr_list_views')).toBe(stored)
})
