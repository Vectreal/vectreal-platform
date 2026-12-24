// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { useEffect, useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { formatShortDate } from '../../../constants/limit-format'
import {
	FIRST_PUBLISH_DESCRIPTION,
	FIRST_PUBLISH_LABEL,
	PublishingSection,
	type PublishingAction
} from './publishing-section'

import type { ScenePublishStateResponse } from '../../../types/api'

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))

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

/** What the revoke fetcher sent, newest last. */
const revokeForms: FormData[] = []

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
		{
			path: '/api/scenes/:sceneId',
			action: async ({ request }) => {
				revokeForms.push(await request.formData())
				return { success: true }
			}
		}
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

/** The dialog's own Publish, not the one that opened it. */
const confirmButton = async () =>
	within(
		await screen.findByRole('alertdialog', { name: 'Publish this scene?' })
	).getByRole('button', { name: 'Publish' })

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

		fireEvent.click(screen.getByRole('button', { name: FIRST_PUBLISH_LABEL }))
		expect(onPublish).not.toHaveBeenCalled()

		fireEvent.click(await confirmButton())
		await waitFor(() => expect(onPublish).toHaveBeenCalledTimes(1))
	})

	it('names what a first publish leads to, and only a first one', () => {
		renderSection(DRAFT, publish())
		expect(
			screen.getByRole('button', { name: 'Publish and get embed code' })
		).not.toBeNull()
		cleanup()

		renderSection(PUBLISHED, publish())
		expect(screen.getByRole('button', { name: 'Republish' })).not.toBeNull()
		expect(
			screen.queryByRole('button', { name: FIRST_PUBLISH_LABEL })
		).toBeNull()
	})

	it('says in the confirmation that the embed code comes next and nothing lists it', async () => {
		renderSection(DRAFT, publish())
		fireEvent.click(screen.getByRole('button', { name: FIRST_PUBLISH_LABEL }))

		const dialog = await screen.findByRole('alertdialog', {
			name: 'Publish this scene?'
		})
		expect(dialog.textContent).toContain(
			"Next you get its embed code. Vectreal doesn't list it anywhere."
		)
		expect(FIRST_PUBLISH_DESCRIPTION).toBe(
			"Next you get its embed code. Vectreal doesn't list it anywhere."
		)
	})

	it('closes the dialog as the publish starts, not when it ends', async () => {
		const onPublish = vi.fn(() => new Promise<void>(() => {}))
		renderSection(DRAFT, publish(onPublish))

		fireEvent.click(screen.getByRole('button', { name: FIRST_PUBLISH_LABEL }))
		fireEvent.click(await confirmButton())

		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
		expect(onPublish).toHaveBeenCalledTimes(1)
	})

	// The host's reason is a separate prop; running alone turns both off.
	it('turns off Publish and Revoke while a publish runs', () => {
		renderSection(PUBLISHED, publish(vi.fn(), { isPending: true }))

		expect(
			screen.getByRole('button', { name: 'Republish' }).hasAttribute('disabled')
		).toBe(true)
		expect(
			screen
				.getByRole('button', { name: 'Revoke publication' })
				.hasAttribute('disabled')
		).toBe(true)
	})

	it('shows nothing a publish returns once another scene is shown', async () => {
		let finish: (state: ScenePublishStateResponse) => void = () => {}
		const action = publish(
			() =>
				new Promise<ScenePublishStateResponse>((resolve) => {
					finish = resolve
				})
		)
		let show: (state: ScenePublishStateResponse) => void = () => {}
		function Host() {
			const [state, setState] = useState(DRAFT)
			useEffect(() => {
				show = setState
			}, [])
			return <PublishingSection publishState={state} action={action} />
		}
		const router = createMemoryRouter([{ path: '/', element: <Host /> }])
		render(<RouterProvider router={router} />)
		fireEvent.click(screen.getByRole('button', { name: FIRST_PUBLISH_LABEL }))
		fireEvent.click(await confirmButton())

		act(() => show({ ...DRAFT, sceneId: 'scene-2' }))
		await act(async () => finish(PUBLISHED))

		expect(screen.getByText('Not live')).not.toBeNull()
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

		fireEvent.click(screen.getByRole('button', { name: FIRST_PUBLISH_LABEL }))
		fireEvent.click(await confirmButton())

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

	it("shows the host's run in the note's place, and keeps the note for screen readers", () => {
		renderSection(
			PUBLISHED,
			publish(vi.fn(), {
				disabledReason: 'Publishing. You can keep editing.',
				progress: <span data-testid="run">Drawing the depth</span>
			})
		)

		expect(screen.getByTestId('run')).not.toBeNull()
		expect(
			screen.getByText('Publishing. You can keep editing.').className
		).toContain('sr-only')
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
	const revokeButton = () =>
		screen.getByRole('button', { name: 'Revoke publication' })
	const confirmRevoke = async () =>
		within(
			await screen.findByRole('alertdialog', { name: 'Revoke publication?' })
		).getByRole('button', { name: 'Revoke publication' })

	it('is an icon button beside the action, named in its tooltip, behind a confirmation', async () => {
		renderSection(PUBLISHED, publish())

		const revoke = revokeButton()
		fireEvent.focus(revoke)
		expect((await screen.findByRole('tooltip')).textContent).toBe(
			'Revoke publication'
		)

		fireEvent.click(revoke)
		expect(await confirmRevoke()).not.toBeNull()
	})

	it('hands focus back to the Revoke button when the dialog is cancelled', async () => {
		renderSection(PUBLISHED, publish())

		const revoke = revokeButton()
		act(() => revoke.focus())
		fireEvent.click(revoke)
		fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

		await waitFor(() => expect(document.activeElement).toBe(revoke))
		// Focus handed back by the dialog is not a request for the tip.
		expect(screen.queryByRole('tooltip')).toBeNull()
	})

	it('takes the scene off the web once confirmed, and keeps focus on the action', async () => {
		const onStateChange = vi.fn()
		renderSection(PUBLISHED, publish(), onStateChange)

		fireEvent.click(revokeButton())
		fireEvent.click(await confirmRevoke())

		expect(await screen.findByText('Not live')).not.toBeNull()
		expect(onStateChange).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'draft' })
		)
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole('button', { name: FIRST_PUBLISH_LABEL })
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
			fireEvent.click(revokeButton())
			fireEvent.click(await confirmRevoke())
			expect(await screen.findByText('Not live')).not.toBeNull()
			await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
		}

		await revoke()
		fireEvent.click(screen.getByRole('button', { name: FIRST_PUBLISH_LABEL }))
		fireEvent.click(await confirmButton())
		expect(await screen.findByText('Live')).not.toBeNull()
		await revoke()

		expect(revokeForms.at(-1)?.get('csrf')).toBe('csrf-token')
		const drafts = onStateChange.mock.calls.filter(
			([next]) => next.status === 'draft'
		)
		expect(drafts).toHaveLength(2)
	})

	it('is not offered for a draft', () => {
		renderSection(DRAFT, publish())

		expect(
			screen.queryByRole('button', { name: 'Revoke publication' })
		).toBeNull()
	})
})
