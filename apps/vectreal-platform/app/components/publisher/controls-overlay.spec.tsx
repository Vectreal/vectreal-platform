// @vitest-environment jsdom
/**
 * What the publisher shell puts on screen, by state.
 *
 * An empty publisher used to be a separate page under the site nav, swapped
 * for the editor when a file arrived. It is the editor now: the header is
 * always there, and the controls that act on a scene arrive with the scene.
 *
 * Every child is a probe, so this reads the shell's own decisions and nothing
 * the children decide for themselves.
 */
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { getDefaultStore } from 'jotai'
import { createRoutesStub } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { processAtom } from '../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../lib/stores/scene-optimization-store'
import { lookThroughAtom } from '../../lib/stores/scene-settings-store'
import OverlayControls from './controls-overlay'
import { PUBLISHER_BELOW_TOOL_BAR_RIGHT } from './shell/shell-layout'

import type { PublisherLoaderData } from '../../types/api'
import type { ReactNode } from 'react'

const publishRun = vi.hoisted(() => ({
	args: null as null | { isPublished: boolean },
	publish: vi.fn(),
	retry: vi.fn(),
	clearError: vi.fn(),
	paymentDue: null,
	isPublishing: false,
	error: null as null | string
}))
const { model, viewport, probe, drawerFlow, sizeLabel } = vi.hoisted(() => ({
	model: { status: 'empty' },
	viewport: { isMobile: false },
	sizeLabel: {
		leavesOut: [] as string[],
		environmentBytes: null as null | number,
		liveBytes: null as null | number
	},
	drawerFlow: {
		args: [] as { isOverSizeLimit: boolean }[],
		open: vi.fn()
	},
	probe: (name: string) => () => <div data-testid={name} />
}))

/** What the shell hands the loader when it opens a model by URL. */
const openModel = vi.hoisted(() => vi.fn())

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		status: model.status,
		optimizer: { isPreparing: false, report: null, info: null }
	})
}))
vi.mock('@shared/components/hooks/use-mobile', () => ({
	useIsMobile: () => viewport.isMobile
}))
vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))

