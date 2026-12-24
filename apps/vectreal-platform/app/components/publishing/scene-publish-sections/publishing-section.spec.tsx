// @vitest-environment jsdom
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { formatShortDate } from '../../../constants/limit-format'
import { PublishingSection } from './publishing-section'

import type { ScenePublishStateResponse } from '../../../types/api'

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const DRAFT: ScenePublishStateResponse = {
	sceneId: 'scene-1',
	status: 'draft',
	publishedAt: null,
	publishedAssetId: null,
	publishedAssetSizeBytes: null
}

const PUBLISHED: ScenePublishStateResponse = {
	...DRAFT,
	status: 'published',
	publishedAt: '2026-11-27T13:02:00.000Z',
	publishedAssetId: 'asset-1',
	publishedAssetSizeBytes: 4_200_000
}

const renderSection = (publishState: ScenePublishStateResponse) =>
	render(
		<RouterProvider
			router={createMemoryRouter([
				{
					path: '/',
					element: (
						<PublishingSection
							publishState={publishState}
							publisherPath="/publisher/scene-1"
						/>
					)
				},
				{
					path: '/api/scenes/:sceneId',
					action: () => ({ success: true })
				}
			])}
		/>
	)

describe('the status line', () => {
	it('says a published scene is live, when it went out and what it weighs', () => {
		const { container } = renderSection(PUBLISHED)

		expect(screen.getByText('Live')).not.toBeNull()
		expect(container.textContent).toContain(
			formatShortDate(PUBLISHED.publishedAt as string)
		)
		expect(container.textContent).toContain('4.2 MB')
	})

	it('still gives the size when the date cannot be read', () => {
		const { container } = renderSection({
			...PUBLISHED,
			publishedAt: 'not a date'
		})

		expect(container.textContent).toContain('4.2 MB')
	})

	it('says a draft is not live, with no date or size', () => {
		const { container } = renderSection(DRAFT)

		expect(screen.getByText('Not live')).not.toBeNull()
		expect(container.textContent).not.toMatch(/MB|KB|2026/)
	})
})

describe('the action', () => {
	it.each([
		[PUBLISHED, 'Open in Publisher to publish changes'],
		[DRAFT, 'Open in Publisher to publish']
	])('links to the Publisher', (state, name) => {
		renderSection(state)

		expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(
			'/publisher/scene-1'
		)
	})

	it('takes the scene offline, and keeps focus on the link', async () => {
		renderSection(PUBLISHED)

		fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
		fireEvent.click(
			within(await screen.findByRole('alertdialog')).getByRole('button', {
				name: 'Unpublish'
			})
		)

		expect(await screen.findByText('Not live')).not.toBeNull()
		await waitFor(() =>
			expect(document.activeElement).toBe(screen.getByRole('link'))
		)
	})

	it('names Unpublish in a tip, which a cancelled dialog does not open', async () => {
		renderSection(PUBLISHED)
		const button = screen.getByRole('button', { name: 'Unpublish' })
		fireEvent.focus(button)
		expect((await screen.findByRole('tooltip')).textContent).toBe('Unpublish')
		fireEvent.blur(button)

		fireEvent.click(button)
		fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
		await waitFor(() => expect(document.activeElement).toBe(button))
		expect(screen.queryByRole('tooltip')).toBeNull()
	})

	it('offers no Unpublish for a draft', () => {
		renderSection(DRAFT)

		expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull()
	})
})
