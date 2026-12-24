// @vitest-environment jsdom
/**
 * The publish panel's way to save, signed out.
 *
 * The panel is on screen while a dropped file still parses, and signed out its
 * Save is a sign-in button. Pressed with nothing loaded, it tried to keep an
 * empty scene as a draft and failed with a toast. It reads the same rule as the
 * header's Save, so the two agree about a stage with no model on it.
 */
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react'
import { getDefaultStore } from 'jotai'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	litVisitorControlAtom,
	processAtom,
	publishViewOpenAtom
} from '../../../../lib/stores/publisher-config-store'
import { savePanelAtom } from '../../../../lib/stores/save-progress-store'
import {
	optimizationAtom,
	optimizationRuntimeAtom
} from '../../../../lib/stores/scene-optimization-store'
import PublishSidebarContent from './publish-sidebar-content'
import { PublishSidebarProvider } from './publish-sidebar-context'
import { buildPublishSidebarViewModel } from './publish-sidebar-view-model'

import type { ScenePublishRights } from '../../../../lib/domain/dashboard/scene-detail-capabilities'
import type { SaveAvailabilityState } from '../../../../lib/domain/scene'
import type { useUnpublish as UseUnpublish } from '../../../publishing/use-unpublish'
import type { PublishOptions } from './sections/publish-options'
import type { PublishStatus } from './sections/publish-status'
import type { ComponentProps } from 'react'

const model = vi.hoisted(() => ({ isReady: true }))
const shown = vi.hoisted(() => ({
	status: null as null | ComponentProps<typeof PublishStatus>,
	options: null as null | ComponentProps<typeof PublishOptions>
}))
const { probe } = vi.hoisted(() => ({
	probe: (name: string) => () => <div data-testid={name} />
}))

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ optimizer: { report: null, ...model } })
}))
vi.mock('../../../../hooks/use-publisher-save-action', () => ({
	usePublisherSaveAction: () => ({ handleSaveScene: vi.fn() })
}))
const figures = vi.hoisted(() => ({ visitorBytes: 1_000_000 as null | number }))
vi.mock('../../optimization/use-delivery-figures', () => ({
	useDeliveryFigures: () => figures
}))
vi.mock('../../../upgrade/limit-notice', () => ({
	LimitNotice: ({
		title,
		actionAttempted,
		announce
	}: {
		title: string
		actionAttempted: string
		announce?: boolean
	}) => (
		<div
			role="note"
			data-action-attempted={actionAttempted}
			data-announce={String(Boolean(announce))}
		>
			{title}
		</div>
	)
}))
vi.mock('./sections/publish-status', () => ({
	PublishStatus: (props: ComponentProps<typeof PublishStatus>) => {
		shown.status = props
		return (
			<div data-testid="publish-status">
				<button>Main action</button>
				<div data-testid="publish-note">{props.progress}</div>
			</div>
		)
	}
}))
vi.mock('./sections/publish-options', () => ({
	PublishOptions: (props: ComponentProps<typeof PublishOptions>) => {
		shown.options = props
		return <div data-testid="publish" />
	}
}))
const sheet = vi.hoisted(() => ({ coversCanvas: false }))
vi.mock('../dynamic-sidebar', () => ({
	useSidebarCoversCanvas: () => sheet.coversCanvas
}))
vi.mock('./sections/save-options', () => ({ SaveOptions: probe('download') }))
const keys = vi.hoisted(() => ({
	calls: [] as { projectId?: string; enabled: boolean }[],
	api: { hasAnswer: true }
}))
vi.mock('../../../embed/use-embed-api-keys', () => ({
	useEmbedApiKeys: (params: { projectId?: string; enabled: boolean }) => {
		keys.calls.push(params)
		return keys.api
	}
}))
const unpublish = vi.hoisted(() => ({
	params: null as null | Parameters<typeof UseUnpublish>[0]
}))
vi.mock('../../../publishing/use-unpublish', () => ({
	useUnpublish: (params: Parameters<typeof UseUnpublish>[0]) => {
		unpublish.params = params
		return { dialog: <div data-testid="unpublish-dialog" /> }
	}
}))
vi.mock('./sections/opening-view-setting', () => ({
	OpeningViewSetting: probe('opening-view')
}))