vi.mock('./sidebars/tool-sidebar', () => ({
	ToolSidebar: probe('tool-sidebar')
}))
vi.mock('./sidebars/dynamic-sidebar', () => ({
	DynamicSidebar: ({
		open,
		isMobile,
		mobileSheet,
		morph,
		children
	}: {
		open: boolean
		isMobile: boolean
		mobileSheet?: string
		morph?: {
			collapsed: ReactNode
			collapsedClassName: string
			above?: ReactNode
			hidden?: boolean
		}
		children: ReactNode
	}) => (
		<div
			data-testid="publish-sidebar"
			data-open={String(open)}
			data-mobile={String(isMobile)}
			data-mobile-sheet={mobileSheet}
			data-collapsed-hidden={String(Boolean(morph?.hidden))}
			data-collapsed-class={morph?.collapsedClassName}
		>
			{morph?.above}
			<div data-testid="collapsed">{morph?.collapsed}</div>
			{open && children}
		</div>
	)
}))
vi.mock('./sidebars/publish-sidebar/publish-sidebar-content', async () => {
	const { usePublishSidebarContext } =
		await import('./sidebars/publish-sidebar/publish-sidebar-context')
	const PublishSidebarContent = () => {
		const { onOpenOptimizationDrawer, publishRights } =
			usePublishSidebarContext()
		return (
			<div
				data-testid="publish-sidebar-content"
				data-rights={JSON.stringify(publishRights)}
			>
				<button type="button" onClick={onOpenOptimizationDrawer}>
					Optimize
				</button>
			</div>
		)
	}
	return { default: PublishSidebarContent }
})
vi.mock('./optimization/optimization-drawer', () => ({
	default: probe('optimization-drawer')
}))
vi.mock('./shell/empty-stage', () => ({
	EmptyStage: ({
		recentScenes
	}: {
		recentScenes: readonly { id: string }[]
	}) => (
		<div
			data-testid="empty-stage"
			data-recent={recentScenes.map((scene) => scene.id).join(',')}
		/>
	)
}))
vi.mock('./shell/tool-bar', () => ({ ToolBar: probe('tool-bar') }))
vi.mock('./save-progress/save-progress-panel', () => ({
	SaveProgressPanel: ({
		docked,
		onRetryPublish
	}: {
		docked?: boolean
		onRetryPublish?: () => void
	}) => (
		<div data-testid="save-progress" data-docked={String(Boolean(docked))}>
			{onRetryPublish && (
				<button onClick={onRetryPublish}>Retry publish</button>
			)}
		</div>
	)
}))
vi.mock('./shell/publish-card', () => ({
	PUBLISH_MORPH_IDS: { thumbnail: 'publish-thumbnail' },
	PublishPanelThumbnail: () => <div data-testid="panel-thumbnail" />,
	PublishCard: ({
		sceneBytes,
		liveBytes,
		isSceneSizeLoading,
		sizeLeavesOut = []
	}: {
		sceneBytes: null | number
		liveBytes?: null | number
		isSceneSizeLoading: boolean
		sizeLeavesOut?: string[]
	}) => (
		<div
			data-testid="publish-card"
			data-bytes={String(sceneBytes)}
			data-live-bytes={String(liveBytes ?? null)}
			data-loading={String(isSceneSizeLoading)}
			data-leaves-out={sizeLeavesOut.join(',')}
		/>
	)
}))
vi.mock('./shell/publisher-header', () => ({
	PublisherHeader: ({ showSceneControls }: { showSceneControls: boolean }) => (
		<div data-testid="header" data-scene-controls={String(showSceneControls)} />
	)
}))
vi.mock('./shell/publisher-surface-fallback', () => ({
	PublisherSurfaceFallback: probe('fallback')
}))
vi.mock('./sidebars/use-scene-size-initializer', () => ({
	useSceneSizeInitializer: () => undefined
}))
vi.mock(
	'./optimization/use-publish-size-projection',
	async (importOriginal) => ({
		nextPublishModelBytes: (
			await importOriginal<
				typeof import('./optimization/use-publish-size-projection')
			>()
		).nextPublishModelBytes,
		usePublishSizeProjection: () => undefined,
		useLiveDownloadBytes: () => sizeLabel.liveBytes,
		useDownloadExtras: () => ({
			environmentBytes: sizeLabel.environmentBytes,
			sideAssetBytes: 0
		})
	})
)
vi.mock(
	'./sidebars/compose-sidebar/lighting-settings/use-bake-preview',
	() => ({
		useNextPublishFinish: () => null,
		useSizeLeavesOut: () => sizeLabel.leavesOut
	})
)
vi.mock('../../hooks/use-publisher-scene', () => ({
	usePublisherScene: () => ({
		openSceneId: null,
		isRestoringDraft: false,
		uploadFiles: vi.fn(),
		openModel,
		openingSubject: null,
		retrySceneLoad: vi.fn(),
		saveSceneSettings: vi.fn(),
		saveAvailability: { canSave: false, reason: 'no-model' },
		persistPendingSceneDraft: vi.fn()
	})
}))
vi.mock('../../hooks/use-optimization-drawer-flow', () => ({
	useOptimizationDrawerFlow: (args: { isOverSizeLimit: boolean }) => {
		drawerFlow.args.push(args)
		return {
			effectiveSaveAvailability: { canSave: false, reason: 'no-model' },
			isOptimizationDrawerOpen: false,
			handleOptimizationDrawerChange: vi.fn(),
			handleOpenOptimizationDrawer: drawerFlow.open
		}
	}
}))
vi.mock('../../hooks/use-location-change-state', () => ({
	useLocationChangeState: () => ({ hasUnsavedLocationChange: false })
}))
vi.mock('../../hooks/scene-loader/use-first-open-fill', () => ({
	useFirstOpenFill: vi.fn()
}))
vi.mock('./sidebars/publish-sidebar/sections/use-publish-scene', () => ({
	usePublishScene: (args: { isPublished: boolean }) => {
		publishRun.args = args
		return publishRun
	}
}))

