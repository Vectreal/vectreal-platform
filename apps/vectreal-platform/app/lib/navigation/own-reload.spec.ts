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
	const router = createMemoryRouter([
		{ path: '/', loader, shouldRevalidate: () => ownReload.take() }
	])
	await vi.waitFor(() => expect(router.state.initialized).toBe(true))
	loader.mockClear()

	await router.revalidate()
	expect(loader).not.toHaveBeenCalled()

	await ownReload.request(() => router.revalidate())
	expect(loader).toHaveBeenCalledOnce()

	await router.revalidate()
	expect(loader).toHaveBeenCalledOnce()
	router.dispose()
})
