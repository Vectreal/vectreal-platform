// @vitest-environment jsdom
/**
 * The size the publisher shows is what publish would ship for the document on
 * screen, measured by publish's own export. A published scene whose document
 * is the saved one shows the file visitors get instead.
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	balancedPreset,
	originalPreset
} from '../../../constants/optimizations'
import { resolvePublishGeometryOptions } from '../../../lib/domain/scene/client/publish-export'
import {
	lastSavedSettingsAtom,
	processAtom
} from '../../../lib/stores/publisher-config-store'
import {
	optimizationAtom,
	optimizationRuntimeAtom
} from '../../../lib/stores/scene-optimization-store'
import {
	lightingAtom,
	presentationAtom
} from '../../../lib/stores/scene-settings-store'
import {
	nextPublishModelBytes,
	useDownloadExtras,
	useLiveDownloadBytes,
	usePublishedFileIsCurrent,
	usePublishSizeProjection,
	useSizeExcludesTextureEncoding,
	type NextPublishFinish
} from './use-publish-size-projection'

import type {
	PublishedEncoding,
	SceneOptimizationRuntimeState
} from '../../../types/scene-optimization'
import type { DracoCompressionReport } from '@vctrl/core'

const projectPublishedGlbBytes = vi.hoisted(() => vi.fn())
vi.mock(
	'../../../lib/domain/scene/client/publish-export',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		projectPublishedGlbBytes
	})
)

const optimizerState = vi.hoisted(() => ({ isReady: true }))
const WORKING = new Uint8Array([7, 7, 7])
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		status: 'ready',
		loadId: 1,
		optimizer: {
			isReady: optimizerState.isReady,
			getModel: async () => WORKING
		}
	})
}))

function createDeferred<T>() {
	let resolve: (value: T) => void = () => {}
	const promise = new Promise<T>((done) => (resolve = done))
	return { promise, resolve }
}

const runtime = () => store.get(optimizationRuntimeAtom)
const setRuntime = (patch: Partial<SceneOptimizationRuntimeState>) =>
	act(() =>
		store.set(optimizationRuntimeAtom, (prev) => ({ ...prev, ...patch }))
	)

let store: ReturnType<typeof createStore>

function renderProjection(initialFinish: NextPublishFinish | null = null) {
	const wrapper = ({ children }: { children: ReactNode }) =>
		createElement(Provider, { store }, children)
	return renderHook(
		(props?: { finish: NextPublishFinish | null }) =>
			usePublishSizeProjection(props?.finish ?? initialFinish),
		{ wrapper, initialProps: { finish: initialFinish } }
	)
}

beforeEach(() => {
	store = createStore()
	store.set(optimizationAtom, (prev) => ({
		...prev,
		derivedFrom: balancedPreset
	}))
	optimizerState.isReady = true
	projectPublishedGlbBytes.mockReset()
	projectPublishedGlbBytes.mockResolvedValue(861)
})

describe('usePublishSizeProjection', () => {
	it('measures an opened scene as publish would encode it', async () => {
		const dracoReport = { isWorthApplying: false } as DracoCompressionReport
		store.set(optimizationRuntimeAtom, (prev) => ({ ...prev, dracoReport }))
		renderProjection()

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
		expect(projectPublishedGlbBytes).toHaveBeenCalledWith(
			WORKING,
			resolvePublishGeometryOptions(balancedPreset, dracoReport)
		)
		expect(projectPublishedGlbBytes.mock.calls[0][1].dracoWorthApplying).toBe(
			false
		)
		expect(runtime().isProjectingSceneBytes).toBe(false)
	})

	// Publish encodes a drawn finish rather than the working model, so that is
	// what is measured; one not drawn yet is measured once it is.
	it('measures the studio finish publish ships, once one is drawn', async () => {
		const undrawn = { key: 'k', bytes: null }
		const { rerender } = renderProjection(undrawn)
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
		expect(projectPublishedGlbBytes.mock.calls[0][0]).toBe(WORKING)

		projectPublishedGlbBytes.mockResolvedValue(990)
		const finish = new Uint8Array([1, 2, 3, 4]).buffer
		rerender({ finish: { key: 'k', bytes: finish } })

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(990))
		expect(projectPublishedGlbBytes).toHaveBeenCalledTimes(2)
		expect(projectPublishedGlbBytes.mock.calls[1][0]).toEqual(
			new Uint8Array(finish)
		)

		// Turned off, publish ships the working model again.
		projectPublishedGlbBytes.mockResolvedValue(861)
		rerender({ finish: null })
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
		expect(projectPublishedGlbBytes.mock.calls[2][0]).toBe(WORKING)
	})

	it('waits for the optimizer to hold the document', async () => {
		optimizerState.isReady = false
		const { rerender } = renderProjection()
		expect(projectPublishedGlbBytes).not.toHaveBeenCalled()

		optimizerState.isReady = true
		rerender()

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
	})

	it('says it is measuring until the figure lands', async () => {
		const pending = createDeferred<number>()
		projectPublishedGlbBytes.mockReturnValue(pending.promise)
		renderProjection()

		await waitFor(() => expect(runtime().isProjectingSceneBytes).toBe(true))
		await act(async () => pending.resolve(861))

		expect(runtime()).toMatchObject({
			isProjectingSceneBytes: false,
			optimizedSceneBytes: 861
		})
	})

	it('keeps the size a publish recorded while the document is the saved one', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never
		}))
		renderProjection()
		await act(async () => {})

		expect(projectPublishedGlbBytes).not.toHaveBeenCalled()
		expect(runtime().optimizedSceneBytes).toBeNull()
	})

	// The server's answer for the saved scene: a save that changed the model
	// leaves the published file behind, and a reload reads the same answer.
	it('replaces a published size once the saved scene no longer matches it', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never,
			optimizedSceneBytes: 995,
			publishedEncoding: { geometryCodec: 'draco' } as PublishedEncoding
		}))
		renderProjection()
		await act(async () => {})
		expect(projectPublishedGlbBytes).not.toHaveBeenCalled()

		setRuntime({
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: false
			} as never
		})

		await waitFor(() =>
			expect(runtime()).toMatchObject({
				optimizedSceneBytes: 861,
				publishedEncoding: null
			})
		)
	})

	it('opens a scene saved since its publish on the projection', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: false
			} as never
		}))
		renderProjection()

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
	})

	// Settings reach an embed live once saved, so an unsaved one leaves the
	// published file what visitors get.
	it('keeps a published size through an unsaved settings edit', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never
		}))
		renderProjection()
		act(() =>
			store.set(processAtom, (prev) => ({ ...prev, hasUnsavedChanges: true }))
		)
		await act(async () => {})

		expect(projectPublishedGlbBytes).not.toHaveBeenCalled()
		expect(runtime().optimizedSceneBytes).toBeNull()
	})

	// The GPU texture switch is a setting, but it changes the published file.
	it('measures again once the GPU texture switch is changed, and not once it is set back', async () => {
		store.set(lastSavedSettingsAtom, { presentation: {} } as never)
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never
		}))
		renderProjection()
		await act(async () => {})
		expect(projectPublishedGlbBytes).not.toHaveBeenCalled()

		act(() =>
			store.set(presentationAtom, (prev) => ({
				...prev,
				compressTexturesForGpu: false
			}))
		)
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))

		act(() =>
			store.set(presentationAtom, (prev) => ({
				...prev,
				compressTexturesForGpu: undefined
			}))
		)
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBeNull())
	})

	// The bakes ship inside the file, so an unsaved change to them leaves the
	// published one behind; a live light does not.
	it('reads the published file as behind once a baked light moves unsaved', async () => {
		const key = { role: 'key' as const, azimuth: 30 }
		const baked = { lights: [key], bake: { lights: true } }
		store.set(lastSavedSettingsAtom, {
			presentation: {},
			lighting: baked
		} as never)
		store.set(lightingAtom, baked)
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never
		}))
		const wrapper = ({ children }: { children: ReactNode }) =>
			createElement(Provider, { store }, children)
		const { result } = renderHook(() => usePublishedFileIsCurrent(), {
			wrapper
		})
		expect(result.current).toBe(true)

		act(() =>
			store.set(lightingAtom, { ...baked, lights: [{ ...key, azimuth: 31 }] })
		)
		expect(result.current).toBe(false)

		act(() => store.set(lightingAtom, { lights: [key] }))
		expect(result.current).toBe(false)
		act(() =>
			store.set(lastSavedSettingsAtom, {
				presentation: {},
				lighting: { lights: [{ ...key, azimuth: 50 }] }
			} as never)
		)
		expect(result.current).toBe(true)
	})

	it('keeps an unpublished scene’s projection while a pass runs', async () => {
		renderProjection()
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))

		setRuntime({ isPending: true, passRevision: 1 })
		await act(async () => {})

		expect(runtime().optimizedSceneBytes).toBe(861)
	})

	it('keeps the size of a publish made in this tab', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never,
			optimizedSceneBytes: 995,
			publishedEncoding: { geometryCodec: 'draco' } as PublishedEncoding
		}))
		renderProjection()
		await act(async () => {})

		expect(runtime().optimizedSceneBytes).toBe(995)
	})

	/*
	  A publish from before fingerprints cannot be matched to the saved scene,
	  so its size is not taken for what publishing now would ship.
	*/
	it('measures a published scene the server cannot match', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: null
			} as never
		}))
		renderProjection()

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
	})

	it('measures a published scene once a pass changes its document', async () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes: 995,
				publishedIsCurrent: true
			} as never
		}))
		renderProjection()
		await act(async () => {})

		setRuntime({ passRevision: 1 })

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
	})

	it('measures again after a pass, and not while it runs', async () => {
		renderProjection()
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))

		projectPublishedGlbBytes.mockResolvedValue(500)
		setRuntime({ isPending: true, passRevision: 1 })
		await act(async () => {})
		expect(projectPublishedGlbBytes).toHaveBeenCalledTimes(1)

		setRuntime({ isPending: false })
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(500))
	})

	it('drops a figure for a document a pass replaced meanwhile', async () => {
		const stale = createDeferred<number>()
		projectPublishedGlbBytes.mockReturnValueOnce(stale.promise)
		renderProjection()
		await waitFor(() => expect(projectPublishedGlbBytes).toHaveBeenCalled())

		setRuntime({ isPending: true, passRevision: 1 })
		await act(async () => stale.resolve(1_400))

		expect(runtime().optimizedSceneBytes).toBeNull()
		// Abandoned, so nothing is shown as still being measured.
		expect(runtime().isProjectingSceneBytes).toBe(false)
	})

	it('lets the newest measurement win when the encoding changes meanwhile', async () => {
		const stale = createDeferred<number>()
		projectPublishedGlbBytes
			.mockReturnValueOnce(stale.promise)
			.mockResolvedValueOnce(700)
		renderProjection()
		await waitFor(() => expect(projectPublishedGlbBytes).toHaveBeenCalled())

		setRuntime({
			dracoReport: { isWorthApplying: false } as DracoCompressionReport
		})
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(700))
		await act(async () => stale.resolve(1_400))

		expect(runtime().optimizedSceneBytes).toBe(700)
	})

	it('leaves the size of a file published meanwhile alone', async () => {
		const pending = createDeferred<number>()
		projectPublishedGlbBytes.mockReturnValue(pending.promise)
		renderProjection()
		await waitFor(() => expect(projectPublishedGlbBytes).toHaveBeenCalled())

		setRuntime({
			optimizedSceneBytes: 995,
			publishedEncoding: { geometryCodec: 'draco' } as PublishedEncoding
		})
		await act(async () => pending.resolve(861))

		expect(runtime().optimizedSceneBytes).toBe(995)
	})

	it('measures again when hydration clears the figure', async () => {
		renderProjection()
		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))

		setRuntime({ optimizedSceneBytes: null })

		await waitFor(() => expect(runtime().optimizedSceneBytes).toBe(861))
		expect(projectPublishedGlbBytes).toHaveBeenCalledTimes(2)
	})
})

