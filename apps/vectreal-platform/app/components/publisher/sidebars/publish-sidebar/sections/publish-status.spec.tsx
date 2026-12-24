// @vitest-environment jsdom
/**
 * The publish panel's top: one status, what it means for visitors, and one
 * main action, in each state a scene can be in.
 */
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { formatShortDateTime } from '../../../../../constants/limit-format'
import { PublishStatus } from './publish-status'

import type { PublicationState } from '../../../../../lib/domain/scene/publication-status'
import type { ScenePublishStateResponse } from '../../../../../types/api'
import type { PublishSceneController } from './use-publish-scene'
import type { ComponentProps } from 'react'

const scene = vi.hoisted(() => ({
	state: 'live' as string,
	changes: [] as string[],
	savesArePrivate: true,
	hasUnsavedChanges: false,
	versionDate: null as null | string
}))

vi.mock('../../../optimization/use-publication-state', () => ({
	usePublishPanelState: ({ status }: { status: string }) =>
		status === 'published' ? scene.state : 'draft',
	useUnpublishedChanges: () => scene.changes,
	useSavesArePrivate: () => scene.savesArePrivate,
	useVisitorsVersionDate: (publishedAt: string | null) =>
		scene.versionDate ?? publishedAt
}))
vi.mock('../../../../../lib/stores/publisher-config-store', async () => {
	const { atom } = await import('jotai')
	return { hasUnsavedChangesAtom: atom(() => scene.hasUnsavedChanges) }
})
vi.mock('../../../../embed/live-embed-section', () => ({
	LiveEmbedSection: ({ variant }: { variant: string }) => (
		<button data-testid="embed" data-variant={variant}>
			Copy embed code
		</button>
	)
}))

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
	publishedAt: '2026-12-20T09:12:00.000Z',
	publishedAssetId: 'asset-1'
}
const WHEN = formatShortDateTime(PUBLISHED.publishedAt as string)

type Props = ComponentProps<typeof PublishStatus>

function renderStatus({
	state,
	publish = {},
	...props
}: {
	state: PublicationState
	publish?: Partial<PublishSceneController>
} & Partial<Omit<Props, 'publish'>>) {
	scene.state = state
	const onPublished = vi.fn()
	const all: Props = {
		publishState: state === 'draft' ? DRAFT : PUBLISHED,
		publish: {
			publish: vi.fn(async () => undefined),
			retry: vi.fn(async () => undefined),
			clearError: vi.fn(),
			paymentDue: null,
			isPublishing: false,
			error: null,
			...publish
		},
		canPublish: true,
		embed: {
			sceneId: 'scene-1',
			projectId: 'project-1',
			keysApi: {} as never
		},
		isCompact: false,
		onPublished,
		...props
	}
	// As the panel does: what a publish answers is the state shown next.
	function Host() {
		const [shown, setShown] = useState(all.publishState)
		return (
			<PublishStatus
				{...all}
				publishState={shown}
				onPublished={(next) => {
					onPublished(next)
					setShown(next)
				}}
			/>
		)
	}
	const view = render(
		<Provider store={createStore()}>
			<Host />
		</Provider>
	)
	return { ...view, onPublished, text: view.container.textContent ?? '' }
}
const button = (name: string) => screen.queryByRole('button', { name })
const embed = () => screen.queryByTestId('embed')

beforeEach(() => {
	Object.assign(scene, {
		state: 'live',
		changes: [],
		savesArePrivate: true,
		hasUnsavedChanges: false,
		versionDate: null
	})
})

describe('the status', () => {
	it('of a draft leads to a first publish', () => {
		const { text } = renderStatus({ state: 'draft' })

		expect(screen.getByRole('status').textContent).toBe('Draft')
		expect(text).toContain('Not on the web yet.')
		expect(button('Publish')).toBeEnabled()
		expect(embed()).toBeNull()
	})

	it('of a current live scene leads to its embed code', () => {
		const { text } = renderStatus({ state: 'live' })

		expect(screen.getByRole('status').textContent).toBe('Live')
		expect(text).toContain(WHEN)
		expect(text).toContain('Visitors see this version.')
		expect(embed()?.dataset.variant).toBe('default')
		expect(button('Publish changes')).toBeNull()
	})

	it('of a changed scene names what waits and since when, and publishing leads', () => {
		scene.changes = ['Camera', 'Hotspots']
		const { text } = renderStatus({ state: 'changed' })

		expect(screen.getByRole('status').textContent).toBe('Unpublished changes')
		expect(text).toContain('Camera, Hotspots')
		expect(text).toContain(`Visitors still see the version from ${WHEN}.`)
		expect(button('Publish changes')).toBeEnabled()
		expect(embed()?.dataset.variant).toBe('outline')
	})

	it('dates the version by what visitors have, which a later save may have changed', () => {
		scene.versionDate = '2026-12-22T09:12:00.000Z'
		const { text } = renderStatus({ state: 'changed' })

		expect(text).toContain(
			`Visitors still see the version from ${formatShortDateTime(scene.versionDate)}.`
		)
	})

	it('says when nothing can tell if the model changed', () => {
		const { text } = renderStatus({ state: 'unsure' })

		expect(screen.getByRole('status').textContent).toBe('Live')
		expect(text).toContain("We can't tell if the model changed.")
		expect(button('Publish changes')).toBeEnabled()
	})
})

