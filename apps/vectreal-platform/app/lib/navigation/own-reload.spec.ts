import { createMemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'

import { createOwnReload } from './own-reload'

/*
  The dashboard layout asks every matched route to reload on each tab return.
  A scene page that did would run its loader before the network is back, and
  lose a title being typed to its error screen.
*/
it('runs the loader for the page itself, and not for a tab return', async () => {
	const loader = vi.fn(() => null)
	const ownReload = createOwnReload()
	const router = createMemoryRouter(
		[{ path: '/', loader, shouldRevalidate: () => ownReload.isRunning() }],
		{
			// As single fetch does: it asks again, and goes by the last answer.
			dataStrategy: async ({ matches }) => {
				const results: Record<string, { type: 'data'; result: unknown }> = {}
				for (const match of matches) {
					match.shouldCallHandler()
					await Promise.resolve()
					if (!match.shouldCallHandler()) continue
					results[match.route.id] = { type: 'data', result: loader() }
				}
				return results
			}
		}
	)
	await vi.waitFor(() => expect(router.state.initialized).toBe(true))
	loader.mockClear()

	await router.revalidate()
	expect(loader).not.toHaveBeenCalled()

	await ownReload.run(() => router.revalidate())
	expect(loader).toHaveBeenCalledOnce()

	await router.revalidate()
	expect(loader).toHaveBeenCalledOnce()
	router.dispose()
})

it('ends with a reload that failed', async () => {
	const ownReload = createOwnReload()
	await expect(
		ownReload.run(() => Promise.reject(new Error('offline')))
	).rejects.toThrow('offline')
	expect(ownReload.isRunning()).toBe(false)
})