function renderSignedOut(saveAvailability: SaveAvailabilityState) {
	render(
		<PublishSidebarProvider
			value={{
				saveSceneSettings: vi.fn(),
				publish: {
					publish: vi.fn(),
					retry: vi.fn(),
					clearError: vi.fn(),
					isPublishing: false,
					error: null
				},
				publishRights: null,
				saveAvailability,
				onOpenOptimizationDrawer: vi.fn(),
				viewModel: buildPublishSidebarViewModel({})
			}}
		>
			<PublishSidebarContent />
		</PublishSidebarProvider>
	)
	return screen.getByRole('button', { name: 'Sign In or Sign Up to Save' })
}

describe('the publish panel, signed out', () => {
	it('offers no sign-in to save while nothing is on the stage', () => {
		expect(
			renderSignedOut({ canSave: false, reason: 'no-model' })
		).toBeDisabled()
	})

	it('offers it once there is a model to keep', () => {
		expect(renderSignedOut({ canSave: false, reason: 'no-user' })).toBeEnabled()
	})
})

const LIVE = { projectId: 'project-1', publishedAt: '2026-12-01T10:00:00Z' }
const ALL: ScenePublishRights = { canPublish: true, canUnpublish: true }

function renderSignedIn(
	sceneId?: string,
	{
		projectId,
		publishedAt,
		publishRights = ALL,
		publish = vi.fn(async () => undefined),
		onOpenOptimizationDrawer = vi.fn()
	}: {
		projectId?: string
		publishedAt?: string
		publishRights?: ScenePublishRights | null
		publish?: ComponentProps<typeof PublishStatus>['publish']['publish']
		onOpenOptimizationDrawer?: () => void
	} = {}
) {
	render(
		<PublishSidebarProvider
			value={{
				sceneId,
				projectId,
				saveSceneSettings: vi.fn(),
				publish: {
					publish,
					retry: vi.fn(),
					clearError,
					isPublishing: false,
					error: null
				},
				publishRights,
				saveAvailability: { canSave: true, reason: 'ready' },
				onOpenOptimizationDrawer,
				viewModel: buildPublishSidebarViewModel({
					userId: 'user-1',
					sceneId,
					publishedAt
				})
			}}
		>
			<PublishSidebarContent />
		</PublishSidebarProvider>
	)
}

const clearError = vi.fn()
const row = (name: RegExp) => screen.queryByRole('button', { name })
const openSettings = async () => {
	fireEvent.click(row(/^Publish settings/)!)
	await screen.findByTestId('publish')
}
const back = () =>
	fireEvent.click(
		screen.getByRole('button', { name: 'Back to Scene Info & Publish' })
	)