/*
  With the server's setting off, settings go live as they are saved and only
  the model waits, so the panel may not promise that visitors keep a version.
*/
describe('while a save goes live by itself', () => {
	beforeEach(() => {
		scene.savesArePrivate = false
	})

	it('speaks of the model only', () => {
		scene.changes = ['Model']
		const { text } = renderStatus({ state: 'changed' })

		expect(text).toContain(`Visitors still see the model from ${WHEN}.`)
	})

	it('says of an unsaved edit that saving puts it live', () => {
		scene.hasUnsavedChanges = true
		const { text } = renderStatus({ state: 'live' })

		expect(text).toContain('Your changes go live when you save.')
		expect(text).not.toContain('Visitors see this version.')
	})
})

describe('publishing', () => {
	it('asks before a first publish, and closes as it starts', async () => {
		const run = vi.fn(() => new Promise<void>(() => {}))
		renderStatus({ state: 'draft', publish: { publish: run } })

		fireEvent.click(button('Publish')!)
		const dialog = await screen.findByRole('alertdialog', {
			name: 'Publish this scene?'
		})
		expect(dialog.textContent).toContain(
			"Next you get its embed code. Vectreal doesn't list it anywhere."
		)
		expect(run).not.toHaveBeenCalled()

		fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
		await waitFor(() => expect(run).toHaveBeenCalledOnce())
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
	})

	it('publishes changes at once', async () => {
		const run = vi.fn(async () => undefined)
		renderStatus({ state: 'changed', publish: { publish: run } })

		await act(async () => fireEvent.click(button('Publish changes')!))
		expect(run).toHaveBeenCalledOnce()
		expect(screen.queryByRole('alertdialog')).toBeNull()
	})

	it('shows what it answers, and moves focus to the action that follows', async () => {
		const { onPublished } = renderStatus({
			state: 'live',
			publishState: DRAFT,
			publish: { publish: async () => PUBLISHED }
		})

		fireEvent.click(button('Publish')!)
		fireEvent.click(
			within(await screen.findByRole('alertdialog')).getByRole('button', {
				name: 'Publish'
			})
		)

		await waitFor(() => expect(onPublished).toHaveBeenCalledWith(PUBLISHED))
		await waitFor(() => expect(document.activeElement).toBe(embed()))
	})

	it('keeps an answer for another scene to itself', async () => {
		const { onPublished } = renderStatus({
			state: 'changed',
			publish: { publish: async () => ({ ...PUBLISHED, sceneId: 'scene-2' }) }
		})

		await act(async () => fireEvent.click(button('Publish changes')!))
		expect(onPublished).not.toHaveBeenCalled()
	})

	it('is off while a publish runs, and the code can still be copied', () => {
		const { container } = renderStatus({
			state: 'changed',
			publish: { isPublishing: true, error: 'Old failure' },
			progress: <span>Uploading</span>
		})

		expect(button('Publish changes')).toBeDisabled()
		expect(container.textContent).toContain('Uploading')
		expect(container.textContent).not.toContain('Old failure')
		expect(embed()).toBeEnabled()
	})

	it('is off with the reason while it cannot start', () => {
		scene.hasUnsavedChanges = true
		const { text } = renderStatus({
			state: 'changed',
			disabledReason: 'Saving. Publish once the save finishes.'
		})

		expect(button('Publish changes')).toBeDisabled()
		expect(text).toContain('Saving. Publish once the save finishes.')
		expect(text).not.toContain('Saves your latest changes first.')
	})

	// An edit made meanwhile is not in the publish that runs.
	it('does not promise to save an edit made while it runs', () => {
		scene.hasUnsavedChanges = true
		const { text } = renderStatus({
			state: 'changed',
			publish: { isPublishing: true },
			progress: <span>Uploading</span>
		})

		expect(text).toContain('Publishing. You can keep editing.')
		expect(text).not.toContain('Saves your latest changes first.')
	})

	it('tries a failed first publish again without asking twice', async () => {
		const run = vi.fn(async () => undefined)
		renderStatus({
			state: 'draft',
			publish: { retry: run, error: 'Publishing failed.' }
		})

		await act(async () => fireEvent.click(button('Try again')!))
		expect(run).toHaveBeenCalledOnce()
		expect(screen.queryByRole('alertdialog')).toBeNull()
	})

	it('says that it saves first', () => {
		scene.hasUnsavedChanges = true
		expect(renderStatus({ state: 'changed' }).text).toContain(
			'Saves your latest changes first.'
		)
	})

	// Even with nothing waiting: a publish that only rebuilds the file can fail.
	it.each(['changed', 'live'] as const)(
		'can be tried again after a failure (%s)',
		async (state) => {
			const run = vi.fn(async () => undefined)
			renderStatus({
				state,
				publish: { retry: run, error: 'Publishing failed.' }
			})

			expect(screen.getByRole('alert').textContent).toBe('Publishing failed.')
			await act(async () => fireEvent.click(button('Try again')!))
			expect(run).toHaveBeenCalledOnce()
		}
	)

	it('is not offered to a role that may not, which can still copy', () => {
		const { text } = renderStatus({ state: 'changed', canPublish: false })

		expect(text).toContain(
			"Your role can't publish this scene. Ask an owner or admin."
		)
		expect(button('Publish changes')).toBeNull()
		expect(embed()?.dataset.variant).toBe('default')
	})
})

it('keeps the status and a waiting publish over an open setting, not the code', () => {
	renderStatus({ state: 'changed', isCompact: true })

	expect(screen.getByRole('status').textContent).toBe('Unpublished changes')
	expect(button('Publish changes')).not.toBeNull()
	expect(embed()).toBeNull()
})
