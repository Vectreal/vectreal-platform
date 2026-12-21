// @vitest-environment jsdom
/**
 * How a preview of the publish bake is made, kept to its document, and shown.
 * The bake itself runs in the publish worker, mocked here.
 */
import { format } from 'node:util'

import { act, renderHook, waitFor } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { Group } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	bakesKey,
	keptFinishKey
} from '../../../../../lib/domain/scene/studio-finish'
import {
	bakePreviewAtom,
	studioFinishPlanAtom,
	type BakePreview
} from '../../../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../../../lib/stores/scene-optimization-store'
import {
	lightingAtom,
	presentationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { WorkerRunError } from '../../../../../workers/run-worker'
import {
	drawingLabel,
	reusableFinish,
	type ShownBakeContext,
	useBakePreview,
	useDeviceFinish,
	useNextPublishFinish,
	usePublishExport,
	useShowPublishedFinish,
	useShownBake,
	useSizeExcludesStudioFinish,
	useSizeLeavesOut
} from './use-bake-preview'

import type { ReactNode } from 'react'
import type { MockInstance } from 'vitest'

const mocks = vi.hoisted(() => ({
	document: {} as object | null,
	modelFile: { name: 'chair.glb' } as object,
	runPublishExportInWorker: vi.fn(),
	rewriteStudioFinishInWorker: vi.fn(),
	loadToThreeJS: vi.fn(),
	exportDocumentGLB: vi.fn(),
	disposeModel: vi.fn(),
	reportError: vi.fn(),
	readCachedFinish: vi.fn(),
	writeCachedFinish: vi.fn()
}))

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		optimizer: { _getDocument: () => mocks.document },
		file: mocks.modelFile
	})
}))
vi.mock('@vctrl/core/model-exporter', () => ({
	ModelExporter: class {
		exportDocumentGLB = mocks.exportDocumentGLB
	}
}))
vi.mock('@vctrl/core/model-loader', () => ({
	ModelLoader: class {
		loadToThreeJS = mocks.loadToThreeJS
	}
}))
vi.mock(
	'../../../../../lib/domain/scene/client/publish-export',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		runPublishExportInWorker: mocks.runPublishExportInWorker,
		rewriteStudioFinishInWorker: mocks.rewriteStudioFinishInWorker
	})
)
vi.mock('../../../optimization/use-hold-to-compare', () => ({
	disposeModel: mocks.disposeModel
}))
vi.mock('../../../../../lib/observability/use-error-report', () => ({
	useErrorReport: mocks.reportError
}))
vi.mock('../../../../../lib/persistence/studio-finish-cache', () => ({
	readCachedFinish: mocks.readCachedFinish,
	writeCachedFinish: mocks.writeCachedFinish
}))

/** What the last render handed error tracking, if anything. */
const lastReported = () => mocks.reportError.mock.calls.at(-1)?.[0]

const report = { baked: ['body'], skipped: [] }
const litLighting = {
	lights: [{ role: 'key' as const, azimuth: 30 }],
	bake: { lights: true }
}

function setup(
	viewer: ShownBakeContext = {
		isLightingOpen: false,
		canAnimate: false,
		isAnimating: false,
		isPosed: false
	}
) {
	const store = createStore()
	store.set(lightingAtom, { occlusion: { mode: 'baked' } })
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>{children}</Provider>
	)
	// What the last render handed the viewer. `result.current` would not do:
	// renderHook updates it from an effect that runs after the hook's own.
	const rendered: { shown?: unknown } = {}
	const hook = renderHook(
		() => {
			const { model: shown, heldByPose } = useShownBake(viewer)
			rendered.shown = shown
			return {
				preview: useBakePreview(),
				publishExport: usePublishExport(),
				shown,
				heldByPose
			}
		},
		{ wrapper }
	)
	return { store, hook, rendered }
}

type Store = ReturnType<typeof createStore>

let consoleWarn: MockInstance<typeof console.warn>
beforeEach(() => {
	vi.clearAllMocks()
	mocks.document = {}
	mocks.exportDocumentGLB.mockResolvedValue({ data: new Uint8Array(4) })
	mocks.runPublishExportInWorker.mockResolvedValue({
		buffer: new ArrayBuffer(8),
		occlusion: report
	})
	mocks.rewriteStudioFinishInWorker.mockResolvedValue(null)
	mocks.loadToThreeJS.mockImplementation(async () => ({ scene: new Group() }))
	mocks.readCachedFinish.mockResolvedValue(null)
	mocks.writeCachedFinish.mockResolvedValue(true)
	consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
	/* A finish that fails is logged with its reason. That, and nothing else. */
	for (const args of consoleWarn.mock.calls) {
		expect(format(...args)).toMatch(
			/^(Studio finish failed|Rewriting the studio finish failed):/
		)
	}
})

