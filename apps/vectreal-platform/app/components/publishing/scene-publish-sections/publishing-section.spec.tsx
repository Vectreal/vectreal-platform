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

import {
	formatShortDate,
	formatShortDateTime
} from '../../../constants/limit-format'
import { PublishingSection } from './publishing-section'

import type { ScenePublicationSummary } from '../../../lib/domain/scene/publication-status'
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

const UP_TO_DATE: ScenePublicationSummary = {
	state: 'live',
	changes: [],
	visitorsVersionDate: null,
	savesArePrivate: false
}

const renderSection = (
	publishState: ScenePublishStateResponse,
	publication: Partial<ScenePublicationSummary> = {}
) =>
	render(
		<RouterProvider
			router={createMemoryRouter([
				{
					path: '/',
					element: (
						<PublishingSection
							publishState={publishState}
							publication={{ ...UP_TO_DATE, ...publication }}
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

	it('says a draft is one, with no date or size', () => {
		const { container } = renderSection(DRAFT)

		expect(screen.getByText('Draft')).not.toBeNull()
		expect(container.textContent).not.toMatch(/MB|KB|2026/)
	})
})

describe('while changes wait', () => {
	const CHANGED = {
		state: 'changed',
		changes: ['Camera', 'Hotspots'],
		visitorsVersionDate: '2026-12-20T09:12:00.000Z',
		savesArePrivate: true
	} as const

	it('names them, and says what visitors see and where to publish', () => {
		const { container } = renderSection(PUBLISHED, CHANGED)

		expect(screen.getByText('Unpublished changes')).not.toBeNull()
		expect(screen.getByText('Camera, Hotspots')).not.toBeNull()
		expect(container.textContent).toContain(
			`Visitors still see the version from ${formatShortDateTime(CHANGED.visitorsVersionDate)}. Publish your changes in the Publisher.`
		)
		// Its date is that of the publish, which is not the version named here.
		expect(container.textContent).not.toContain('4.2 MB')
	})

	it('speaks of the model alone while saves go live', () => {
		const { container } = renderSection(PUBLISHED, {
			...CHANGED,
			changes: ['Model'],
			savesArePrivate: false
		})
		expect(container.textContent).toContain('Visitors still see the model from')
	})

	it('says when nothing can tell', () => {
		const { container } = renderSection(PUBLISHED, { state: 'unsure' })

		expect(screen.getByText('Live')).not.toBeNull()
		expect(container.textContent).toContain(
			"We can't tell if the model changed."
		)
	})
})

describe('the action', () => {
	it.each([
		[PUBLISHED, 'live', 'Open in Publisher'],
		[PUBLISHED, 'changed', 'Open in Publisher to publish changes'],
		[PUBLISHED, 'unsure', 'Open in Publisher to publish changes'],
		[DRAFT, 'draft', 'Open in Publisher to publish']
	] as const)('links to the Publisher (%#)', (scene, state, name) => {
		renderSection(scene, { state })

		expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(
			'/publisher/scene-1'
		)
	})

	it('takes the scene offline, and keeps focus on the link', async () => {
		renderSection(PUBLISHED, { state: 'changed', changes: ['Camera'] })

		fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
		fireEvent.click(
			within(await screen.findByRole('alertdialog')).getByRole('button', {
				name: 'Unpublish'
			})
		)

		expect(await screen.findByText('Draft')).not.toBeNull()
		// What waited did so for a live scene.
		expect(screen.queryByText('Camera')).toBeNull()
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