/*
  The files an embed fetches beside the GLB come from the server's stats, so
  the Publisher adds exactly what scene detail adds.
*/
describe('useDownloadExtras', () => {
	const renderExtras = () =>
		renderHook(() => useDownloadExtras(), {
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(Provider, { store }, children)
		})

	it('adds the side files the saved scene serves', () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: { sideAssetBytes: 31_494 } as never
		}))

		expect(renderExtras().result.current.sideAssetBytes).toBe(31_494)
	})

	it('adds none before the scene has stats', () => {
		expect(renderExtras().result.current.sideAssetBytes).toBe(0)
	})
})

/*
  The live line: the published file with what an embed reads from the saved
  settings, shown only while publishing now would ship something else, or
  might.
*/
describe('useLiveDownloadBytes', () => {
	const renderLive = () =>
		renderHook(() => useLiveDownloadBytes(), {
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(Provider, { store }, children)
		})
	const stats = (publishedIsCurrent: boolean | null, currentSceneBytes = 995) =>
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: {
				currentSceneBytes,
				publishedIsCurrent,
				sideAssetBytes: 5
			} as never
		}))

	const savedStudioKey = () =>
		store.set(lastSavedSettingsAtom, {
			lighting: {
				environment: {
					map: 'studio-key',
					resolution: '1k',
					quality: 'compressed'
				}
			}
		} as never)

	it('is the published file, its side files and map for a publish it cannot match', () => {
		stats(null)
		savedStudioKey()

		expect(renderLive().result.current).toBe(995 + 5 + 55_552)
	})

	it('is nothing while the published file is current', () => {
		stats(true)

		expect(renderLive().result.current).toBeNull()
	})

	it('is nothing for a scene that is not published', () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			latestSceneStats: { currentSceneBytes: null } as never
		}))

		expect(renderLive().result.current).toBeNull()
	})

	it('reads the environment map from the saved settings, not the edited ones', () => {
		stats(false)
		savedStudioKey()
		store.set(lightingAtom, (prev) => ({
			...prev,
			environment: {
				...prev.environment,
				map: 'studio-key',
				resolution: '4k',
				quality: 'compressed'
			}
		}))

		expect(renderLive().result.current).toBe(995 + 5 + 55_552)
	})
})