describe('the bake preview', () => {
	it('runs the bake publishing would, and keeps its file beside the result shown', async () => {
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		const [request] = mocks.runPublishExportInWorker.mock.calls[0]
		expect(request).toEqual({
			glb: expect.any(Uint8Array),
			...hook.result.current.publishExport.finishRequest
		})
		expect(request).toMatchObject({ occlusion: true })
		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'ready',
			reports: { occlusion: report },
			file: expect.any(ArrayBuffer)
		})
		expect(hook.result.current.shown).toBeInstanceOf(Group)
	})

	it('says the model is being prepared, without a measure, while a UV set is laid out', () => {
		expect(drawingLabel({ stage: 'uvs' })).toBe('Preparing the model')
	})

	it('says which bake is drawing and how far, until the preview is ready', async () => {
		let finish: (value: unknown) => void = () => {}
		mocks.runPublishExportInWorker.mockImplementation(
			(_request, onProgress: (progress: object) => void) => {
				onProgress({ stage: 'occlusion', fraction: 0.4 })
				return new Promise((resolve) => {
					finish = resolve
				})
			}
		)
		const { hook } = setup()

		act(() => void hook.result.current.preview.bake())
		await waitFor(() =>
			expect(hook.result.current.preview.preview?.progress).toEqual({
				stage: 'occlusion',
				fraction: 0.4
			})
		)
		expect(drawingLabel(hook.result.current.preview.preview?.progress)).toBe(
			'Drawing the depth (40%)'
		)

		await act(async () =>
			finish({ buffer: new ArrayBuffer(8), occlusion: report })
		)
		await waitFor(() =>
			expect(hook.result.current.preview.preview?.status).toBe('ready')
		)
		expect(hook.result.current.preview.preview?.progress).toBeUndefined()
	})

	it('bakes the studio lights publishing would bake, and shows them', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			lights: report
		})
		const { store, hook } = setup()
		act(() => store.set(lightingAtom, litLighting))

		await act(() => hook.result.current.preview.bake())

		expect(mocks.runPublishExportInWorker).toHaveBeenCalledWith(
			expect.objectContaining({
				occlusion: false,
				lights: expect.objectContaining({
					lights: [expect.objectContaining({ role: 'key', azimuth: 30 })]
				})
			}),
			expect.any(Function)
		)
		expect(hook.result.current.preview.preview?.reports).toEqual({
			occlusion: undefined,
			lights: report
		})
		expect(hook.result.current.shown).toBeInstanceOf(Group)
	})

	it('bakes without any codec, which publish applies to the finish afterwards', async () => {
		const { store, hook } = setup()
		act(() =>
			store.set(presentationAtom, (prev) => ({
				...prev,
				compressTexturesForGpu: true
			}))
		)

		await act(() => hook.result.current.preview.bake())

		const [request] = mocks.runPublishExportInWorker.mock.calls[0]
		expect(request).toMatchObject({ ktx2: false, dracoWorthApplying: false })
		expect(request.draco).toBeUndefined()
		expect(hook.result.current.publishExport.request).toMatchObject({
			ktx2: true,
			occlusion: false,
			lights: false
		})
	})

	// Publish > GPU-compressed textures dropped a finish that took minutes.
	it('stays current when publishing would encode the textures differently', async () => {
		const { store, hook } = setup()
		await act(() => hook.result.current.preview.bake())
		const baked = hook.result.current.preview.preview
		expect(baked).not.toBeNull()

		for (const compressTexturesForGpu of [true, false]) {
			act(() =>
				store.set(presentationAtom, (prev) => ({
					...prev,
					compressTexturesForGpu
				}))
			)
			expect(hook.result.current.preview.preview).toBe(baked)
		}
	})

	it('drops a light bake once a baked light moves', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			lights: report
		})
		const { store, hook } = setup()
		act(() => store.set(lightingAtom, litLighting))
		await act(() => hook.result.current.preview.bake())

		act(() =>
			store.set(lightingAtom, {
				...litLighting,
				lights: [{ role: 'key', azimuth: 31 }]
			})
		)

		expect(hook.result.current.preview.preview).toBeNull()
		expect(hook.result.current.shown).toBeUndefined()
	})

	it('reports a failed light bake instead of showing anything', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			lights: { failed: 'gpu-reset', detail: 'GPU reset while baking body' }
		})
		const { store, hook } = setup()
		act(() => store.set(lightingAtom, litLighting))

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'failed',
			failure: { reason: 'gpu-reset', detail: 'GPU reset while baking body' }
		})
		expect(mocks.loadToThreeJS).not.toHaveBeenCalled()
		// The author can act on a reset, so it is not a fault to report.
		expect(lastReported()).toBeUndefined()
	})

	it('shows the bake that worked when the other failed, as publishing ships it', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: report,
			lights: { failed: 'gpu-reset', detail: 'GPU reset while baking body' }
		})
		const { store, hook } = setup()
		act(() =>
			store.set(lightingAtom, { ...litLighting, occlusion: { mode: 'baked' } })
		)

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'ready',
			reports: {
				occlusion: report,
				lights: { failed: 'gpu-reset', detail: 'GPU reset while baking body' }
			}
		})
		expect(hook.result.current.shown).toBeInstanceOf(Group)
	})

	it('has nothing to bake until the lighting asks for a bake', async () => {
		const { store, hook } = setup()
		act(() => store.set(lightingAtom, { occlusion: { mode: 'live' } }))

		expect(hook.result.current.preview.bakesAnything).toBe(false)
		expect(hook.result.current.preview.canBake).toBe(false)
		await act(() => hook.result.current.preview.bake())
		expect(mocks.runPublishExportInWorker).not.toHaveBeenCalled()
	})

	it('shows the model as it is when the author switches the bake off', async () => {
		const { hook } = setup()
		await act(() => hook.result.current.preview.bake())

		act(() => hook.result.current.preview.setShown(false))

		expect(hook.result.current.shown).toBeUndefined()
	})

	it('shows the bake outside the Lighting tool when nothing can pose the model, while set to baked', async () => {
		const { store, hook } = setup()
		await act(() => hook.result.current.preview.bake())
		expect(hook.result.current.shown).toBeInstanceOf(Group)

		act(() => store.set(lightingAtom, { occlusion: { mode: 'live' } }))
		expect(hook.result.current.shown).toBeUndefined()
	})

	// The finish used to show only inside the Lighting tool for any model
	// that could animate, even one standing in its bind pose.
	it('shows an animatable model baked in every tool while it rests in its bind pose', async () => {
		const { hook } = setup({
			isLightingOpen: false,
			canAnimate: true,
			isAnimating: false,
			isPosed: false
		})
		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.shown).toBeInstanceOf(Group)
		expect(hook.result.current.heldByPose).toBe(false)
	})

	it('holds the finish back outside the Lighting tool while a clip poses the model, and says so', async () => {
		const { store, hook } = setup({
			isLightingOpen: false,
			canAnimate: true,
			isAnimating: false,
			isPosed: true
		})
		await act(() => hook.result.current.preview.bake())

		expect(store.get(bakePreviewAtom)?.status).toBe('ready')
		expect(hook.result.current.shown).toBeUndefined()
		expect(hook.result.current.heldByPose).toBe(true)
	})

	it('shows an animatable model baked inside the Lighting tool while no clip plays', async () => {
		const { hook } = setup({
			isLightingOpen: true,
			canAnimate: true,
			isAnimating: false,
			isPosed: true
		})
		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.shown).toBeInstanceOf(Group)
	})

	it('shows the live model while a clip plays, even inside the Lighting tool', async () => {
		const { store, hook } = setup({
			isLightingOpen: true,
			canAnimate: true,
			isAnimating: true,
			isPosed: true
		})
		await act(() => hook.result.current.preview.bake())

		expect(store.get(bakePreviewAtom)?.status).toBe('ready')
		expect(hook.result.current.shown).toBeUndefined()
		expect(hook.result.current.heldByPose).toBe(true)
	})

	it('says nothing about the pose when the author switched the finish off', async () => {
		const { hook } = setup({
			isLightingOpen: false,
			canAnimate: true,
			isAnimating: true,
			isPosed: true
		})
		await act(() => hook.result.current.preview.bake())
		act(() => hook.result.current.preview.setShown(false))

		expect(hook.result.current.heldByPose).toBe(false)
	})

	it('drops a preview made for another optimization pass', async () => {
		const { store, hook } = setup()
		await act(() => hook.result.current.preview.bake())

		act(() =>
			store.set(optimizationRuntimeAtom, (runtime) => ({
				...runtime,
				passRevision: runtime.passRevision + 1
			}))
		)

		expect(hook.result.current.preview.preview).toBeNull()
		expect(hook.result.current.shown).toBeUndefined()
	})

	it('drops a preview made for another model', async () => {
		const { hook } = setup()
		await act(() => hook.result.current.preview.bake())

		mocks.document = {}
		hook.rerender()

		expect(hook.result.current.preview.preview).toBeNull()
		expect(hook.result.current.shown).toBeUndefined()
	})

	it('reports a failed bake instead of showing anything', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: { failed: 'no-webgl', detail: 'Error creating WebGL context.' }
		})
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'failed',
			failure: { reason: 'no-webgl', detail: 'Error creating WebGL context.' }
		})
		expect(mocks.loadToThreeJS).not.toHaveBeenCalled()
		expect(hook.result.current.shown).toBeUndefined()
	})

	it('reports a fatal failure to error tracking once, by its reason and detail', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: { failed: 'no-webgl', detail: 'Error creating WebGL context.' }
		})
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())
		const reported = lastReported()
		act(() => hook.result.current.preview.setShown(false))

		expect(reported).toBeInstanceOf(Error)
		expect(reported.message).toBe(
			'Studio finish no-webgl: Error creating WebGL context.'
		)
		expect(mocks.reportError).toHaveBeenLastCalledWith(
			reported,
			'client-fallback'
		)
		// Hiding the preview is not a new failure.
		expect(lastReported()).toBe(reported)
	})

	it('reports a fatal bake that failed beside one that worked', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: report,
			lights: { failed: 'unexpected', detail: 'undefined is not a function' }
		})
		const { store, hook } = setup()
		act(() =>
			store.set(lightingAtom, { ...litLighting, occlusion: { mode: 'baked' } })
		)

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview?.status).toBe('ready')
		expect(lastReported()?.message).toBe(
			'Studio finish unexpected: undefined is not a function'
		)
	})

	it('reports a UV layout that failed once, while the bakes it did not cost are shown', async () => {
		const detail = 'Failed to fetch dynamically imported module'
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: {
				baked: ['body'],
				skipped: [{ material: 'trim', reason: 'tiling-uvs' }]
			},
			uvLayoutFailure: detail
		})
		const { store, hook } = setup()
		act(() => store.set(lightingAtom, { occlusion: { mode: 'baked' } }))

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview?.status).toBe('ready')
		// The hook sees the same report on every render: one distinct error.
		const reported = new Set(
			mocks.reportError.mock.calls
				.map(([error]) => error)
				.filter((error) => error !== undefined)
		)
		expect([...reported].map((error) => error.message)).toEqual([
			`Studio finish unexpected: ${detail}`
		])
	})

	it('names every fatal failure of a run in its one report', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: { failed: 'no-webgl', detail: 'no context' },
			lights: { failed: 'unexpected', detail: 'undefined is not a function' }
		})
		const { store, hook } = setup()
		act(() =>
			store.set(lightingAtom, { ...litLighting, occlusion: { mode: 'baked' } })
		)

		await act(() => hook.result.current.preview.bake())

		expect(lastReported()?.message).toBe(
			'Studio finish no-webgl: no context; unexpected: undefined is not a function'
		)
	})

	it('reports a fatal failure of the second bake when the first failed for a reason the author can fix', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: { failed: 'gpu-reset', detail: 'reset' },
			lights: { failed: 'unexpected', detail: 'undefined is not a function' }
		})
		const { store, hook } = setup()
		act(() =>
			store.set(lightingAtom, { ...litLighting, occlusion: { mode: 'baked' } })
		)

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'failed',
			failure: { reason: 'gpu-reset' }
		})
		expect(lastReported()?.message).toBe(
			'Studio finish unexpected: undefined is not a function'
		)
	})

	it('says the browser stopped the drawing when the worker crashed twice, and reports it', async () => {
		mocks.runPublishExportInWorker.mockRejectedValue(
			new WorkerRunError('crashed', 'Publish worker crashed')
		)
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'failed',
			failure: { reason: 'worker-stopped', detail: 'Publish worker crashed' }
		})
	})

	it('says the export ran out of time when the worker timed out', async () => {
		mocks.runPublishExportInWorker.mockRejectedValue(
			new WorkerRunError('timed-out', 'Publishing timed out after 600s')
		)
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview?.failure?.reason).toBe(
			'timed-out'
		)
	})

	it('says the model could not be prepared when it cannot be exported', async () => {
		mocks.exportDocumentGLB.mockRejectedValue(new Error('Invalid accessor'))
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview).toMatchObject({
			status: 'failed',
			failure: { reason: 'unprepared', detail: 'Invalid accessor' }
		})
		expect(mocks.runPublishExportInWorker).not.toHaveBeenCalled()
	})

	it('says the model could not be prepared when the baked file will not load', async () => {
		mocks.loadToThreeJS.mockRejectedValue(new Error('Unexpected end of GLB'))
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview?.failure).toEqual({
			reason: 'unprepared',
			detail: 'Unexpected end of GLB'
		})
	})

	it('keeps lower detail on the bake’s report, never in the lighting', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: { ...report, recovered: 'lower-detail' }
		})
		const { store, hook } = setup()
		const lighting = store.get(lightingAtom)

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview?.reports?.occlusion).toEqual({
			...report,
			recovered: 'lower-detail'
		})
		expect(store.get(lightingAtom)).toBe(lighting)
		expect(hook.result.current.publishExport.finishRequest).toMatchObject({
			occlusion: true
		})
		expect(hook.result.current.shown).toBeInstanceOf(Group)
	})

	it('frees a bake that finishes after a newer one started', async () => {
		let finishFirst: (value: unknown) => void = () => {}
		mocks.runPublishExportInWorker.mockImplementationOnce(
			() => new Promise((resolve) => (finishFirst = resolve))
		)
		const { store, hook } = setup()

		let first: Promise<void> = Promise.resolve()
		act(() => {
			first = hook.result.current.preview.bake()
		})
		await act(() => hook.result.current.preview.bake())
		const latest = store.get(bakePreviewAtom)?.model

		await act(async () => {
			finishFirst({ buffer: new ArrayBuffer(8), occlusion: report })
			await first
		})

		await waitFor(() => expect(mocks.disposeModel).toHaveBeenCalled())
		expect(store.get(bakePreviewAtom)?.model).toBe(latest)
		expect(mocks.disposeModel).not.toHaveBeenCalledWith(latest)
	})

	it('waits for an optimization pass to finish before it bakes', async () => {
		const { store, hook } = setup()
		act(() =>
			store.set(optimizationRuntimeAtom, (runtime) => ({
				...runtime,
				isPending: true
			}))
		)

		expect(hook.result.current.preview.canBake).toBe(false)
		await act(() => hook.result.current.preview.bake())
		expect(mocks.runPublishExportInWorker).not.toHaveBeenCalled()
	})

	it('clears and frees a preview once it has gone stale', async () => {
		const { store, hook } = setup()
		await act(() => hook.result.current.preview.bake())
		const baked = store.get(bakePreviewAtom)?.model

		act(() =>
			store.set(optimizationRuntimeAtom, (runtime) => ({
				...runtime,
				passRevision: runtime.passRevision + 1
			}))
		)

		await waitFor(() => expect(store.get(bakePreviewAtom)).toBeNull())
		expect(mocks.disposeModel).toHaveBeenCalledWith(baked)
	})

	describe('a finish whose model changed in what no bake reads', () => {
		const finishInput = { signature: 'read', occlusion: true, lights: false }
		const bakeWithInput = async (hook: ReturnType<typeof setup>['hook']) => {
			mocks.runPublishExportInWorker.mockResolvedValueOnce({
				buffer: new ArrayBuffer(8),
				occlusion: report,
				finishInput
			})
			await act(() => hook.result.current.preview.bake())
		}
		const newDocument = (store: Store) =>
			act(() => {
				mocks.document = {}
				store.set(optimizationRuntimeAtom, (runtime) => ({
					...runtime,
					passRevision: runtime.passRevision + 1
				}))
			})

		it('is rewritten in the worker and stays, instead of being baked again', async () => {
			const { store, hook } = setup()
			await bakeWithInput(hook)
			const baked = store.get(bakePreviewAtom)?.file
			const rewritten = new ArrayBuffer(16)
			mocks.rewriteStudioFinishInWorker.mockResolvedValueOnce(rewritten)

			newDocument(store)

			await waitFor(() =>
				expect(store.get(bakePreviewAtom)?.status).toBe('ready')
			)
			expect(mocks.rewriteStudioFinishInWorker).toHaveBeenCalledWith(
				{
					finish: baked,
					working: new Uint8Array(4),
					input: finishInput
				},
				expect.any(AbortSignal)
			)
			const preview = store.get(bakePreviewAtom)
			expect(preview?.file).toBe(rewritten)
			expect(preview?.source.document).toBe(mocks.document)
			expect(preview?.reports).toEqual({ occlusion: report, lights: undefined })
			expect(preview?.finishInput).toEqual(finishInput)
			expect(mocks.runPublishExportInWorker).toHaveBeenCalledTimes(1)
		})

		it('is rewritten again, from its own file, when the model changes mid-rewrite', async () => {
			const { store, hook } = setup()
			await bakeWithInput(hook)
			const baked = store.get(bakePreviewAtom)?.file
			let first: (value: ArrayBuffer | null) => void = () => {}
			mocks.rewriteStudioFinishInWorker
				.mockImplementationOnce(
					() => new Promise((resolve) => (first = resolve))
				)
				.mockResolvedValueOnce(new ArrayBuffer(32))

			newDocument(store)
			await waitFor(() =>
				expect(mocks.rewriteStudioFinishInWorker).toHaveBeenCalledTimes(1)
			)
			newDocument(store)

			await waitFor(() =>
				expect(store.get(bakePreviewAtom)?.file?.byteLength).toBe(32)
			)
			expect(mocks.rewriteStudioFinishInWorker).toHaveBeenCalledTimes(2)
			expect(mocks.rewriteStudioFinishInWorker.mock.calls[1][0].finish).toBe(
				baked
			)
			// The one it superseded is stopped, its worker with it.
			expect(mocks.rewriteStudioFinishInWorker.mock.calls[0][1].aborted).toBe(
				true
			)
			expect(mocks.rewriteStudioFinishInWorker.mock.calls[1][1].aborted).toBe(
				false
			)
			// The rewrite it superseded lands for an old document, and is dropped.
			await act(async () => first(new ArrayBuffer(16)))
			expect(store.get(bakePreviewAtom)?.file?.byteLength).toBe(32)
			expect(store.get(bakePreviewAtom)?.source.document).toBe(mocks.document)
		})

		it('is cleared when the worker says a bake would read something new', async () => {
			const { store, hook } = setup()
			await bakeWithInput(hook)

			newDocument(store)

			await waitFor(() => expect(store.get(bakePreviewAtom)).toBeNull())
			expect(mocks.rewriteStudioFinishInWorker).toHaveBeenCalledTimes(1)
		})

		it('waits for a pass to land before rewriting', async () => {
			const { store, hook } = setup()
			await bakeWithInput(hook)
			act(() =>
				store.set(optimizationRuntimeAtom, (runtime) => ({
					...runtime,
					isPending: true,
					passRevision: runtime.passRevision + 1
				}))
			)
			await act(async () => {})
			expect(mocks.rewriteStudioFinishInWorker).not.toHaveBeenCalled()
			expect(store.get(bakePreviewAtom)).not.toBeNull()

			act(() =>
				store.set(optimizationRuntimeAtom, (runtime) => ({
					...runtime,
					isPending: false
				}))
			)
			await waitFor(() =>
				expect(mocks.rewriteStudioFinishInWorker).toHaveBeenCalledTimes(1)
			)
		})

		it('is cleared, not rewritten, once the lighting asks for other bakes', async () => {
			const { store, hook } = setup()
			await bakeWithInput(hook)

			act(() => store.set(lightingAtom, litLighting))

			await waitFor(() => expect(store.get(bakePreviewAtom)).toBeNull())
			expect(mocks.rewriteStudioFinishInWorker).not.toHaveBeenCalled()
		})
	})

	it('frees a replaced bake only after the viewer has let go of it', async () => {
		const { store, hook, rendered } = setup()
		await act(() => hook.result.current.preview.bake())
		const first = store.get(bakePreviewAtom)?.model

		let finish: (value: unknown) => void = () => {}
		mocks.runPublishExportInWorker.mockImplementationOnce(
			() => new Promise((resolve) => (finish = resolve))
		)
		const drawnWhenFreed: unknown[] = []
		mocks.disposeModel.mockImplementation(() =>
			drawnWhenFreed.push(rendered.shown)
		)
		let second: Promise<void> = Promise.resolve()
		act(() => {
			second = hook.result.current.preview.bake()
		})

		expect(mocks.disposeModel).toHaveBeenCalledWith(first)
		// The render that dropped it had already committed when it was freed.
		expect(drawnWhenFreed).toEqual([undefined])

		await waitFor(() =>
			expect(mocks.runPublishExportInWorker).toHaveBeenCalledTimes(2)
		)
		await act(async () => {
			finish({ buffer: new ArrayBuffer(8), occlusion: report })
			await second
		})
		expect(hook.result.current.shown).not.toBe(first)
	})

	it('frees the bake when the publisher closes', async () => {
		const { store, hook } = setup()
		await act(() => hook.result.current.preview.bake())
		const baked = store.get(bakePreviewAtom)?.model

		hook.unmount()

		expect(mocks.disposeModel).toHaveBeenCalledWith(baked)
		expect(store.get(bakePreviewAtom)).toBeNull()
	})

	it('keeps the model as it is when the bake changed nothing', async () => {
		mocks.runPublishExportInWorker.mockResolvedValue({
			buffer: new ArrayBuffer(8),
			occlusion: {
				baked: [],
				skipped: [{ material: 'body', reason: 'skinned' }]
			}
		})
		const { hook } = setup()

		await act(() => hook.result.current.preview.bake())

		expect(hook.result.current.preview.preview?.status).toBe('ready')
		expect(hook.result.current.shown).toBeUndefined()
	})

	it('cannot bake without a model', () => {
		mocks.document = null
		const { hook } = setup()

		expect(hook.result.current.preview.canBake).toBe(false)
	})
})