const loaderData: PublisherLoaderData = {
	isMobileRequest: false,
	user: null,
	sceneId: null,
	projectId: null,
	currentLocation: null as never,
	sceneManifest: null,
	publishedMeta: null,
	publishRights: null,
	maxSceneBytes: null,
	recentScenes: [
		{
			id: 'scene-1',
			name: 'Chair',
			projectId: 'project-1',
			projectName: 'Shop',
			status: 'draft',
			updatedAt: '2026-09-25T00:00:00.000Z'
		}
	]
}

function renderShell(
	data: PublisherLoaderData = loaderData,
	url = '/publisher'
) {
	const Stub = createRoutesStub([
		{
			path: '/publisher',
			Component: () => (
				<OverlayControls {...data}>
					<div data-testid="viewer" />
				</OverlayControls>
			)
		}
	])
	render(<Stub initialEntries={[url]} />)
}

const SCENE_CHROME = [
	'tool-bar',
	'tool-sidebar',
	'publish-card',
	'publish-sidebar',
	'optimization-drawer'
]

describe('the publisher shell', () => {
	beforeEach(() => {
		model.status = 'empty'
	})

	it('opens on the editor: its header over an empty stage, and no scene controls yet', async () => {
		renderShell()

		const header = await screen.findByTestId('header')
		expect(header.dataset.sceneControls).toBe('false')
		// The loader's recent scenes reach the stage that offers them.
		expect(screen.getByTestId('empty-stage').dataset.recent).toBe('scene-1')
		for (const id of SCENE_CHROME) {
			expect(screen.queryByTestId(id), id).toBeNull()
		}
	})

	/*
	  The stage waits on the URL from the first render, before the open's
	  effect has handed the loader anything: an empty stage in that gap flashed
	  the drop zone and the variant list between the navigation's loading
	  surface and the loader's.
	*/
	describe('opening a generated variant', () => {
		const JOB = '00000000-0000-4000-8000-000000000002'
		const url = `/publisher?generation=${JOB}`

		afterEach(() => openModel.mockReset())

		it('shows the loading surface, not the empty stage, while it downloads', async () => {
			openModel.mockImplementation(() => new Promise(() => undefined))
			renderShell(loaderData, url)

			expect(await screen.findByTestId('fallback')).toBeTruthy()
			expect(screen.queryByTestId('empty-stage')).toBeNull()
			await waitFor(() => expect(openModel).toHaveBeenCalledTimes(1))
			expect(screen.queryByTestId('empty-stage')).toBeNull()
		})

		it('returns to the empty stage when it fails', async () => {
			openModel.mockResolvedValue({
				status: 'error',
				error: { code: 'url_http', context: { status: 503 } },
				stillCurrent: () => true
			})
			renderShell(loaderData, url)

			expect(await screen.findByTestId('empty-stage')).toBeTruthy()
			expect(screen.queryByTestId('fallback')).toBeNull()
		})
	})

	it('brings the scene controls with the model, under the same header', async () => {
		model.status = 'ready'
		renderShell()

		const header = await screen.findByTestId('header')
		expect(header.dataset.sceneControls).toBe('true')
		expect(screen.getByTestId('viewer')).toBeTruthy()
		expect(screen.queryByTestId('empty-stage')).toBeNull()
		for (const id of SCENE_CHROME) {
			expect(screen.getByTestId(id), id).toBeTruthy()
		}
	})

	// Checked against the size the card shows; publishing checks the stored file.
	it('tells the optimizer flow when the scene shown is over the max scene size', async () => {
		model.status = 'ready'
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 2000
		}))

		renderShell({ ...loaderData, maxSceneBytes: 1000 })
		await screen.findByTestId('header')
		expect(drawerFlow.args.at(-1)?.isOverSizeLimit).toBe(true)

		renderShell({ ...loaderData, maxSceneBytes: 2000 })
		await waitFor(() =>
			expect(drawerFlow.args.at(-1)?.isOverSizeLimit).toBe(false)
		)
	})

	// Meanwhile the figure is the stored package, larger than what publishes.
	it('holds the over-limit nudge while the size is being measured', async () => {
		model.status = 'ready'
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 2000,
			isProjectingSceneBytes: true
		}))

		renderShell({ ...loaderData, maxSceneBytes: 1000 })

		const card = await screen.findByTestId('publish-card')
		expect(card.dataset.loading).toBe('true')
		expect(drawerFlow.args.at(-1)?.isOverSizeLimit).toBe(false)
		act(() => {
			getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				isProjectingSceneBytes: false
			}))
		})
	})

	it('tells the card what its size leaves out', async () => {
		model.status = 'ready'
		sizeLabel.leavesOut = ['GPU textures', 'studio finish']

		renderShell()

		const card = await screen.findByTestId('publish-card')
		expect(card.dataset.leavesOut).toBe('GPU textures,studio finish')
		sizeLabel.leavesOut = []
	})

	// Before the projection lands the card shows the stored package, which is
	// uncompressed: no publish size is known yet to judge.
	it('judges no stored package against the max scene size', async () => {
		model.status = 'ready'
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: null,
			clientSceneBytes: 5000,
			latestSceneStats: null
		}))

		renderShell({ ...loaderData, maxSceneBytes: 1000 })

		await screen.findByTestId('publish-card')
		expect(drawerFlow.args.at(-1)?.isOverSizeLimit).toBe(false)
	})

	it('shows the model and its environment map, and judges the model alone', async () => {
		model.status = 'ready'
		sizeLabel.environmentBytes = 200
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 900,
			latestSceneStats: null
		}))

		renderShell({ ...loaderData, maxSceneBytes: 1000 })

		const card = await screen.findByTestId('publish-card')
		expect(card.dataset.bytes).toBe('1100')
		expect(drawerFlow.args.at(-1)?.isOverSizeLimit).toBe(false)
		sizeLabel.environmentBytes = null
		act(() => {
			getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				optimizedSceneBytes: null
			}))
		})
	})

	/*
	  Beside a live size the card's next-publish figure is the measured
	  projection only. Before one lands that is nothing, not the published
	  file the resolved size falls back to.
	*/
	it('hands the card the live size and no next publish before one is measured', async () => {
		model.status = 'ready'
		sizeLabel.liveBytes = 1500
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: null,
			latestSceneStats: { currentSceneBytes: 2000 } as never
		}))

		renderShell()

		const card = await screen.findByTestId('publish-card')
		expect(card.dataset.liveBytes).toBe('2000')
		expect(card.dataset.bytes).toBe('null')
		sizeLabel.liveBytes = null
		act(() => {
			getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				latestSceneStats: null
			}))
		})
	})

	it('judges the size a publish stored', async () => {
		model.status = 'ready'
		getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: null,
			latestSceneStats: { currentSceneBytes: 2000 } as never
		}))

		renderShell({ ...loaderData, maxSceneBytes: 1000 })

		await screen.findByTestId('publish-card')
		expect(drawerFlow.args.at(-1)?.isOverSizeLimit).toBe(true)
		act(() => {
			getDefaultStore().set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				latestSceneStats: null
			}))
		})
	})
})

