// @vitest-environment jsdom
/**
 * The publish panel's way to save, signed out.
 *
 * The panel is on screen while a dropped file still parses, and signed out its
 * Save is a sign-in button. Pressed with nothing loaded, it tried to keep an
 * empty scene as a draft and failed with a toast. It reads the same rule as the
 * header's Save, so the two agree about a stage with no model on it.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { getDefaultStore } from 'jotai'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	litVisitorControlAtom,
	publishViewOpenAtom
} from '../../../../lib/stores/publisher-config-store'
import { savePanelAtom } from '../../../../lib/stores/save-progress-store'
import { optimizationRuntimeAtom } from '../../../../lib/stores/scene-optimization-store'
import PublishSidebarContent from './publish-sidebar-content'
import { PublishSidebarProvider } from './publish-sidebar-context'
import { buildPublishSidebarViewModel } from './publish-sidebar-view-model'

import type { SaveAvailabilityState } from '../../../../lib/domain/scene'
import type { ReactNode } from 'react'

const { probe } = vi.hoisted(() => ({
	probe: (name: string) => () => <div data-testid={name} />
}))

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ optimizer: { report: null } })
}))
vi.mock('../../../../hooks/use-publisher-save-action', () => ({
	usePublisherSaveAction: () => ({ handleSaveScene: vi.fn() })
}))
vi.mock('./sections/delivery-summary', () => ({
	DeliverySummary: ({
		modelBytes,
		liveBytes
	}: {
		modelBytes?: null | number
		liveBytes?: null | number
	}) => (
		<div
			data-testid="delivery"
			data-model-bytes={String(modelBytes ?? null)}
			data-live-bytes={String(liveBytes ?? null)}
		/>
	)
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
vi.mock('./keep-original-toggle', () => ({
	KeepOriginalToggle: probe('keep-original')
}))
vi.mock('./sections/publish-action', () => ({
	PublishAction: ({
		statusAction,
		progress
	}: {
		statusAction?: ReactNode
		progress?: ReactNode
	}) => (
		<div data-testid="publish-action">
			{statusAction}
			<div data-testid="publish-note">{progress}</div>
		</div>
	)
}))
vi.mock('./sections/publish-options', () => ({
	PublishOptions: ({ keysApi }: { keysApi: unknown }) => (
		<div
			data-testid="publish"
			data-shared-keys={String(keysApi === keys.api)}
		/>
	)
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
vi.mock('../../../embed/live-embed-section', () => ({
	LiveEmbedSection: ({
		sceneId,
		keysApi
	}: {
		sceneId: string
		keysApi: unknown
	}) => (
		<div
			data-testid="live-embed"
			data-scene-id={sceneId}
			data-shared-keys={String(keysApi === keys.api)}
		/>
	)
}))
vi.mock('./sections/opening-view-setting', () => ({
	OpeningViewSetting: probe('opening-view')
}))

function renderSignedOut(saveAvailability: SaveAvailabilityState) {
	render(
		<PublishSidebarProvider
			value={{
				saveSceneSettings: vi.fn(),
				publish: { publish: vi.fn(), isPublishing: false, error: null },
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

function renderSignedIn(
	sceneId?: string,
	{ projectId, publishedAt }: { projectId?: string; publishedAt?: string } = {}
) {
	render(
		<PublishSidebarProvider
			value={{
				sceneId,
				projectId,
				saveSceneSettings: vi.fn(),
				publish: { publish: vi.fn(), isPublishing: false, error: null },
				saveAvailability: { canSave: true, reason: 'ready' },
				onOpenOptimizationDrawer: vi.fn(),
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

/*
  Once the scene is live, taking its embed code away is the next step, so
  the root leads with it, above the model preparation.
*/
describe('the live embed', () => {
	const LIVE = { projectId: 'project-1', publishedAt: '2026-12-01T10:00:00Z' }

	it('leads the root of a live scene, above the delivery summary', () => {
		renderSignedIn('scene-1', LIVE)

		const live = screen.getByTestId('live-embed')
		expect(live.getAttribute('data-scene-id')).toBe('scene-1')
		expect(
			live.compareDocumentPosition(screen.getByTestId('delivery')) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
	})

	it('reads the keys once, for the block and Publish settings alike', async () => {
		keys.calls.length = 0
		renderSignedIn('scene-1', LIVE)

		expect(
			screen.getByTestId('live-embed').getAttribute('data-shared-keys')
		).toBe('true')
		fireEvent.click(screen.getByRole('button', { name: /Publish settings/ }))
		expect(
			(await screen.findByTestId('publish')).getAttribute('data-shared-keys')
		).toBe('true')
		// One reader, the sidebar, with one set of arguments on every render.
		expect(new Set(keys.calls.map((call) => JSON.stringify(call)))).toEqual(
			new Set([JSON.stringify({ projectId: 'project-1', enabled: true })])
		)
	})

	it('is not there, and reads nothing, before a first publish', () => {
		keys.calls.length = 0
		renderSignedIn('scene-1', { projectId: 'project-1' })

		expect(screen.queryByTestId('live-embed')).toBeNull()
		expect(keys.calls.every((call) => !call.enabled)).toBe(true)
	})
})

/*
  The primary action sits below the scrolling column, so it stays in view
  however long the view above it grows. It used to be the last thing in the
  Publish view.
*/
describe('the footer', () => {
	const scrollingColumn = () =>
		screen.getByTestId('delivery').closest('.overflow-y-auto')

	it('holds the publish action of a saved scene, outside the scrolling column', () => {
		renderSignedIn('scene-1')

		const action = screen.getByTestId('publish-action')
		expect(scrollingColumn()?.contains(action)).toBe(false)
		expect(screen.queryByRole('button', { name: 'Save Scene' })).toBeNull()
	})

	it('asks for a first save before anything can be published', () => {
		renderSignedIn()

		const save = screen.getByRole('button', { name: 'Save Scene' })
		expect(scrollingColumn()?.contains(save)).toBe(false)
		expect(screen.queryByTestId('publish-action')).toBeNull()
		expect(
			screen.queryByRole('button', { name: /Publish settings/ })
		).toBeNull()
	})

	it('keeps sign-in out of the scrolling column too', () => {
		const signIn = renderSignedOut({ canSave: true, reason: 'ready' })

		expect(scrollingColumn()?.contains(signIn)).toBe(false)
	})

	/*
	  While this panel is open the floating save progress stands down, so the
	  footer's note line shows the run.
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

		it("shows the run in the publish action's note line", () => {
			startRun()
			renderSignedIn('scene-1')

			const note = screen.getByTestId('publish-note')
			expect(note.querySelector('[role="progressbar"]')).not.toBeNull()
			expect(note.querySelector('[role="note"]')).toBeNull()
		})

		it('shows a first save under the Save button', () => {
			startRun()
			renderSignedIn()

			const save = screen.getByRole('button', { name: 'Save Scene' })
			expect(
				save.parentElement?.querySelector('[role="progressbar"]')
			).not.toBeNull()
		})

		it('says a reached limit in the note line, for the publish it stopped', () => {
			act(() =>
				getDefaultStore().set(savePanelAtom, {
					status: 'failed',
					message: 'Storage limit reached for your plan.',
					files: [],
					publish: { steps: [] },
					limit: {
						title: 'Storage limit reached',
						body: 'Free includes 500 MB of storage.',
						upgrade: null,
						limitKey: 'storage_bytes_total',
						plan: 'free'
					}
				} as never)
			)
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

		it('keeps an old limit out of a publish that is running', () => {
			act(() =>
				getDefaultStore().set(savePanelAtom, {
					...structuredClone(run),
					limit: {
						title: 'Storage limit reached',
						body: 'Free includes 500 MB of storage.',
						upgrade: null,
						limitKey: 'storage_bytes_total',
						plan: 'free'
					}
				} as never)
			)
			renderSignedIn('scene-1')

			expect(
				screen.getByTestId('publish-note').querySelector('[role="note"]')
			).toBeNull()
		})

		it('leaves the note line alone with no run', () => {
			renderSignedIn('scene-1')

			expect(screen.getByTestId('publish-note').childElementCount).toBe(0)
		})
	})
})

/*
  Beside a live size the Delivery block's next publish is the measured
  projection only: before one lands that is nothing, not the published file
  the resolved size falls back to.
*/
describe('the delivery figures', () => {
	it('hands Delivery the live size and no next publish before one is measured', () => {
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: null,
			latestSceneStats: {
				currentSceneBytes: 2000,
				publishedIsCurrent: null
			} as never
		}))

		render(
			<PublishSidebarProvider
				value={{
					saveSceneSettings: vi.fn(),
					publish: { publish: vi.fn(), isPublishing: false, error: null },
					saveAvailability: { canSave: true, reason: 'ready' },
					onOpenOptimizationDrawer: vi.fn(),
					viewModel: buildPublishSidebarViewModel({
						resolvedMetrics: {
							sceneBytes: { initial: 9000, current: 2000 }
						} as never
					})
				}}
			>
				<PublishSidebarContent />
			</PublishSidebarProvider>
		)

		const delivery = screen.getByTestId('delivery')
		expect(Number(delivery.dataset.liveBytes)).toBeGreaterThanOrEqual(2000)
		expect(delivery.dataset.modelBytes).toBe('null')
	})
})

