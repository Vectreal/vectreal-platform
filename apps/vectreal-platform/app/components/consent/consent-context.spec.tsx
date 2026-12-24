// @vitest-environment jsdom
/**
 * What a visit has stored follows the answer on functional storage as soon as
 * the server has saved it, and only then.
 */
import { act, render, renderHook } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'

import { encodeConsentCookieValue } from '../../lib/consent/consent-cookie'

import type { useConsent } from './consent-context'

const setCookie = (functional: boolean) => {
	const value = encodeConsentCookieValue({
		version: '1',
		choices: { necessary: true, functional, analytics: false, marketing: false }
	})
	document.cookie = `consent_prefs=${value}; path=/`
}

beforeEach(() => {
	vi.resetModules()
	localStorage.clear()
	document.cookie = 'consent_prefs=; path=/; max-age=0'
})

const STORED = '["folder-1"]'

it.each([
	['granted', { before: null, answer: true, saved: true }, STORED],
	['granted, not saved', { before: null, answer: true, saved: false }, null],
	['withdrawn', { before: true, answer: false, saved: true }, null],
	[
		'withdrawn, not saved',
		{ before: true, answer: false, saved: false },
		STORED
	]
])('%s', async (_case, { before, answer, saved }, stored) => {
	if (before !== null) setCookie(before)
	const { useCollectionView } = await import('../../hooks/use-collection-view')
	const context = await import('./consent-context')

	const view = renderHook(() => useCollectionView('folder-1'))
	act(() => view.result.current[1]('table'))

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
				{
					path: '/api/consent',
					action: () => {
						if (!saved) return { error: 'Failed' }
						setCookie(answer)
						return { success: true }
					}
				}
			])}
		/>
	)
	await act(async () =>
		save?.({ functional: answer, analytics: false, marketing: false })
	)

	expect(localStorage.getItem('vr_list_views')).toBe(stored)
	expect(view.result.current[0]).toBe('table')
})
