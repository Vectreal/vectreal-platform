// @vitest-environment jsdom
/**
 * What the publish panel hands the export worker, and the switch that decides
 * whether textures go to KTX2. The rules are pinned in their own modules; this
 * covers the wiring between them and the panel.
 */
import { Document } from '@gltf-transform/core'
import {
	cleanup,
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	balancedPreset,
	originalPreset
} from '../../../../../constants/optimizations'
import { STUDIO_FINISH_FAILURES } from '../../../../../lib/domain/scene/client/studio-finish-reasons'
import { bakesKey } from '../../../../../lib/domain/scene/studio-finish'
import {
	bakePreviewAtom,
	currentSceneIdAtom,
	lastSavedSettingsAtom,
	processAtom,
	sceneMetaAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	dispatchSaveProgressAtom,
	savePanelAtom
} from '../../../../../lib/stores/save-progress-store'
import {
	optimizationAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import {
	lightingAtom,
	presentationAtom,
	sceneViewerSettingsAtom
} from '../../../../../lib/stores/scene-settings-store'
import {
	PUBLISHING_REASON,
	PublishAction,
	UP_TO_DATE_NOTE,
	UP_TO_DATE_PRIVATE_NOTE
} from './publish-action'
import { PublishOptions } from './publish-options'
import { usePublishScene } from './use-publish-scene'

import type { BakePassOutcome } from '../../../../../workers/publish-export.worker.types'
import type { EmbedApiKeysApi } from '../../../../embed/use-embed-api-keys'
import type { Optimizations } from '@vctrl/core'
import type { MockInstance } from 'vitest'

// Radix's popper measures an open tooltip's trigger with a ResizeObserver,
// which jsdom does not implement.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const mocks = vi.hoisted(() => ({
	getDocument: vi.fn(),
	toastSuccess: vi.fn(),
	runPublishExportInWorker: vi.fn(),
	publishSceneFromGlb: vi.fn(),
	toastWarning: vi.fn(),
	loadToThreeJS: vi.fn(),
	optimizerReport: null as unknown
}))

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		optimizer: {
			isReady: true,
			_getDocument: mocks.getDocument,
			report: mocks.optimizerReport
		},
		file: { name: 'shoe.glb' }
	})
}))
vi.mock('@vctrl/core/model-loader', () => ({
	ModelLoader: class {
		loadToThreeJS = mocks.loadToThreeJS
	}
}))
vi.mock('react-router', () => ({
	useNavigate: () => vi.fn(),
	useRevalidator: () => ({ revalidate: vi.fn() })
}))
vi.mock('sonner', () => ({
	toast: {
		success: mocks.toastSuccess,
		error: vi.fn(),
		warning: mocks.toastWarning
	}
}))
vi.mock(
	'../../../../../lib/domain/scene/client/publish-export',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		runPublishExportInWorker: mocks.runPublishExportInWorker
	})
)
// Access and Embed code are placeholders, so these specs cover where the view
// puts them.
vi.mock('../../../../embed/embed-access-section', () => ({
	EmbedAccessSection: () => <div data-testid="access" />
}))
vi.mock('../../../../embed/embed-code-section', () => ({
	EmbedCodeSection: () => <div data-testid="embed-code" />
}))
// What visitors see moves the stage to a variant through the viewer.
vi.mock('../../../publisher-viewer-capture-context', () => ({
	usePublisherViewerCapture: () => ({ commandExecutor: { current: null } })
}))
vi.mock('../../../../../lib/domain/scene/client/scene-publish', () => ({
	publishSceneFromGlb: mocks.publishSceneFromGlb
}))
vi.mock(
	'../../../../publishing/scene-publish-sections/publishing-section',
	() => ({
		PublishingSection: ({
			action,
			onStateChange
		}: {
			action: {
				onPublish: () => void
				disabledReason?: string
				note?: string
			}
			onStateChange?: (state: { status: 'draft' | 'published' }) => void
		}) => (
			<>
				<button
					onClick={action.onPublish}
					disabled={Boolean(action.disabledReason)}
				>
					Publish Scene
				</button>
				{/* As the real section shows it: why it is off, else the note. */}
				{(action.disabledReason ?? action.note) && (
					<p>{action.disabledReason ?? action.note}</p>
				)}
				<button onClick={() => onStateChange?.({ status: 'draft' })}>
					Revoke
				</button>
				<button onClick={() => onStateChange?.({ status: 'published' })}>
					Report published
				</button>
			</>
		)
	})
)

const PUBLISHED = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0])

const saveSceneSettings = vi.fn()

/** The action with the run the publisher shell owns, as the sidebar gets it. */
function PublishActionWithRun({
	status,
	sceneId = 'scene-1'
}: {
	status: 'draft' | 'published'
	sceneId?: string
}) {
	const publish = usePublishScene({ sceneId, saveSceneSettings })
	return (
		<PublishAction
			publishState={{ sceneId, status } as never}
			publish={publish}
		/>
	)
}

function renderPanel(
	derivedFrom: Optimizations,
	prepare?: (store: ReturnType<typeof createStore>) => void
) {
	const store = createStore()
	store.set(currentSceneIdAtom, 'scene-1')
	store.set(optimizationAtom, (state) => ({ ...state, derivedFrom }))
	prepare?.(store)
	const { container } = render(
		<Provider store={store}>
			{/* The view and its action, as the sidebar shows them together. */}
			<PublishOptions
				sceneId="scene-1"
				isPublished={false}
				keysApi={{} as EmbedApiKeysApi}
			/>
			<PublishActionWithRun status="draft" />
		</Provider>
	)
	// Opened, as an author does, to reach the controls inside.
	const view = within(container)
	fireEvent.click(view.getByRole('button', { name: 'Viewer' }))
	fireEvent.click(view.getByRole('button', { name: 'Advanced' }))
	return store
}

