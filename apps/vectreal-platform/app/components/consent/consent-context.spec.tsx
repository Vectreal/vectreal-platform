// @vitest-environment jsdom
/** Withdrawing functional consent also removes what it allowed to be stored. */
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it } from 'vitest'

import { ConsentProvider, useConsent } from './consent-context'

it.each([
	[false, null],
	[true, '["folder-1"]']
])(
	'with functional consent %s, stored views are %s',
	async (functional, stored) => {
		localStorage.setItem('vr_list_views', '["folder-1"]')
		let save: ReturnType<typeof useConsent>['saveConsent'] | undefined
		const Probe = () => {
			save = useConsent().saveConsent
			return null
		}
		render(
			<RouterProvider
				router={createMemoryRouter([
					{
						path: '/',
						element: (
							<ConsentProvider>
								<Probe />
							</ConsentProvider>
						)
					},
					{ path: '/api/consent', action: () => ({}) }
				])}
			/>
		)

		await act(async () =>
			save?.({ functional, analytics: false, marketing: false })
		)

		expect(localStorage.getItem('vr_list_views')).toBe(stored)
	}
)