/*
  Moritz, 4 Dec: the card's own box grows into the panel. The shared sidebar
  does the growing (its `morph`); the shell hands it the card as the panel's
  collapsed state. On a phone the panel is the bottom sheet and the card stays
  a card under it.
*/
describe('the publish card and the publish panel', () => {
	beforeEach(() => {
		model.status = 'ready'
	})
	afterEach(() => {
		viewport.isMobile = false
		act(() => {
			const store = getDefaultStore()
			store.set(processAtom, (prev) => ({ ...prev, showPublishPanel: false }))
			store.set(lookThroughAtom, null)
		})
	})

	const openPanel = () =>
		getDefaultStore().set(processAtom, (prev) => ({
			...prev,
			showPublishPanel: true
		}))

	it('hands the card to the publish panel as its collapsed state', async () => {
		renderShell()

		const sidebar = await screen.findByTestId('publish-sidebar')
		within(within(sidebar).getByTestId('collapsed')).getByTestId('publish-card')
		expect(sidebar.dataset.open).toBe('false')
		expect(screen.getByTestId('save-progress').dataset.docked).toBe('false')
	})

	/*
	  Moritz, 4 Dec, on an iPhone: the save progress grows up the card's column,
	  and with the step list open its header, collapse and close included, slid
	  under the tool bar, which spans a phone. The column now starts below the
	  bar, so the panel caps there and scrolls its list inside.
	*/
	it('starts the card column below the tool bar', async () => {
		renderShell()

		const sidebar = await screen.findByTestId('publish-sidebar')
		expect(sidebar.dataset.collapsedClass?.split(' ')).toEqual(
			expect.arrayContaining(PUBLISHER_BELOW_TOOL_BAR_RIGHT.split(' '))
		)
	})

	// A task, not a live adjustment: its footer and settings need the room.
	it('opens the publish panel as a task sheet on a phone', async () => {
		renderShell()

		const sidebar = await screen.findByTestId('publish-sidebar')
		expect(sidebar.dataset.mobileSheet).toBe('task')
	})

	it('opens the bottom sheet on a phone', async () => {
		viewport.isMobile = true
		openPanel()
		renderShell()

		await screen.findByTestId('publish-sidebar-content')
		expect(screen.getByTestId('publish-sidebar').dataset.mobile).toBe('true')
	})

	it.each([
		['desktop', false],
		['phone', true]
	])(
		"hands the save progress to the panel's footer while it is open (%s)",
		async (_, isMobile) => {
			viewport.isMobile = isMobile
			openPanel()
			renderShell()

			await screen.findByTestId('publish-sidebar-content')
			expect(screen.getByTestId('save-progress').dataset.docked).toBe('true')
		}
	)

	/*
	  A role without a right is offered neither button only if the rights reach
	  the panel, and a failed publish speaks of visitors only for a live scene.
	*/
	it('hands the role to the panel, and the live state to the publish run', async () => {
		openPanel()
		renderShell({
			...loaderData,
			publishRights: { canPublish: false, canUnpublish: true },
			publishedMeta: { publishedAt: '2026-12-01T10:00:00Z' } as never
		})

		const panel = await screen.findByTestId('publish-sidebar-content')
		expect(JSON.parse(panel.dataset.rights ?? '')).toEqual({
			canPublish: false,
			canUnpublish: true
		})
		expect(publishRun.args?.isPublished).toBe(true)
	})

	it('retries a failed publish the way it was started', async () => {
		publishRun.error = 'Publishing failed.'
		renderShell()

		fireEvent.click(await screen.findByText('Retry publish'))
		expect(publishRun.retry).toHaveBeenCalledOnce()
		expect(publishRun.publish).not.toHaveBeenCalled()
		publishRun.error = null
	})

	it('steps the card aside while looking through a camera', async () => {
		renderShell()
		const sidebar = await screen.findByTestId('publish-sidebar')
		expect(sidebar.dataset.collapsedHidden).toBe('false')

		act(() =>
			getDefaultStore().set(lookThroughAtom, {
				cameraId: 'front',
				before: { cameraId: 'front', name: 'Front' },
				returnView: null,
				returnViewCameraId: 'front',
				returnViewMoved: false
			})
		)

		expect(sidebar.dataset.collapsedHidden).toBe('true')
	})

	it("opens the optimization drawer from the panel's Optimize", async () => {
		drawerFlow.open.mockClear()
		openPanel()
		renderShell()

		const panel = await screen.findByTestId('publish-sidebar-content')
		within(panel).getByRole('button', { name: 'Optimize' }).click()
		expect(drawerFlow.open).toHaveBeenCalledOnce()
	})
})