const textureSwitch = () =>
	screen.getByRole('switch', { name: /Faster loading on phones/ })

describe('the publish panel', () => {
	/*
	  A publish that fails logs the error, and a studio finish that fails warns
	  with its reason. Those two lines, and no other console output.
	*/
	let consoleError: MockInstance<typeof console.error>
	let consoleWarn: MockInstance<typeof console.warn>
	afterEach(() => {
		for (const [message] of consoleError.mock.calls) {
			expect(message).toBe('Failed to publish scene:')
		}
		for (const [message] of consoleWarn.mock.calls) {
			expect(message).toBe('Studio finish failed:')
		}
	})

	beforeEach(() => {
		consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
		consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		vi.clearAllMocks()
		const document = new Document()
		mocks.getDocument.mockImplementation(() => document)
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'meshopt',
			geometrySizes: { none: 300, meshopt: 120, draco: 110 },
			textureBytes: 4321,
			textures: {
				encoded: ['color', 'emissive'],
				kept: []
			}
		})
		mocks.publishSceneFromGlb.mockResolvedValue({
			response: {},
			publishState: { sceneId: 'scene-1', status: 'published' }
		})
		/*
		  Every test that bakes loads the baked model for the preview. Without a
		  default here, only tests that ran after one stubbing it got a model;
		  the earlier ones had the preview fail on `undefined.catch` and passed.
		*/
		mocks.loadToThreeJS.mockResolvedValue({ scene: {} })
	})

	it('compresses textures by default on an optimizing preset', () => {
		renderPanel(balancedPreset)
		expect(textureSwitch()).toBeChecked()
	})

	it('leaves textures alone by default on the original preset', () => {
		renderPanel(originalPreset)
		expect(textureSwitch()).not.toBeChecked()
	})

	it('stores the author’s choice as a presentation setting', () => {
		const store = renderPanel(originalPreset)
		fireEvent.click(textureSwitch())
		expect(store.get(presentationAtom).compressTexturesForGpu).toBe(true)
		expect(textureSwitch()).toBeChecked()
	})

	it('leaves the studio finish to the Lighting tool', () => {
		// Publishing is not where the finish is offered; the Lighting tool owns it.
		renderPanel(balancedPreset)
		expect(
			screen.queryByRole('button', { name: 'Add studio finish' })
		).toBeNull()
	})

	it('loads a new scene right away, until the author makes it load on click', () => {
		const store = renderPanel(balancedPreset)
		const loadsOnClick = screen.getByRole('switch', { name: 'Loads on click' })
		expect(loadsOnClick.getAttribute('aria-checked')).toBe('false')

		fireEvent.click(loadsOnClick)
		expect(store.get(presentationAtom).interactionStart).toBe('tap')

		/*
		  Written, not removed: a presentation of 'tap' alone would empty out,
		  and an empty presentation saves as no change, so it kept loading on
		  click.
		*/
		fireEvent.click(loadsOnClick)
		expect(store.get(presentationAtom).interactionStart).toBe('immediate')
	})

	it('explains each Viewer row on demand rather than under it', async () => {
		renderPanel(balancedPreset)

		// What visitors see, above, has rows of its own.
		const triggers = screen
			.getAllByRole('button', { name: /^About / })
			.filter((trigger) => !trigger.closest('[data-visitor-control]'))
		expect(
			triggers.map((trigger) => trigger.getAttribute('aria-label'))
		).toEqual([
			'About Loads on click',
			'About Show thumbnail while loading',
			'About Alt text',
			'About Viewer language',
			'About Unload when off-screen',
			'About Studio finish'
		])
		for (const trigger of triggers) {
			await act(async () => trigger.focus())
			const id = trigger.getAttribute('aria-describedby') ?? ''
			const copy = document.getElementById(id)?.textContent ?? ''
			expect(copy.length).toBeGreaterThan(0)
			await act(async () => trigger.blur())
			// Only in the tooltip: closed, the row carries no paragraph of it.
			expect(document.body.textContent).not.toContain(copy)
		}
	})

	it('fixes the loading thumbnail on while the scene loads on click, and frees it after', async () => {
		const store = renderPanel(balancedPreset)
		const thumbnail = () =>
			screen.getByRole('switch', { name: /Show thumbnail while loading/ })
		const loadsOnClick = () =>
			screen.getByRole('switch', { name: 'Loads on click' })

		// On click, the thumbnail is the poster, so it is on and says why.
		fireEvent.click(loadsOnClick())
		expect(thumbnail().getAttribute('aria-checked')).toBe('true')
		expect(thumbnail().hasAttribute('disabled')).toBe(true)
		const why = screen.getByRole('button', {
			name: 'About Show thumbnail while loading'
		})
		await act(async () => why.focus())
		expect(why).toHaveAccessibleDescription(/always shows it, as its poster/)

		// Right away, it is the author's choice again, and it is written.
		fireEvent.click(loadsOnClick())
		expect(thumbnail().getAttribute('aria-checked')).toBe('false')
		fireEvent.click(thumbnail())
		expect(store.get(presentationAtom).showLoadingThumbnail).toBe(true)
	})

	it('forgets the choice once it is switched back to the default', () => {
		const store = renderPanel(balancedPreset)
		fireEvent.click(textureSwitch())
		fireEvent.click(textureSwitch())
		expect(store.get(presentationAtom)).not.toHaveProperty(
			'compressTexturesForGpu'
		)
	})

	it('leaves the loading thumbnail to the author for a scene that loads right away', () => {
		renderPanel(balancedPreset, (store) =>
			store.set(presentationAtom, { interactionStart: 'immediate' })
		)
		const thumbnail = screen.getByRole('switch', {
			name: /Show thumbnail while loading/
		})

		expect(thumbnail.getAttribute('aria-checked')).toBe('false')
		expect(thumbnail.hasAttribute('disabled')).toBe(false)
	})

	it('offers a full screen button, off until the author turns it on', () => {
		const store = renderPanel(balancedPreset)
		const toggle = screen.getByRole('switch', { name: /^Full screen/ })
		expect(toggle).not.toBeChecked()
		fireEvent.click(toggle)
		expect(store.get(presentationAtom).showFullscreenButton).toBe(true)
	})

	it('unloads the scene off-screen by default, until the author keeps it loaded', () => {
		const store = renderPanel(balancedPreset)
		const toggle = screen.getByRole('switch', {
			name: /Unload when off-screen/
		})
		expect(toggle).toBeChecked()
		fireEvent.click(toggle)
		expect(store.get(presentationAtom).unloadWhenOffscreen).toBe(false)
	})

	it('asks the viewer language', () => {
		const store = renderPanel(balancedPreset)
		const language = screen.getByRole('radiogroup', { name: 'Viewer language' })
		fireEvent.click(within(language).getByRole('radio', { name: 'Deutsch' }))
		expect(store.get(presentationAtom).locale).toBe('de')
		fireEvent.click(within(language).getByRole('radio', { name: 'Browser' }))
		expect(store.get(presentationAtom)).not.toHaveProperty('locale')
	})

	it('stores alt text for the viewer, and forgets it once cleared', () => {
		const store = renderPanel(balancedPreset)
		const field = screen.getByRole('textbox', { name: 'Alt text' })
		fireEvent.change(field, { target: { value: 'A walnut lounge chair' } })
		expect(store.get(presentationAtom).altText).toBe('A walnut lounge chair')
		fireEvent.change(field, { target: { value: '' } })
		expect(store.get(presentationAtom)).not.toHaveProperty('altText')
	})

	it('shows what is read instead while the alt text is empty', () => {
		renderPanel(balancedPreset, (store) =>
			store.set(sceneMetaAtom, {
				name: 'Lounge chair',
				description: 'Walnut and leather',
				thumbnailUrl: ''
			})
		)
		expect(
			screen
				.getByRole('textbox', { name: 'Alt text' })
				.getAttribute('placeholder')
		).toBe('Lounge chair. Walnut and leather')
	})

	it('leaves Draco unmeasured when the optimizer found it not worth applying', async () => {
		renderPanel(balancedPreset, (store) =>
			store.set(optimizationRuntimeAtom, (state) => ({
				...state,
				dracoReport: { isWorthApplying: false } as never
			}))
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(mocks.runPublishExportInWorker.mock.calls[0][0]).toMatchObject({
			dracoWorthApplying: false
		})
	})

	it('publishes settings saved before Draco existed without geometry compression', async () => {
		const { draco: _draco, ...withoutDraco } = balancedPreset
		renderPanel(withoutDraco as Optimizations)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(mocks.runPublishExportInWorker.mock.calls[0][0]).toMatchObject({
			draco: undefined
		})
	})

	it('counts textures while they encode, and stops once publishing ends', async () => {
		let finish: (value: unknown) => void = () => {}
		mocks.runPublishExportInWorker.mockImplementation(
			(_request, onProgress: (p: object) => void) => {
				onProgress({ stage: 'textures', texturesDone: 0, texturesTotal: 2 })
				return new Promise((resolve) => {
					finish = resolve
				})
			}
		)
		const store = renderPanel(balancedPreset)
		const step = (key: string) =>
			store.get(savePanelAtom)?.publish?.steps.find((s) => s.key === key)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(step('textures')).toMatchObject({
				state: 'active',
				done: 0,
				total: 2
			})
		)

		finish({ buffer: PUBLISHED.slice().buffer, geometryCodec: 'none' })
		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		await waitFor(() =>
			expect(store.get(savePanelAtom)?.status).toBe('published')
		)

		// A second publish that has not reported yet shows no stale count.
		mocks.runPublishExportInWorker.mockImplementation(
			() => new Promise(() => {})
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() =>
			expect(step('export')).toMatchObject({ state: 'active' })
		)
		expect(step('textures')).toBeUndefined()
	})

	it('shows each bake as a step, in the order they run', async () => {
		mocks.runPublishExportInWorker.mockImplementation(
			(_request, onProgress: (p: object) => void) => {
				onProgress({ stage: 'occlusion', fraction: 1 })
				onProgress({ stage: 'lights', fraction: 0.4 })
				return new Promise(() => {})
			}
		)
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(store.get(savePanelAtom)?.publish?.steps).toMatchObject([
				{ key: 'export', state: 'done' },
				{ key: 'occlusion', state: 'done' },
				{ key: 'lights', state: 'active', done: 0.4, total: 1 },
				{ key: 'upload', state: 'waiting' },
				{ key: 'commit', state: 'waiting' }
			])
		)
	})

	it('reports the upload in bytes, then the commit', async () => {
		const store = renderPanel(balancedPreset)
		let committing = false
		mocks.publishSceneFromGlb.mockImplementation(
			async ({
				onUploadProgress,
				onCommitting
			}: {
				onUploadProgress: (fraction: number) => void
				onCommitting: () => void
			}) => {
				onUploadProgress(0.5)
				const upload = store
					.get(savePanelAtom)
					?.publish?.steps.find((s) => s.key === 'upload')
				expect(upload).toMatchObject({
					state: 'active',
					done: PUBLISHED.byteLength / 2,
					total: PUBLISHED.byteLength
				})
				onCommitting()
				committing =
					store
						.get(savePanelAtom)
						?.publish?.steps.find((s) => s.key === 'commit')?.state === 'active'
				return {
					response: {},
					publishState: { sceneId: 'scene-1', status: 'published' }
				}
			}
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(store.get(savePanelAtom)?.status).toBe('published')
		)
		expect(committing).toBe(true)
	})

	it('waits out a save before it publishes', () => {
		renderPanel(balancedPreset, (store) =>
			store.set(dispatchSaveProgressAtom, { type: 'preparing' })
		)

		expect(screen.getByRole('button', { name: 'Publish Scene' })).toBeDisabled()
	})

	it('marks the step that failed', async () => {
		const store = renderPanel(balancedPreset)
		mocks.runPublishExportInWorker.mockRejectedValue(new Error('GPU reset'))
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(store.get(savePanelAtom)?.status).toBe('failed'))
		expect(store.get(savePanelAtom)).toMatchObject({
			message: 'GPU reset',
			publish: {
				steps: [
					{ key: 'export', state: 'failed' },
					{ key: 'upload', state: 'waiting' },
					{ key: 'commit', state: 'waiting' }
				]
			}
		})
	})

	it('publishes what the worker encoded, with geometry and texture codecs on', async () => {
		renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		const [request] = mocks.runPublishExportInWorker.mock.calls[0]
		expect(request).toMatchObject({
			draco: { method: 'edgebreaker' },
			dracoWorthApplying: true,
			ktx2: true
		})
		expect(request.draco).not.toHaveProperty('enabled')
		expect(request.glb).toBeInstanceOf(Uint8Array)

		const [published] = mocks.publishSceneFromGlb.mock.calls[0]
		expect(Array.from(published.glbData)).toEqual(Array.from(PUBLISHED))
		// The server measures the GLB it stores; the request carries no size.
		expect(published).not.toHaveProperty('currentSceneBytes')
		expect(mocks.toastWarning).not.toHaveBeenCalled()
	})

	it('makes the size figures describe the file that shipped', async () => {
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedSceneBytes: PUBLISHED.byteLength,
			optimizedTextureBytes: 4321,
			publishedEncoding: {
				geometryCodec: 'meshopt',
				geometrySizes: { none: 300, meshopt: 120, draco: 110 },
				ktx2Textures: { encoded: 2, total: 2 }
			}
		})
	})

	it('leaves the figures to a pass started during the upload', async () => {
		const store = renderPanel(balancedPreset)
		mocks.publishSceneFromGlb.mockImplementation(async () => {
			store.set(optimizationRuntimeAtom, (state) => ({
				...state,
				passRevision: state.passRevision + 1
			}))
			return {
				response: { stats: { currentSceneBytes: 8 } },
				publishState: { sceneId: 'scene-1', status: 'published' }
			}
		})
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedTextureBytes: null,
			publishedEncoding: null,
			latestSceneStats: { currentSceneBytes: 8 }
		})
	})

	it('leaves the stats to a scene opened while it published', async () => {
		const store = renderPanel(balancedPreset)
		mocks.publishSceneFromGlb.mockImplementation(async () => {
			store.set(currentSceneIdAtom, 'scene-2')
			return {
				response: { stats: { sceneId: 'scene-1', currentSceneBytes: 8 } },
				publishState: { sceneId: 'scene-1', status: 'published' }
			}
		})
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
		expect(store.get(optimizationRuntimeAtom).latestSceneStats).toBeNull()
	})

	/*
	  The server fingerprints the saved scene when the publish lands, so the
	  save has to be the scene as it was when Publish was pressed. Saving after
	  the export saved edits made meanwhile, and they read as published.
	*/
	it('saves the scene before it exports anything', async () => {
		const order: string[] = []
		saveSceneSettings.mockImplementation(async () => {
			order.push('save')
		})
		// A scene that bakes, so the export runs twice: the bake, then the encode.
		mocks.runPublishExportInWorker.mockImplementation(async () => {
			order.push('export')
			return {
				buffer: PUBLISHED.slice().buffer,
				geometryCodec: 'none',
				occlusion: { baked: ['body'], skipped: [] }
			}
		})
		renderPanel(balancedPreset, (store) => {
			store.set(lightingAtom, { occlusion: { mode: 'baked' } })
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		})
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(order).toEqual(['save', 'export', 'export'])
	})

	it('is off while it runs, and says why', async () => {
		let finish = () => {}
		mocks.publishSceneFromGlb.mockReturnValue(
			new Promise((resolve) => {
				finish = () =>
					resolve({
						response: {},
						publishState: { sceneId: 'scene-1', status: 'published' }
					})
			})
		)
		renderPanel(balancedPreset)
		const button = screen.getByRole('button', { name: 'Publish Scene' })
		fireEvent.click(button)

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(button).toBeDisabled()
		expect(screen.getByText(PUBLISHING_REASON)).not.toBeNull()

		await act(async () => finish())
		expect(mocks.publishSceneFromGlb).toHaveBeenCalledOnce()
		expect(button).not.toBeDisabled()
	})

	it('asks before the tab closes while it runs, and not after', async () => {
		let finish = () => {}
		mocks.publishSceneFromGlb.mockReturnValue(
			new Promise((resolve) => {
				finish = () =>
					resolve({
						response: {},
						publishState: { sceneId: 'scene-1', status: 'published' }
					})
			})
		)
		renderPanel(balancedPreset)
		const leave = () => {
			const event = new Event('beforeunload', { cancelable: true })
			window.dispatchEvent(event)
			return event.defaultPrevented
		}
		expect(leave()).toBe(false)

		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(leave()).toBe(true)

		await act(async () => finish())
		expect(leave()).toBe(false)
	})

	it('leaves the figures to a scene or upload that replaced the document during the upload', async () => {
		const store = renderPanel(balancedPreset)
		mocks.publishSceneFromGlb.mockImplementation(async () => {
			mocks.getDocument.mockImplementation(() => new Document())
			return {
				response: {},
				publishState: { sceneId: 'scene-1', status: 'published' }
			}
		})
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedTextureBytes: null,
			publishedEncoding: null
		})
	})

	it('leaves the figures to a pass that was running when Publish was pressed', async () => {
		const store = renderPanel(balancedPreset, (store) =>
			store.set(optimizationRuntimeAtom, (state) => ({
				...state,
				isPending: true
			}))
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
		expect(store.get(optimizationRuntimeAtom).publishedEncoding).toBeNull()
	})

	it('says a publish saves first while there are unsaved changes, and not while it works', async () => {
		mocks.publishSceneFromGlb.mockReturnValue(new Promise(() => {}))
		renderPanel(balancedPreset, (store) =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		)

		expect(screen.getByText('Saves your latest changes first.')).not.toBeNull()

		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(screen.queryByText('Saves your latest changes first.')).toBeNull()
	})

	it('says why a publish failed, over the unsaved changes it would save', async () => {
		mocks.publishSceneFromGlb.mockRejectedValue(new Error('network down'))
		renderPanel(balancedPreset, (store) =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		)

		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await screen.findByText('network down')
		expect(screen.queryByText('Saves your latest changes first.')).toBeNull()
	})

	it('keeps a failure with its scene, not the one opened after', async () => {
		mocks.publishSceneFromGlb.mockRejectedValue(new Error('network down'))
		const store = createStore()
		const { rerender } = render(
			<Provider store={store}>
				<PublishActionWithRun status="draft" />
			</Provider>
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await screen.findByText('network down')

		rerender(
			<Provider store={store}>
				<PublishActionWithRun status="draft" sceneId="scene-2" />
			</Provider>
		)
		expect(screen.queryByText('network down')).toBeNull()
	})

	it('says nothing under the button with nothing unsaved', () => {
		renderPanel(balancedPreset)

		expect(screen.queryByText('Saves your latest changes first.')).toBeNull()
	})

	it('records nothing as shipped when the upload fails', async () => {
		mocks.publishSceneFromGlb.mockRejectedValue(new Error('network down'))
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		await screen.findByText('network down')
		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedTextureBytes: null,
			publishedEncoding: null
		})
	})

	it('counts no KTX2 textures for a model that has none', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'draco',
			textureBytes: 0,
			textures: { encoded: [], kept: [] }
		})
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(
				store.get(optimizationRuntimeAtom).publishedEncoding
			).not.toBeNull()
		)
		expect(
			store.get(optimizationRuntimeAtom).publishedEncoding
		).not.toHaveProperty('ktx2Textures')
	})

	it('publishes plain geometry and textures for the original preset', async () => {
		renderPanel(originalPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(mocks.runPublishExportInWorker.mock.calls[0][0]).toMatchObject({
			draco: undefined,
			ktx2: false
		})
	})

	it('says which textures could not be compressed', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'draco',
			textures: {
				encoded: [],
				kept: [{ texture: 'normal', reason: 'KTX2 was more than 3× its size' }]
			}
		})
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.toastWarning).toHaveBeenCalled())
		expect(store.get(optimizationRuntimeAtom).publishedEncoding).toMatchObject({
			ktx2Textures: { encoded: 0, total: 1 }
		})
		expect(mocks.toastWarning).toHaveBeenCalledWith(
			expect.stringContaining('1 texture could not be GPU-compressed'),
			{ description: 'KTX2 was more than 3× its size' }
		)
	})

	it('bakes occlusion only when the lighting says baked', async () => {
		for (const mode of ['off', 'live', 'baked'] as const) {
			renderPanel(balancedPreset, (store) =>
				store.set(lightingAtom, { occlusion: { mode } })
			)
			fireEvent.click(
				screen.getAllByRole('button', { name: 'Publish Scene' }).at(-1)!
			)
		}
		await waitFor(() =>
			expect(mocks.publishSceneFromGlb).toHaveBeenCalledTimes(3)
		)

		// One bake, for the scene set to baked; every publish encodes once.
		const requests = mocks.runPublishExportInWorker.mock.calls.map(
			([request]) => request
		)
		expect(requests.filter((request) => request.occlusion)).toEqual([
			expect.objectContaining({ ktx2: false, dracoWorthApplying: false })
		])
		expect(
			requests.filter((request) => !request.occlusion && !request.lights)
		).toHaveLength(3)
	})

	it('names a material the bake skipped, and still publishes', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'none',
			occlusion: {
				baked: ['body'],
				skipped: [{ material: 'wheel', reason: 'shared-geometry' }]
			}
		})
		const store = renderPanel(balancedPreset, (store) =>
			store.set(lightingAtom, { occlusion: { mode: 'baked' } })
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		// The baked model reaches the stage, rather than the preview failing.
		await waitFor(() =>
			expect(store.get(bakePreviewAtom)?.status).toBe('ready')
		)
		expect(mocks.toastWarning).toHaveBeenCalledWith(
			"1 material could not take the studio finish's depth.",
			{
				description: 'wheel: Used more than once. Make each copy its own mesh.'
			}
		)
	})

	it('says so when the bake failed, and still publishes', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'none',
			occlusion: { failed: 'no-webgl', detail: 'Error creating WebGL context.' }
		})
		renderPanel(balancedPreset, (store) =>
			store.set(lightingAtom, { occlusion: { mode: 'baked' } })
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(mocks.toastWarning).toHaveBeenCalledWith(
			'The studio finish could not add depth, so the scene was published without it.',
			{ description: STUDIO_FINISH_FAILURES['no-webgl'].message }
		)
	})

	it('keeps a bake that failed partway marked failed once the scene ships', async () => {
		mocks.runPublishExportInWorker.mockImplementation(
			async (_request, onProgress: (progress: object) => void) => {
				onProgress({ stage: 'occlusion', fraction: 0.4 })
				onProgress({ stage: 'lights', fraction: 1 })
				return {
					buffer: PUBLISHED.slice().buffer,
					geometryCodec: 'none',
					occlusion: {
						failed: 'gpu-reset',
						detail: 'GPU reset while baking body'
					},
					lights: { baked: ['body'], skipped: [] }
				}
			}
		)
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(store.get(savePanelAtom)?.status).toBe('published')
		)
		expect(store.get(savePanelAtom)?.publish?.steps).toMatchObject([
			{ key: 'export', state: 'done' },
			{ key: 'occlusion', state: 'failed' },
			{ key: 'lights', state: 'done' },
			{ key: 'upload', state: 'done' },
			{ key: 'commit', state: 'done' }
		])
	})

	it('shows the finish it baked, and publishes again by encoding it without baking', async () => {
		const scene = {}
		mocks.loadToThreeJS.mockResolvedValue({ scene })
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'none',
			occlusion: { baked: ['body'], skipped: [] }
		})
		const store = renderPanel(balancedPreset, (store) =>
			store.set(lightingAtom, { occlusion: { mode: 'baked' } })
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(store.get(bakePreviewAtom)).toMatchObject({
				status: 'ready',
				shown: true,
				model: scene
			})
		)

		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() =>
			expect(mocks.publishSceneFromGlb).toHaveBeenCalledTimes(2)
		)
		// Bake and encode, then the encode alone, of the finish's own file.
		expect(mocks.runPublishExportInWorker).toHaveBeenCalledTimes(3)
		expect(mocks.runPublishExportInWorker.mock.calls[2][0]).toMatchObject({
			glb: PUBLISHED,
			occlusion: false,
			lights: false
		})
	})

	// The finish stays on this device, so baking one is no reason to save.
	it('publishes a finish it baked without saving the scene for it', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'none',
			occlusion: { baked: ['body'], skipped: [] }
		})
		renderPanel(balancedPreset, (store) =>
			store.set(lightingAtom, { occlusion: { mode: 'baked' } })
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		expect(mocks.runPublishExportInWorker.mock.calls[0][0]).toMatchObject({
			occlusion: true
		})
		expect(saveSceneSettings).not.toHaveBeenCalled()
	})

	it('waits for a bake still drawing, rather than baking beside it', async () => {
		const lighting = { occlusion: { mode: 'baked' as const } }
		const source = {
			document: mocks.getDocument(),
			passRevision: 0,
			bakes: JSON.stringify(bakesKey(lighting))
		}
		const store = renderPanel(balancedPreset, (store) => {
			store.set(lightingAtom, lighting)
			store.set(bakePreviewAtom, { status: 'baking', source, shown: true })
		})
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await act(async () => {})
		expect(mocks.publishSceneFromGlb).not.toHaveBeenCalled()
		// The panel shows the publish while it waits, not a blank, and no save:
		// the finish it waits for stays on this device.
		expect(store.get(savePanelAtom)).toMatchObject({
			status: 'publishing',
			publish: expect.anything()
		})

		act(() =>
			store.set(bakePreviewAtom, {
				status: 'ready',
				source,
				shown: true,
				model: {} as never,
				reports: { occlusion: { baked: ['body'], skipped: [] } },
				file: PUBLISHED.slice().buffer
			})
		)
		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())
		// The encode alone: the finish drawn in the Lighting tool shipped.
		expect(mocks.runPublishExportInWorker).toHaveBeenCalledOnce()
		expect(mocks.runPublishExportInWorker.mock.calls[0][0]).toMatchObject({
			glb: PUBLISHED,
			occlusion: false
		})
	})

	// The lost finish: GPU-compressed textures switched after the bake.
	it('encodes a restored finish with the codecs switched since, without baking', async () => {
		const finish = PUBLISHED.slice().buffer
		const lighting = { occlusion: { mode: 'baked' as const } }
		renderPanel(balancedPreset, (store) => {
			store.set(lightingAtom, lighting)
			store.set(bakePreviewAtom, {
				status: 'ready',
				source: {
					document: mocks.getDocument(),
					passRevision: 0,
					bakes: JSON.stringify(bakesKey(lighting))
				},
				shown: true,
				model: {} as never,
				reports: { occlusion: { baked: ['body'], skipped: [] } },
				file: finish,
				keptAs: 's1\nsource'
			})
		})
		fireEvent.click(textureSwitch())

		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() => expect(mocks.publishSceneFromGlb).toHaveBeenCalled())

		expect(mocks.runPublishExportInWorker).toHaveBeenCalledOnce()
		expect(mocks.runPublishExportInWorker.mock.calls[0][0]).toMatchObject({
			glb: PUBLISHED,
			ktx2: false,
			occlusion: false,
			lights: false
		})
	})

	it('bakes again rather than ship a finish one of whose bakes failed', async () => {
		mocks.loadToThreeJS.mockResolvedValue({ scene: {} })
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'none',
			occlusion: { baked: ['body'], skipped: [] },
			/*
			  A reason the worker can send. Free text here made the publish's
			  own warning throw, so the publish reported failed while this test
			  passed.
			*/
			lights: {
				failed: 'unexpected',
				detail: 'The GPU reset while baking the studio lights'
			} satisfies BakePassOutcome
		})
		const store = renderPanel(balancedPreset, (store) =>
			store.set(lightingAtom, {
				occlusion: { mode: 'baked' },
				lights: [{ role: 'key', azimuth: 30 }],
				bake: { lights: true }
			})
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() =>
			expect(store.get(bakePreviewAtom)?.status).toBe('ready')
		)

		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() =>
			expect(mocks.publishSceneFromGlb).toHaveBeenCalledTimes(2)
		)
		// Bake and encode, twice: the finish with a failed bake is not reused.
		expect(mocks.runPublishExportInWorker).toHaveBeenCalledTimes(4)
		// The failed light bake is a warning on a publish that shipped.
		await waitFor(() =>
			expect(store.get(savePanelAtom)?.status).toBe('published')
		)
	})

	it('leaves the model as it is when the publish bakes nothing', async () => {
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await waitFor(() =>
			expect(store.get(savePanelAtom)?.status).toBe('published')
		)
		expect(store.get(bakePreviewAtom)).toBeNull()
		expect(mocks.loadToThreeJS).not.toHaveBeenCalled()
	})

	it('says nothing about the bake when the publish itself fails', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: PUBLISHED.slice().buffer,
			geometryCodec: 'none',
			occlusion: { failed: 'no-webgl', detail: 'Error creating WebGL context.' }
		})
		mocks.publishSceneFromGlb.mockRejectedValue(new Error('network down'))
		renderPanel(balancedPreset, (store) =>
			store.set(lightingAtom, { occlusion: { mode: 'baked' } })
		)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))

		await screen.findByText('network down')
		expect(mocks.toastWarning).not.toHaveBeenCalled()
	})

	// Revoking deletes the published GLB, so its size stops describing the scene.
	it('drops the published size when the publication is revoked', async () => {
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() =>
			expect(
				store.get(optimizationRuntimeAtom).publishedEncoding
			).not.toBeNull()
		)
		act(() => {
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				latestSceneStats: {
					currentSceneBytes: 8,
					publishedIsCurrent: true,
					live: { name: 'Chair', settings: {} }
				} as never
			}))
		})

		fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))

		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedSceneBytes: null,
			publishedEncoding: null,
			latestSceneStats: {
				currentSceneBytes: null,
				publishedIsCurrent: null,
				live: null
			}
		})
	})

	// The control reports its new state after every publish too.
	it('keeps the published size when the control reports a publish', async () => {
		const store = renderPanel(balancedPreset)
		fireEvent.click(screen.getByRole('button', { name: 'Publish Scene' }))
		await waitFor(() =>
			expect(
				store.get(optimizationRuntimeAtom).publishedEncoding
			).not.toBeNull()
		)
		act(() => {
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				latestSceneStats: { currentSceneBytes: 8 } as never
			}))
		})
		const before = store.get(optimizationRuntimeAtom)

		fireEvent.click(screen.getByRole('button', { name: 'Report published' }))

		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedSceneBytes: before.optimizedSceneBytes,
			publishedEncoding: before.publishedEncoding,
			latestSceneStats: { currentSceneBytes: 8 }
		})
	})

	// Without a publish this session, the figure on screen is a pass's own.
	it('keeps a pass’s size when a publication it never shipped is revoked', () => {
		const store = renderPanel(balancedPreset)
		act(() => {
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				optimizedSceneBytes: 5,
				publishedEncoding: null,
				latestSceneStats: { currentSceneBytes: 8 } as never
			}))
		})

		fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))

		expect(store.get(optimizationRuntimeAtom)).toMatchObject({
			optimizedSceneBytes: 5,
			latestSceneStats: { currentSceneBytes: null }
		})
	})
})