describe('showing what a publish exported', () => {
	const outcome = { buffer: new ArrayBuffer(8), occlusion: report }
	const show = (current: BakePreview | null) => {
		const store = createStore()
		store.set(bakePreviewAtom, current)
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
		const { result } = renderHook(() => useShowPublishedFinish(), { wrapper })
		return { store, show: result.current }
	}
	const source = { document: {}, passRevision: 0, bakes: 'published' }

	it('leaves a preview of other lights, asked for since, in place', async () => {
		const newer: BakePreview = {
			status: 'baking',
			source: { ...source, bakes: 'moved a light' },
			shown: true
		}
		const { store, show: showFinish } = show(newer)

		await act(() => showFinish(source, outcome as never))

		expect(store.get(bakePreviewAtom)).toBe(newer)
		expect(mocks.disposeModel).toHaveBeenCalledOnce()
	})

	it('keeps a preview of the same export hidden when the author hid it', async () => {
		const { store, show: showFinish } = show({
			status: 'ready',
			source,
			shown: false
		})

		await act(() => showFinish(source, outcome as never))

		expect(store.get(bakePreviewAtom)).toMatchObject({
			status: 'ready',
			shown: false,
			file: outcome.buffer
		})
	})
	it('shows a publish whose every bake failed as a failed preview, with why', async () => {
		const failedOutcome = {
			buffer: new ArrayBuffer(8),
			occlusion: { failed: 'no-webgl', detail: 'Error creating WebGL context.' }
		}
		const { store, show: showFinish } = show(null)

		await act(() => showFinish(source, failedOutcome as never))

		expect(store.get(bakePreviewAtom)).toMatchObject({
			status: 'failed',
			source,
			failure: { reason: 'no-webgl', detail: 'Error creating WebGL context.' }
		})
	})

	it('leaves a newer request in place when a published finish failed', async () => {
		const newer: BakePreview = {
			status: 'baking',
			source: { ...source, bakes: 'moved a light' },
			shown: true
		}
		const { store, show: showFinish } = show(newer)

		await act(() =>
			showFinish(source, {
				buffer: new ArrayBuffer(8),
				occlusion: { failed: 'unexpected', detail: 'x' }
			} as never)
		)

		expect(store.get(bakePreviewAtom)).toBe(newer)
	})
})

