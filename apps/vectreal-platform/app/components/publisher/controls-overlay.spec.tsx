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
import { act, render, screen, waitFor } from '@testing-library/react'
import { getDefaultStore } from 'jotai'
import { createRoutesStub } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { processAtom } from '../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../lib/stores/scene-optimization-store'
import OverlayControls from './controls-overlay'

import type { PublisherLoaderData } from '../../types/api'
import type { ReactNode } from 'react'

const { model, probe, drawerFlow, sizeLabel, viewport } = vi.hoisted(() => ({
	model: { status: 'empty' },
	viewport: { isMobile: false },
	sizeLabel: {
		excludesTextureEncoding: false,
		environmentBytes: null as null | number,
		liveBytes: null as null | number
	},
	drawerFlow: { args: [] as { isOverSizeLimit: boolean }[] },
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
		children
	}: {
		open: boolean
		children: ReactNode
	}) => <div data-testid="publish-sidebar">{open && children}</div>
}))
vi.mock('./sidebars/publish-sidebar/publish-sidebar-content', () => ({
	default: ({ header }: { header?: ReactNode }) => (
		<div data-testid="publish-sidebar-content">{header}</div>
	)
}))
vi.mock('./optimization/optimization-drawer', () => ({
	default: probe('optimization-drawer')
}))
vi.mock('./shell/empty-stage', () => ({
	EmptyStage: ({
		recentScenes,
		imgTo3d
	}: {
		recentScenes: readonly { id: string }[]
		imgTo3d?: unknown
	}) => (
		<div
			data-testid="empty-stage"
			data-recent={recentScenes.map((scene) => scene.id).join(',')}
			data-generate={imgTo3d ? 'true' : 'false'}
		/>
	)
}))
vi.mock('./shell/tool-bar', () => ({ ToolBar: probe('tool-bar') }))
vi.mock('./shell/publish-card', () => ({
	PublishCard: ({
		sceneBytes,
		liveBytes,
		isSceneSizeLoading,
		sizeExcludesTextureEncoding,
		placement = 'stage',
		morphs
	}: {
		sceneBytes: null | number
		liveBytes?: null | number
		isSceneSizeLoading: boolean
		sizeExcludesTextureEncoding: boolean
		placement?: string
		morphs?: boolean
	}) => (
		<div
			data-testid="publish-card"
			data-placement={placement}
			data-morphs={String(morphs)}
			data-bytes={String(sceneBytes)}
			data-live-bytes={String(liveBytes ?? null)}
			data-loading={String(isSceneSizeLoading)}
			data-excludes-textures={String(sizeExcludesTextureEncoding)}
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
		useSizeExcludesTextureEncoding: () => sizeLabel.excludesTextureEncoding,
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
		useNextPublishFinish: () => null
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
			handleOpenOptimizationDrawer: vi.fn()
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
	usePublishScene: () => ({
		publish: vi.fn(),
		isPublishing: false,
		error: null
	})
}))

const loaderData: PublisherLoaderData = {
	isMobileRequest: false,
	finishSource: null,
	user: null,
	sceneId: null,
	projectId: null,
	currentLocation: null as never,
	sceneManifest: null,
	publishedMeta: null,
	maxSceneBytes: null,
	imgTo3dBatches: null,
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

	it('offers image-to-3D generation only to an account the loader let in', async () => {
		renderShell()
		expect((await screen.findByTestId('empty-stage')).dataset.generate).toBe(
			'false'
		)
	})

	it('hands the stage the generation panel when the loader allows it', async () => {
		renderShell({ ...loaderData, imgTo3dBatches: [] })
		expect((await screen.findByTestId('empty-stage')).dataset.generate).toBe(
			'true'
		)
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
			renderShell({ ...loaderData, imgTo3dBatches: [] }, url)

			expect(await screen.findByTestId('fallback')).toBeTruthy()
			expect(screen.queryByTestId('empty-stage')).toBeNull()
			await waitFor(() => expect(openModel).toHaveBeenCalledTimes(1))
			expect(screen.queryByTestId('empty-stage')).toBeNull()
		})

		it('returns to the empty stage, where a retry is offered, when it fails', async () => {
			openModel.mockResolvedValue({
				status: 'error',
				error: { code: 'url_http', context: { status: 503 } },
				stillCurrent: () => true
			})
			renderShell({ ...loaderData, imgTo3dBatches: [] }, url)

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

	it('tells the card when its size leaves out GPU textures', async () => {
		model.status = 'ready'
		sizeLabel.excludesTextureEncoding = true

		renderShell()

		const card = await screen.findByTestId('publish-card')
		expect(card.dataset.excludesTextures).toBe('true')
		sizeLabel.excludesTextureEncoding = false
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
		expect(card.dataset.liveBytes).toBe('1500')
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
  Moritz, 3 Dec: the card stayed on the stage beside the open panel, so the
  thumbnail showed twice. It moves into the panel's header instead.
*/
describe('the publish card and the publish panel', () => {
	beforeEach(() => {
		model.status = 'ready'
		getDefaultStore().set(processAtom, (prev) => ({
			...prev,
			showPublishPanel: true
		}))
	})
	afterEach(() => {
		viewport.isMobile = false
		act(() => {
			getDefaultStore().set(processAtom, (prev) => ({
				...prev,
				showPublishPanel: false
			}))
		})
	})

	it("is the open panel's header on desktop, and leaves the stage", async () => {
		renderShell()

		const header = await screen.findByTestId('publish-sidebar-content')
		const cards = screen.getAllByTestId('publish-card')
		expect(cards).toHaveLength(1)
		expect(header.contains(cards[0])).toBe(true)
		expect(cards[0].dataset.placement).toBe('sidebar')
		expect(cards[0].dataset.morphs).toBe('true')
	})

	it("stays on the stage under the phone's sheet, and moves nowhere", async () => {
		viewport.isMobile = true
		renderShell()

		await screen.findByTestId('publish-sidebar-content')
		const placements = screen
			.getAllByTestId('publish-card')
			.map((card) => [card.dataset.placement, card.dataset.morphs])
		expect(placements).toEqual([
			['stage', 'false'],
			['sidebar', 'false']
		])
	})
})