/*
  The Publish view, opened from the footer island: everything about the
  published scene as closed items, each saying in a line what is inside.
*/
describe('the Publish view', () => {
	function renderView(derivedFrom: Optimizations, isPublished = false) {
		const store = createStore()
		store.set(optimizationAtom, (state) => ({ ...state, derivedFrom }))
		render(
			<Provider store={store}>
				<PublishOptions
					sceneId="scene-1"
					projectId="project-1"
					isPublished={isPublished}
					keysApi={{} as EmbedApiKeysApi}
				/>
			</Provider>
		)
	}
	const item = (name: string) => screen.getByRole('button', { name })
	const hintOf = (name: string) =>
		document.getElementById(item(name).getAttribute('aria-describedby') ?? '')
			?.textContent

	it('shows each item closed, one heading level below the view', () => {
		renderView(balancedPreset)

		for (const name of ['Viewer', 'Advanced']) {
			expect(item(name).getAttribute('aria-expanded')).toBe('false')
			expect(screen.getByRole('heading', { name, level: 4 })).not.toBeNull()
		}
	})

	it('sums up how the viewer loads while closed, its buttons being in What visitors see', () => {
		renderView(balancedPreset)

		expect(hintOf('Viewer')).toBe('Loads right away')
	})

	it('opens on What visitors see, first', () => {
		renderView(balancedPreset)

		const visitors = item('What visitors see')
		expect(visitors.getAttribute('aria-expanded')).toBe('true')
		expect(
			visitors.compareDocumentPosition(item('Viewer')) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
	})

	it('says while closed whether phones load it faster, as the switch has it', () => {
		renderView(balancedPreset)
		expect(hintOf('Advanced')).toBe('Faster loading on phones · On')
	})

	it('says Off on the Original preset, where the switch starts off', () => {
		renderView(originalPreset)
		expect(hintOf('Advanced')).toBe('Faster loading on phones · Off')
	})

	it('follows the switch, not just the preset', () => {
		renderView(balancedPreset)
		fireEvent.click(item('Advanced'))
		fireEvent.click(screen.getByRole('switch', { name: /Faster loading/ }))
		fireEvent.click(item('Advanced'))

		expect(hintOf('Advanced')).toBe('Faster loading on phones · Off')
	})

	it('adds Access and Embed code, between Viewer and Advanced, once live', () => {
		renderView(balancedPreset, true)

		const access = screen.getByTestId('access')
		expect(
			item('Viewer').compareDocumentPosition(access) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
		expect(
			screen
				.getByTestId('embed-code')
				.compareDocumentPosition(item('Advanced')) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
	})

	it('leaves Access and Embed code out of a scene that is not live', () => {
		renderView(balancedPreset)

		expect(screen.queryByTestId('access')).toBeNull()
		expect(screen.queryByTestId('embed-code')).toBeNull()
	})
})

/*
  Moritz, 29 Nov: with nothing changed since publishing, the footer says "Up
  to date". Republish stays on: the fingerprint records what a publish asked
  for, not what it shipped. Only what changes the published file counts:
  an embed reads the settings live, so a saved setting is already on it. The
  server's fingerprint answers for the saved scene; an unsaved pass here
  changes the file too.
*/
describe('Up to date', () => {
	afterEach(() => {
		mocks.optimizerReport = null
	})

	function renderFooter(
		status: 'draft' | 'published',
		publishedIsCurrent: boolean | null,
		prepare?: (store: ReturnType<typeof createStore>) => void
	) {
		const store = createStore()
		store.set(currentSceneIdAtom, 'scene-1')
		store.set(optimizationAtom, (state) => ({
			...state,
			derivedFrom: balancedPreset
		}))
		store.set(optimizationRuntimeAtom, (state) => ({
			...state,
			latestSceneStats: {
				sceneId: 'scene-1',
				currentSceneBytes: 8,
				publishedIsCurrent
			} as never
		}))
		prepare?.(store)
		render(
			<Provider store={store}>
				<PublishActionWithRun status={status} />
			</Provider>
		)
	}
	const action = () => screen.getByRole('button', { name: 'Publish Scene' })
	const upToDate = () => screen.queryByText(UP_TO_DATE_NOTE)

	it('says so when the published file is current, and still offers Republish', () => {
		renderFooter('published', true)

		expect(upToDate()).not.toBeNull()
		// A failed bake or uncompressed textures still fingerprint as current.
		expect(action()).toBeEnabled()
	})

	it('says what a private save waits for, and names what is not live yet', () => {
		const priv = (live: unknown) => (store: ReturnType<typeof createStore>) =>
			store.set(optimizationRuntimeAtom, (state) => ({
				...state,
				latestSceneStats: {
					...state.latestSceneStats,
					savesArePrivate: true,
					live
				} as never
			}))

		renderFooter('published', true, priv(null))
		expect(screen.getByText(UP_TO_DATE_PRIVATE_NOTE)).toBeVisible()
		expect(upToDate()).toBeNull()
		cleanup()

		renderFooter('published', true, (store) =>
			priv({
				name: 'Another name',
				description: '',
				settings: store.get(sceneViewerSettingsAtom)
			})(store)
		)
		expect(screen.getByText('Not live yet: Name.')).toBeVisible()
	})

	it('stays quiet once the saved scene would ship another file', () => {
		renderFooter('published', false)

		expect(upToDate()).toBeNull()
		expect(action()).toBeEnabled()
	})

	it('stays quiet for a publish too old to compare', () => {
		renderFooter('published', null)

		expect(upToDate()).toBeNull()
	})

	it('stays quiet for an unsaved pass the server cannot see', () => {
		renderFooter('published', true, (store) =>
			store.set(optimizationRuntimeAtom, (state) => ({
				...state,
				passRevision: (state.savedPassRevision ?? 0) + 1
			}))
		)

		expect(upToDate()).toBeNull()
	})

	it('stays quiet when the optimization report differs from the saved one', () => {
		mocks.optimizerReport = { optimizedSize: 2, appliedOptimizations: [] }
		renderFooter('published', true, (store) =>
			store.set(optimizationRuntimeAtom, (state) => ({
				...state,
				lastSavedReportSignature: 'saved-report'
			}))
		)

		expect(upToDate()).toBeNull()
	})

	it('stays quiet for an unsaved GPU texture switch', () => {
		renderFooter('published', true, (store) => {
			store.set(lastSavedSettingsAtom, {
				lighting: store.get(lightingAtom),
				presentation: { compressTexturesForGpu: true }
			} as never)
			store.set(presentationAtom, (state) => ({
				...state,
				compressTexturesForGpu: false
			}))
		})

		expect(upToDate()).toBeNull()
	})

	it('ignores stats still describing the scene open before', () => {
		renderFooter('published', true, (store) =>
			store.set(currentSceneIdAtom, 'scene-2')
		)

		expect(upToDate()).toBeNull()
	})

	it('never shows for a scene that is not published', () => {
		renderFooter('draft', true)

		expect(upToDate()).toBeNull()
		expect(action()).toBeEnabled()
	})
})