describe('the finish publish encodes rather than bakes again', () => {
	const source = { document: {}, passRevision: 0, bakes: 'k' }
	const file = new ArrayBuffer(8)

	it('is a finish restored from this device', () => {
		expect(
			reusableFinish({
				status: 'ready',
				source,
				shown: true,
				reports: { occlusion: report },
				file,
				keptAs: 'read\nbakes'
			})
		).toEqual({ bytes: file, reports: { occlusion: report } })
	})

	it('is none when a bake in it failed, which baking again may fix', () => {
		expect(
			reusableFinish({
				status: 'ready',
				source,
				shown: true,
				reports: {
					occlusion: report,
					lights: { failed: 'unexpected', detail: 'x' }
				},
				file
			})
		).toBeUndefined()
	})
})

describe('the finish the next publish ships, for the size shown', () => {
	function renderNext(lighting: object, prepare = (_: Store) => {}) {
		const store = createStore()
		store.set(lightingAtom, lighting)
		prepare(store)
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
		const { result } = renderHook(
			() => ({
				finish: useNextPublishFinish(),
				excludes: useSizeExcludesStudioFinish(),
				leavesOut: useSizeLeavesOut()
			}),
			{ wrapper }
		)
		return result
	}
	const projected = (store: Store) =>
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 900
		}))
	const drawn =
		(
			lighting: object,
			file: ArrayBuffer,
			reports: BakePreview['reports'] = { occlusion: report }
		) =>
		(store: Store) =>
			store.set(bakePreviewAtom, {
				status: 'ready',
				source: {
					document: mocks.document,
					passRevision: 0,
					bakes: JSON.stringify(bakesKey(lighting as never))
				},
				shown: true,
				reports,
				file
			})

	it('is none when publish bakes nothing, and the size leaves nothing out', () => {
		const result = renderNext({ occlusion: { mode: 'off' } }, projected)
		expect(result.current.finish).toBeNull()
		expect(result.current.excludes).toBe(false)
	})

	it('is the drawn finish publish encodes, which the size then includes', () => {
		const lighting = { occlusion: { mode: 'baked' } }
		const file = new ArrayBuffer(8)
		const result = renderNext(lighting, (store) => {
			projected(store)
			drawn(lighting, file)(store)
		})
		expect(result.current.finish?.bytes).toBe(file)
		expect(result.current.excludes).toBe(false)
	})

	// Publish bakes again over a finish whose bake failed, so it is not the one
	// the size measures.
	it('is one not drawn yet over a finish whose bake failed', () => {
		const lighting = { occlusion: { mode: 'baked' } }
		const result = renderNext(lighting, (store) => {
			projected(store)
			drawn(lighting, new ArrayBuffer(8), {
				occlusion: { failed: 'unexpected', detail: 'x' }
			} as never)(store)
		})
		expect(result.current.finish?.bytes).toBeNull()
		expect(result.current.excludes).toBe(true)
	})

	// Publish encodes a current finish whatever the plan says since: one drawn
	// before the plan landed with nothing to bake is still what ships.
	it('is a drawn finish even once the plan finds nothing to bake', () => {
		const lighting = { occlusion: { mode: 'baked' } }
		const file = new ArrayBuffer(8)
		const result = renderNext(lighting, (store) => {
			drawn(lighting, file)(store)
			store.set(studioFinishPlanAtom, {
				source: { document: mocks.document, passRevision: 0 },
				plan: {
					occlusion: { baked: [], skipped: [] },
					lights: { baked: [], skipped: [] }
				},
				inputs: { occlusion: 'o', lights: 'l', both: 'b' }
			})
		})
		expect(result.current.finish?.bytes).toBe(file)
	})

	it('is one not drawn yet, which a projected size leaves out', () => {
		const result = renderNext({ occlusion: { mode: 'baked' } }, projected)
		expect(result.current.finish).toEqual({
			key: JSON.stringify(bakesKey({ occlusion: { mode: 'baked' } })),
			bytes: null
		})
		expect(result.current.excludes).toBe(true)
		expect(result.current.leavesOut).toEqual(['studio finish'])
	})

	it('leaves the size of a published file unmarked', () => {
		const result = renderNext({ occlusion: { mode: 'baked' } }, (store) =>
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				optimizedSceneBytes: 900,
				publishedEncoding: { textures: 'ktx2' } as never
			}))
		)
		expect(result.current.excludes).toBe(false)
	})
})