/*
  Moritz, 29 Nov: the root prepares the model, and everything about the
  published scene opens from the footer island, not from a row in the list.
*/
describe('the Publish view', () => {
	const settingsLink = () =>
		screen.queryByRole('button', { name: /Publish settings/ })

	it('is not a row on the root, which keeps model preparation only', () => {
		renderSignedIn('scene-1')

		expect(screen.getByRole('button', { name: /Download/ })).not.toBeNull()
		const rows = [...document.querySelectorAll('[data-drill-down-trigger]')]
		expect(
			rows.map((row) => row.getAttribute('data-drill-down-trigger'))
		).toEqual(['download'])
		expect(screen.queryByTestId('publish')).toBeNull()
	})

	it('opens from the island, with focus on its way back', async () => {
		renderSignedIn('scene-1')

		expect(settingsLink()!.classList.contains('invisible')).toBe(false)
		fireEvent.click(settingsLink()!)

		expect(await screen.findByTestId('publish')).not.toBeNull()
		// Named for screen readers, though only the items show as headings.
		expect(
			screen.getByRole('heading', { name: 'Publish settings' })
		).not.toBeNull()
		// The back link is the way out, and visibly holds focus. The island's
		// link hides while the view is open, but keeps its place, so the
		// footer's height and layout do not change under the author.
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Back to Scene Info & Publish' })
		)
		expect(settingsLink()!.classList.contains('invisible')).toBe(true)
	})

	it('tells the canvas while it is open, and leaves nothing lit once the panel goes', async () => {
		const store = getDefaultStore()
		renderSignedIn('scene-1')
		expect(store.get(publishViewOpenAtom)).toBe(false)

		fireEvent.click(settingsLink()!)
		await screen.findByTestId('publish')
		expect(store.get(publishViewOpenAtom)).toBe(true)

		fireEvent.click(
			screen.getByRole('button', { name: 'Back to Scene Info & Publish' })
		)
		await screen.findByTestId('delivery')
		expect(store.get(publishViewOpenAtom)).toBe(false)

		fireEvent.click(settingsLink()!)
		await screen.findByTestId('publish')
		store.set(litVisitorControlAtom, 'info')
		cleanup()
		expect(store.get(publishViewOpenAtom)).toBe(false)
		expect(store.get(litVisitorControlAtom)).toBeNull()
	})

	it("leaves the canvas as it is in the phone's sheet, which covers it", async () => {
		const store = getDefaultStore()
		sheet.coversCanvas = true
		try {
			renderSignedIn('scene-1')
			fireEvent.click(settingsLink()!)
			await screen.findByTestId('publish')
			expect(store.get(publishViewOpenAtom)).toBe(false)
		} finally {
			sheet.coversCanvas = false
			cleanup()
		}
	})

	it('hands focus back to the island link on the way out', async () => {
		renderSignedIn('scene-1')
		fireEvent.click(settingsLink()!)
		await screen.findByTestId('publish')

		fireEvent.click(
			screen.getByRole('button', { name: 'Back to Scene Info & Publish' })
		)

		await screen.findByTestId('delivery')
		expect(document.activeElement).toBe(settingsLink())
	})

	it('opens at the first level from another view, so back leads to the root', async () => {
		renderSignedIn('scene-1')
		fireEvent.click(screen.getByRole('button', { name: /Download/ }))
		await screen.findByTestId('download')
		// Only the Publish view's own back link replaces it.
		expect(settingsLink()).not.toBeNull()

		fireEvent.click(settingsLink()!)

		await screen.findByTestId('publish')
		expect(
			screen.getByRole('button', { name: 'Back to Scene Info & Publish' })
		).not.toBeNull()
	})
})