/*
  Above the scrolling column, so it stays in view however long the view under
  it grows.
*/
describe('the status and its action', () => {
	const list = () => row(/^Optimize/)?.closest('.overflow-y-auto')

	it('stays in place while the list below scrolls', () => {
		renderSignedIn('scene-1')

		const status = screen.getByTestId('publish-status')
		expect(list()).toBeTruthy()
		expect(list()!.contains(status)).toBe(false)
		expect(
			status.compareDocumentPosition(list()!) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
	})

	it('asks for a first save before anything can be published', () => {
		renderSignedIn()

		const save = screen.getByRole('button', { name: 'Save Scene' })
		expect(list()!.contains(save)).toBe(false)
		expect(screen.queryByTestId('publish-status')).toBeNull()
		expect(row(/^Publish settings/)).toBeNull()
		expect(row(/^Opening view/)).toBeNull()
	})

	it('keeps sign-in out of the scrolling column too', () => {
		const signIn = renderSignedOut({ canSave: true, reason: 'ready' })

		expect(list()!.contains(signIn)).toBe(false)
	})

	it('gives a live scene its code, with keys read once for it and Publish settings', async () => {
		keys.calls.length = 0
		renderSignedIn('scene-1', LIVE)

		expect(shown.status?.embed).toEqual({
			sceneId: 'scene-1',
			projectId: 'project-1',
			keysApi: keys.api
		})
		await openSettings()
		expect(shown.options?.keysApi).toBe(keys.api)
		// One reader, the sidebar, with one set of arguments on every render.
		expect(new Set(keys.calls.map((call) => JSON.stringify(call)))).toEqual(
			new Set([JSON.stringify({ projectId: 'project-1', enabled: true })])
		)
	})

	it('has no code, and reads nothing, before a first publish', () => {
		keys.calls.length = 0
		renderSignedIn('scene-1', { projectId: 'project-1' })

		expect(shown.status?.embed).toBeNull()
		expect(keys.calls.every((call) => !call.enabled)).toBe(true)
	})

	it('hands on what the role may do, and trusts the server before it is known', () => {
		renderSignedIn('scene-1', {
			publishRights: { canPublish: false, canUnpublish: false }
		})
		expect(shown.status?.canPublish).toBe(false)
		cleanup()

		renderSignedIn('scene-1', { publishRights: null })
		expect(shown.status?.canPublish).toBe(true)
	})

	it('says why publishing cannot start', () => {
		const store = getDefaultStore()
		renderSignedIn('scene-1')
		expect(shown.status?.disabledReason).toBeUndefined()

		const { derivedMaterials } = store.get(optimizationAtom)
		act(() =>
			store.set(optimizationAtom, (prev) => ({
				...prev,
				derivedMaterials: { Fabric: { roughness: 0.2 } } as never
			}))
		)
		expect(shown.status?.disabledReason).toMatch(/model is updating/)
		act(() =>
			store.set(optimizationAtom, (prev) => ({ ...prev, derivedMaterials }))
		)
		cleanup()

		model.isReady = false
		renderSignedIn('scene-1')
		expect(shown.status?.disabledReason).toMatch(/not ready/)
		model.isReady = true
	})

	it('is in its short form over an open view', async () => {
		renderSignedIn('scene-1')
		expect(shown.status?.isCompact).toBe(false)

		await openSettings()
		expect(shown.status?.isCompact).toBe(true)
	})

	/*
	  While this panel is open the floating save progress stands down, so the
	  run shows here.
	*/
	describe('during a save or publish', () => {
		const run = {
			status: 'uploading',
			message: null,
			files: [
				{
					key: 'scene.glb',
					group: 'model',
					name: 'scene.glb',
					bytes: 1000,
					sent: 500,
					previewUrl: null,
					state: 'uploading'
				}
			]
		} as const
		const startRun = () =>
			getDefaultStore().set(savePanelAtom, structuredClone(run) as never)
		afterEach(() => act(() => getDefaultStore().set(savePanelAtom, null)))

		it('shows the run, and that a save holds publishing up', () => {
			startRun()
			renderSignedIn('scene-1')

			const note = screen.getByTestId('publish-note')
			expect(note.querySelector('[role="progressbar"]')).not.toBeNull()
			expect(note.querySelector('[role="note"]')).toBeNull()
			expect(shown.status?.disabledReason).toMatch(/^Saving/)
		})

		it('shows a first save under the Save button', () => {
			startRun()
			renderSignedIn()

			const save = screen.getByRole('button', { name: 'Save Scene' })
			expect(
				save.parentElement?.querySelector('[role="progressbar"]')
			).not.toBeNull()
		})

		const LIMIT = {
			title: 'Storage limit reached',
			body: 'Free includes 500 MB of storage.',
			upgrade: null,
			limitKey: 'storage_bytes_total',
			plan: 'free'
		}
		const fail = (state: object) =>
			act(() =>
				getDefaultStore().set(savePanelAtom, {
					status: 'failed',
					message: 'Refused.',
					files: [],
					...state
				} as never)
			)

		it('says a reached limit, for the publish it stopped', () => {
			fail({ publish: { steps: [] }, limit: LIMIT })
			renderSignedIn('scene-1')

			const notice = screen
				.getByTestId('publish-note')
				.querySelector('[role="note"]')
			expect(notice?.textContent).toBe('Storage limit reached')
			expect(notice?.getAttribute('data-action-attempted')).toBe(
				'scene_publish'
			)
			expect(notice?.getAttribute('data-announce')).toBe('true')
		})

		it('turns publishing off while a payment is due, until the author comes back', () => {
			fail({
				publish: { steps: [] },
				limit: { ...LIMIT, title: 'Payment required', limitKey: null }
			})
			renderSignedIn('scene-1')
			expect(shown.status?.disabledReason).toBe(LIMIT.body)

			fireEvent.focus(window)
			expect(shown.status?.disabledReason).toBeUndefined()
			// The click that brings focus back may be on its button.
			expect(screen.getByRole('note').textContent).toBe('Payment required')
		})

		// Freeing room lifts it, and the page is not told.
		it('leaves publishing on at a reached limit', () => {
			fail({ publish: { steps: [] }, limit: LIMIT })
			renderSignedIn('scene-1')
			expect(shown.status?.disabledReason).toBeUndefined()
		})

		it('leaves a failed publish to the status, and shows a failed save', () => {
			fail({ publish: { steps: [] } })
			renderSignedIn('scene-1')
			expect(shown.status?.progress).toBeUndefined()
			cleanup()

			fail({})
			renderSignedIn('scene-1')
			expect(shown.status?.progress).toBeDefined()
		})

		it('keeps an old limit out of a publish that is running', () => {
			act(() =>
				getDefaultStore().set(savePanelAtom, {
					...structuredClone(run),
					limit: LIMIT
				} as never)
			)
			renderSignedIn('scene-1')

			expect(
				screen.getByTestId('publish-note').querySelector('[role="note"]')
			).toBeNull()
		})
	})
})

describe('the list', () => {
	it('leads to everything else, in order', () => {
		renderSignedIn('scene-1')

		expect(
			[...document.querySelectorAll('.overflow-y-auto button')].map(
				(button) => button.textContent
			)
		).toEqual([
			'Optimize, 1.0 MB',
			'Opening view',
			'Publish settings',
			'Download'
		])
	})

	it('opens the optimization drawer from Optimize', () => {
		const onOpenOptimizationDrawer = vi.fn()
		renderSignedIn('scene-1', { onOpenOptimizationDrawer })

		fireEvent.click(row(/^Optimize/)!)
		expect(onOpenOptimizationDrawer).toHaveBeenCalledOnce()
	})

	it('marks a slow scene', () => {
		figures.visitorBytes = 80_000_000
		renderSignedIn('scene-1')
		expect(row(/slow to load/)).not.toBeNull()
		figures.visitorBytes = 1_000_000
	})
})

describe('Publish settings', () => {
	it('opens with focus on its way back, and hands it to the row again', async () => {
		renderSignedIn('scene-1')
		await openSettings()

		// Named for screen readers, though only the items show as headings.
		expect(
			screen.getByRole('heading', { name: 'Publish settings' })
		).not.toBeNull()
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Back to Scene Info & Publish' })
		)

		back()
		await waitFor(() =>
			expect(document.activeElement).toBe(row(/^Publish settings/))
		)
	})

	it('tells the canvas while it is open, and leaves nothing lit once the panel goes', async () => {
		const store = getDefaultStore()
		renderSignedIn('scene-1')
		expect(store.get(publishViewOpenAtom)).toBe(false)

		await openSettings()
		expect(store.get(publishViewOpenAtom)).toBe(true)

		back()
		await waitFor(() => expect(row(/^Publish settings/)).not.toBeNull())
		expect(store.get(publishViewOpenAtom)).toBe(false)

		await openSettings()
		store.set(litVisitorControlAtom, 'info')
		cleanup()
		expect(store.get(publishViewOpenAtom)).toBe(false)
		expect(store.get(litVisitorControlAtom)).toBeNull()
	})

	it("leaves the canvas as it is in the phone's sheet, which covers it", async () => {
		sheet.coversCanvas = true
		try {
			renderSignedIn('scene-1')
			await openSettings()
			expect(getDefaultStore().get(publishViewOpenAtom)).toBe(false)
		} finally {
			sheet.coversCanvas = false
			cleanup()
		}
	})

	it('builds the file again on purpose, and shows the answer', async () => {
		const publishedAt = '2026-12-24T10:00:00Z'
		const publish = vi.fn(async () => ({
			sceneId: 'scene-1',
			status: 'published' as const,
			publishedAt,
			publishedAssetId: 'asset-2',
			publishedAssetSizeBytes: 1
		}))
		renderSignedIn('scene-1', { ...LIVE, publish })
		await openSettings()

		await act(async () => shown.options?.publication?.onPublishAgain())
		expect(publish).toHaveBeenCalledWith({ rebuild: true })
		expect(shown.status?.publishState.publishedAt).toBe(publishedAt)
	})

	/*
	  Unpublishing deletes the file and what visitors saw, so what the page
	  remembers of both goes, or a draft would read as having changes waiting.
	*/
	it.each([
		// What a publish shipped is gone; what a pass measured is its own.
		['a publish', { geometryCodec: 'draco' }, null],
		['a pass', null, 5]
	])(
		'forgets the published file and what visitors saw once unpublished, with a size from %s',
		async (_, publishedEncoding, sizeAfter) => {
			const store = getDefaultStore()
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				optimizedSceneBytes: 5,
				publishedEncoding: publishedEncoding as never,
				latestSceneStats: {
					sceneId: 'scene-1',
					currentSceneBytes: 2000,
					publishedIsCurrent: true,
					live: { name: 'Old' }
				} as never
			}))
			renderSignedIn('scene-1', LIVE)
			await openSettings()

			act(() =>
				unpublish.params?.onUnpublished({
					sceneId: 'scene-1',
					status: 'draft',
					publishedAt: null,
					publishedAssetId: null,
					publishedAssetSizeBytes: null
				})
			)
			expect(shown.status?.publishState.status).toBe('draft')
			// A failure to publish spoke of the live scene.
			expect(clearError).toHaveBeenCalled()
			expect(shown.status?.embed).toBeNull()
			expect(shown.options?.publication).toBeNull()
			// Outlives the section that asked, to hear the answer.
			expect(screen.getByTestId('unpublish-dialog')).not.toBeNull()
			expect(unpublish.params?.nextFocus()?.textContent).toBe('Main action')
			expect(store.get(optimizationRuntimeAtom)).toMatchObject({
				optimizedSceneBytes: sizeAfter,
				publishedEncoding: null,
				latestSceneStats: {
					currentSceneBytes: null,
					publishedIsCurrent: null,
					live: null
				}
			})
		}
	)

	it('knows that Publish again would take unsaved edits along', async () => {
		const store = getDefaultStore()
		renderSignedIn('scene-1', LIVE)
		await openSettings()
		expect(shown.options?.publication?.hasChanges).toBe(false)

		act(() =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		)
		expect(shown.options?.publication?.hasChanges).toBe(true)
		act(() =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: false }))
		)
	})

	it('has no Publication for a draft, or for a role that may do neither', async () => {
		renderSignedIn('scene-1', { projectId: 'project-1' })
		await openSettings()
		expect(shown.options?.publication).toBeNull()
		cleanup()

		renderSignedIn('scene-1', {
			...LIVE,
			publishRights: { canPublish: false, canUnpublish: false }
		})
		await openSettings()
		expect(shown.options?.publication).toBeNull()
	})
})