describe('the finish this device keeps', () => {
	const lighting = { occlusion: { mode: 'baked' as const } }
	const bakes = JSON.stringify(bakesKey(lighting))
	// What its bakes read, kept with it so it is found again and rewritten.
	const finishInput = { signature: 'read', occlusion: true, lights: false }
	// What the plan says each set of bakes would read from the model on screen.
	const inputs = { occlusion: 'read', lights: 'read-lights', both: 'read-both' }
	const kept = () => ({
		reports: { occlusion: report },
		file: new ArrayBuffer(8),
		finishInput
	})
	const viewer = {
		isLightingOpen: false,
		canAnimate: false,
		isAnimating: false,
		isPosed: false
	}

	const planned = (store: Store) =>
		store.set(studioFinishPlanAtom, {
			source: { document: mocks.document, passRevision: 0 },
			plan: { occlusion: report, lights: { baked: [], skipped: [] } },
			inputs
		} as never)

	// The publisher route and layout as they run it: no scene saved, none named.
	const mount = (prepare: (store: Store) => void = () => {}) => {
		const store = createStore()
		store.set(lightingAtom, lighting)
		planned(store)
		prepare(store)
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
		const hook = renderHook(
			() => {
				useShownBake(viewer)
				useDeviceFinish()
			},
			{ wrapper }
		)
		return { store, hook }
	}

	const drawn = (file = new ArrayBuffer(8)): BakePreview => ({
		status: 'ready',
		source: { document: mocks.document, passRevision: 0, bakes },
		shown: true,
		model: new Group(),
		reports: { occlusion: report },
		file,
		finishInput
	})

	const writtenKey = () => mocks.writeCachedFinish.mock.calls[0]?.[0]

	it('keeps a finish as soon as it is drawn, for a scene never saved', async () => {
		const file = new ArrayBuffer(8)

		const { store } = mount((store) => store.set(bakePreviewAtom, drawn(file)))

		await waitFor(() => expect(mocks.writeCachedFinish).toHaveBeenCalledOnce())
		expect(mocks.writeCachedFinish).toHaveBeenCalledWith(expect.any(String), {
			reports: { occlusion: report },
			file,
			finishInput
		})
		// Showing or hiding it is no reason to write it again.
		await act(async () =>
			store.set(bakePreviewAtom, (now) => now && { ...now, shown: false })
		)
		expect(mocks.writeCachedFinish).toHaveBeenCalledOnce()
	})

	// The plan answers what it is looked up by, whatever the bake recorded:
	// both bakes run before the plan said the lights could take nothing, or
	// a layout given up for time, read otherwise than planned.
	it('keeps a finish drawn before the plan landed under the key it is looked up by', async () => {
		const { store } = mount((store) => {
			store.set(studioFinishPlanAtom, null)
			store.set(bakePreviewAtom, {
				...drawn(),
				finishInput: { signature: 'read-both', occlusion: true, lights: true }
			})
		})
		await act(async () => {})
		expect(mocks.writeCachedFinish).not.toHaveBeenCalled()

		await act(async () => planned(store))

		await waitFor(() =>
			expect(mocks.writeCachedFinish).toHaveBeenCalledWith(
				keptFinishKey(inputs.occlusion, bakes),
				expect.objectContaining({
					finishInput: expect.objectContaining({ signature: 'read-both' })
				})
			)
		)
	})

	it('restores it on the next open, written onto the model as it is now, without baking', async () => {
		const first = mount((store) => store.set(bakePreviewAtom, drawn()))
		await waitFor(() => expect(mocks.writeCachedFinish).toHaveBeenCalled())
		first.hook.unmount()
		const key = writtenKey()
		const rewritten = new ArrayBuffer(16)
		mocks.readCachedFinish.mockResolvedValue(kept())
		mocks.rewriteStudioFinishInWorker.mockResolvedValue(rewritten)
		mocks.writeCachedFinish.mockClear()

		const { store } = mount()

		await waitFor(() =>
			expect(store.get(bakePreviewAtom)).toMatchObject({
				status: 'ready',
				source: { document: mocks.document, bakes },
				file: rewritten,
				finishInput
			})
		)
		// Looked up under the key it was written under.
		expect(mocks.readCachedFinish).toHaveBeenCalledWith(key)
		expect(mocks.rewriteStudioFinishInWorker).toHaveBeenCalledWith(
			expect.objectContaining({ input: finishInput }),
			expect.anything()
		)
		expect(mocks.runPublishExportInWorker).not.toHaveBeenCalled()
		// Kept already, so restoring it writes nothing.
		expect(mocks.writeCachedFinish).not.toHaveBeenCalled()
	})

	it('brings a finish back when it is turned off and on again, without baking', async () => {
		// Opened with nothing kept, then drawn.
		const { store } = mount()
		await waitFor(() => expect(mocks.readCachedFinish).toHaveBeenCalledOnce())
		await act(async () => store.set(bakePreviewAtom, drawn()))
		await waitFor(() => expect(mocks.writeCachedFinish).toHaveBeenCalled())
		const key = writtenKey()
		mocks.readCachedFinish.mockImplementation(async (asked: string) =>
			asked === key ? kept() : null
		)
		mocks.rewriteStudioFinishInWorker.mockResolvedValue(new ArrayBuffer(16))

		await act(async () => store.set(lightingAtom, {}))
		await waitFor(() => expect(store.get(bakePreviewAtom)).toBeNull())
		await act(async () => store.set(lightingAtom, lighting))

		await waitFor(() =>
			expect(store.get(bakePreviewAtom)).toMatchObject({
				status: 'ready',
				source: { document: mocks.document, bakes }
			})
		)
		expect(mocks.runPublishExportInWorker).not.toHaveBeenCalled()
	})

	it('looks up nothing until the plan says what the bakes read', async () => {
		mocks.readCachedFinish.mockResolvedValue(kept())

		const { store } = mount((store) => store.set(studioFinishPlanAtom, null))
		await act(async () => {})

		expect(mocks.readCachedFinish).not.toHaveBeenCalled()
		expect(store.get(bakePreviewAtom)).toBeNull()
	})

	it('looks nothing up while a preview is on screen', async () => {
		mocks.readCachedFinish.mockResolvedValue(kept())

		mount((store) => store.set(bakePreviewAtom, drawn()))
		await act(async () => {})

		expect(mocks.readCachedFinish).not.toHaveBeenCalled()
	})

	it('looks a key up once: a finish cleared later is not brought back', async () => {
		mocks.readCachedFinish.mockResolvedValue(kept())
		mocks.rewriteStudioFinishInWorker.mockResolvedValue(new ArrayBuffer(16))

		const { store } = mount()
		await waitFor(() =>
			expect(store.get(bakePreviewAtom)).toMatchObject({ status: 'ready' })
		)
		await act(async () => store.set(bakePreviewAtom, null))

		expect(mocks.readCachedFinish).toHaveBeenCalledTimes(1)
		expect(store.get(bakePreviewAtom)).toBeNull()
	})

	it('restores nothing a newer preview has taken the place of', async () => {
		let answer: (row: ReturnType<typeof kept>) => void = () => {}
		mocks.readCachedFinish.mockImplementation(
			() => new Promise((resolve) => (answer = resolve))
		)
		const { store } = mount()
		await waitFor(() => expect(mocks.readCachedFinish).toHaveBeenCalled())
		const newer = drawn()

		await act(async () => store.set(bakePreviewAtom, newer))
		await act(async () => answer(kept()))

		expect(store.get(bakePreviewAtom)).toMatchObject({
			file: newer.file,
			model: newer.model
		})
	})

	it('keeps neither a finish a bake failed in nor one that drew nothing', async () => {
		mount((store) =>
			store.set(bakePreviewAtom, {
				...drawn(),
				reports: { occlusion: { baked: [], skipped: [] } }
			})
		)
		await act(async () => {})

		expect(mocks.writeCachedFinish).not.toHaveBeenCalled()
	})

	it('writes a finish once while the write is still under way', async () => {
		let finishWrite: (kept: boolean) => void = () => {}
		mocks.writeCachedFinish.mockImplementation(
			() => new Promise((resolve) => (finishWrite = resolve))
		)

		const { store } = mount((store) => store.set(bakePreviewAtom, drawn()))
		await waitFor(() => expect(mocks.writeCachedFinish).toHaveBeenCalled())
		await act(async () =>
			store.set(bakePreviewAtom, (now) => now && { ...now, shown: false })
		)
		await act(async () => finishWrite(true))

		expect(mocks.writeCachedFinish).toHaveBeenCalledOnce()
	})

	it('tries a write the device refused only once', async () => {
		mocks.writeCachedFinish.mockResolvedValue(false)

		const { store } = mount((store) => store.set(bakePreviewAtom, drawn()))

		await waitFor(() => expect(mocks.writeCachedFinish).toHaveBeenCalled())
		await act(async () =>
			store.set(bakePreviewAtom, (now) => now && { ...now, shown: false })
		)
		expect(mocks.writeCachedFinish).toHaveBeenCalledOnce()
	})
})
