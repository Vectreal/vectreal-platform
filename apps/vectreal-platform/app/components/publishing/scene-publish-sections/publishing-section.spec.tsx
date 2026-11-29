// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { formatShortDate } from '../../../constants/limit-format'
import { PublishingSection, type PublishingAction } from './publishing-section'

import type { ScenePublishStateResponse } from '../../../types/api'

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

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

function renderSection(
	publishState: ScenePublishStateResponse,
	action: PublishingAction,
	onStateChange?: (next: ScenePublishStateResponse) => void
) {
	const router = createMemoryRouter([
		{
			path: '/',
			element: (
				<PublishingSection
					publishState={publishState}
					action={action}
					onStateChange={onStateChange}
				/>
			)
		},
		// What the revoke fetcher posts to.
		{ path: '/api/scenes/:sceneId', action: () => ({ success: true }) }
	])
	return render(<RouterProvider router={router} />)
}

const publish = (
	onPublish: () => unknown = vi.fn(),
	extra: Partial<Extract<PublishingAction, { kind: 'publish' }>> = {}
): PublishingAction => ({
	kind: 'publish',
	onPublish: onPublish as () => void,
	...extra
})

describe('the status line', () => {
	it('says a published scene is live, when it went out and what it weighs', () => {
		const { container } = renderSection(PUBLISHED, publish())

		expect(screen.getByText('Live')).not.toBeNull()
		expect(container.textContent).toContain(
			formatShortDate(PUBLISHED.publishedAt as string)
		)
		expect(container.textContent).toContain('4.2 MB')
		// One vocabulary: no Published or Draft badge beside it.
		expect(screen.queryByText('Published')).toBeNull()
	})

	it('still gives the size when the date cannot be read', () => {
		const { container } = renderSection(
			{ ...PUBLISHED, publishedAt: 'not a date' },
			publish()
		)

		expect(container.textContent).toContain('4.2 MB')
	})

	it('says a draft is not live, with no date or size', () => {
		const { container } = renderSection(DRAFT, publish())

		expect(screen.getByText('Not live')).not.toBeNull()
		expect(container.textContent).not.toMatch(/MB|KB|2026/)
	})
})

describe('the Publisher action', () => {
	it('asks before a first publish', async () => {
		const onPublish = vi.fn()
		renderSection(DRAFT, publish(onPublish))

		fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
		expect(onPublish).not.toHaveBeenCalled()

		fireEvent.click(
			await screen.findByRole('button', { name: 'Confirm publish' })
		)
		await waitFor(() => expect(onPublish).toHaveBeenCalledTimes(1))
	})

	it('republishes at once, without asking', async () => {
		const onPublish = vi.fn()
		renderSection(PUBLISHED, publish(onPublish))

		fireEvent.click(screen.getByRole('button', { name: 'Republish' }))

		await waitFor(() => expect(onPublish).toHaveBeenCalledTimes(1))
		expect(screen.queryByRole('alertdialog')).toBeNull()
	})

	it('shows the state the publish returns', async () => {
		renderSection(
			DRAFT,
			publish(() => Promise.resolve(PUBLISHED))
		)

		fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
		fireEvent.click(
			await screen.findByRole('button', { name: 'Confirm publish' })
		)

		expect(await screen.findByText('Live')).not.toBeNull()
	})

	it('says what pressing it does first', () => {
		renderSection(
			PUBLISHED,
			publish(vi.fn(), { note: 'Saves your latest changes first.' })
		)

		expect(screen.getByText('Saves your latest changes first.')).not.toBeNull()
	})

	it('says why it cannot run instead, when it cannot', () => {
		renderSection(
			PUBLISHED,
			publish(vi.fn(), {
				note: 'Saves your latest changes first.',
				disabledReason: 'Saving. Publish once the save finishes.'
			})
		)

		expect(
			screen.getByText('Saving. Publish once the save finishes.')
		).not.toBeNull()
		expect(screen.queryByText('Saves your latest changes first.')).toBeNull()
	})

	it('is disabled while it cannot run, and says why', () => {
		renderSection(
			PUBLISHED,
			publish(vi.fn(), { disabledReason: 'Saving. Publish once it finishes.' })
		)

		expect(
			screen.getByRole('button', { name: 'Republish' }).hasAttribute('disabled')
		).toBe(true)
		expect(screen.getByText('Saving. Publish once it finishes.')).not.toBeNull()
	})
})

