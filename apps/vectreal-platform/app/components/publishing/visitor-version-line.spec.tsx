// @vitest-environment jsdom
import { act } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'

import { PublishedAt } from './visitor-version-line'

const zone = process.env.TZ
afterEach(() => {
	if (zone === undefined) delete process.env.TZ
	else process.env.TZ = zone
})

// Hydration keeps the server's text, which here is another hour.
it("ends up in the reader's own time zone", async () => {
	const time = <PublishedAt value="2026-12-20T13:05:00.000Z" />
	const container = document.createElement('div')
	process.env.TZ = 'UTC'
	container.innerHTML = renderToString(time)
	expect(container.textContent).toContain('1:05')

	process.env.TZ = 'Europe/Berlin'
	const root = await act(async () => hydrateRoot(container, time))
	expect(container.textContent).toContain('2:05')
	act(() => root.unmount())
})