describe('nextPublishModelBytes', () => {
	it('takes the resolved size when there is no live one', () => {
		expect(nextPublishModelBytes(null, 900, null)).toBe(900)
	})

	it('takes only a measured projection beside a live size', () => {
		expect(nextPublishModelBytes(1000, 995, null)).toBeNull()
		expect(nextPublishModelBytes(1000, 995, 400)).toBe(400)
	})
})

describe('useSizeExcludesTextureEncoding', () => {
	const renderExcludes = () =>
		renderHook(() => useSizeExcludesTextureEncoding(), {
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(Provider, { store }, children)
		}).result

	it('marks a projection whose publish encodes textures for the GPU', () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 861
		}))

		expect(renderExcludes().current).toBe(true)
	})

	it('leaves the size of a published file unmarked', () => {
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 995,
			publishedEncoding: { geometryCodec: 'draco' } as PublishedEncoding
		}))

		expect(renderExcludes().current).toBe(false)
	})

	it('leaves a scene that ships its textures as they are unmarked', () => {
		store.set(optimizationAtom, (prev) => ({
			...prev,
			derivedFrom: originalPreset
		}))
		store.set(optimizationRuntimeAtom, (prev) => ({
			...prev,
			optimizedSceneBytes: 861
		}))

		expect(renderExcludes().current).toBe(false)
	})

	it('leaves a stored size unmarked', () => {
		expect(renderExcludes().current).toBe(false)
	})
})