describe('scene detail', () => {
	it('links to the Publisher instead of publishing', () => {
		renderSection(PUBLISHED, {
			kind: 'open-publisher',
			to: '/publisher/scene-1'
		})

		const link = screen.getByRole('link', {
			name: 'Open in Publisher to republish'
		})
		expect(link.getAttribute('href')).toBe('/publisher/scene-1')
		expect(screen.queryByRole('button', { name: 'Republish' })).toBeNull()
	})
})

describe('revoking', () => {
	it('sits in the menu beside the action, behind a confirmation', async () => {
		renderSection(PUBLISHED, publish())

		expect(
			screen.queryByRole('button', { name: 'Revoke publication' })
		).toBeNull()

		const more = screen.getByRole('button', { name: 'More publishing actions' })
		fireEvent.pointerDown(more, { button: 0, ctrlKey: false })
		fireEvent.click(
			await screen.findByRole('menuitem', { name: 'Revoke publication' })
		)

		expect(
			await screen.findByRole('alertdialog', { name: 'Revoke publication?' })
		).not.toBeNull()
	})

	it('hands focus back to the menu button when the dialog is cancelled', async () => {
		renderSection(PUBLISHED, publish())

		const more = screen.getByRole('button', { name: 'More publishing actions' })
		fireEvent.pointerDown(more, { button: 0, ctrlKey: false })
		fireEvent.click(
			await screen.findByRole('menuitem', { name: 'Revoke publication' })
		)
		fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

		await waitFor(() => expect(document.activeElement).toBe(more))
	})

	it('takes the scene off the web once confirmed, and keeps focus on the action', async () => {
		const onStateChange = vi.fn()
		renderSection(PUBLISHED, publish(), onStateChange)

		const more = screen.getByRole('button', { name: 'More publishing actions' })
		fireEvent.pointerDown(more, { button: 0, ctrlKey: false })
		fireEvent.click(
			await screen.findByRole('menuitem', { name: 'Revoke publication' })
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'Revoke publication' })
		)

		expect(await screen.findByText('Not live')).not.toBeNull()
		expect(onStateChange).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'draft' })
		)
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole('button', { name: 'Publish' })
			)
		)
	})

	/*
	  Every revoke answers with the same body. Keyed on content, the second
	  one was taken for the first: no draft state, no toast, dialog left open.
	*/
	it('takes the scene off the web again after a republish', async () => {
		const onStateChange = vi.fn()
		renderSection(
			PUBLISHED,
			publish(() => Promise.resolve(PUBLISHED)),
			onStateChange
		)
		const revoke = async () => {
			fireEvent.pointerDown(
				screen.getByRole('button', { name: 'More publishing actions' }),
				{ button: 0, ctrlKey: false }
			)
			fireEvent.click(
				await screen.findByRole('menuitem', { name: 'Revoke publication' })
			)
			fireEvent.click(
				await screen.findByRole('button', { name: 'Revoke publication' })
			)
			expect(await screen.findByText('Not live')).not.toBeNull()
			await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
		}

		await revoke()
		fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
		fireEvent.click(
			await screen.findByRole('button', { name: 'Confirm publish' })
		)
		expect(await screen.findByText('Live')).not.toBeNull()
		await revoke()

		const drafts = onStateChange.mock.calls.filter(
			([next]) => next.status === 'draft'
		)
		expect(drafts).toHaveLength(2)
	})

	it('is not offered for a draft', () => {
		renderSection(DRAFT, publish())

		expect(
			screen.queryByRole('button', { name: 'More publishing actions' })
		).toBeNull()
	})
})
