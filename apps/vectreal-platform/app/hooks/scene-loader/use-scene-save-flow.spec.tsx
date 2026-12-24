// @vitest-environment jsdom
import { act, render, waitFor } from '@testing-library/react'
import { getDefaultStore } from 'jotai'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultBoundsOptions } from '../../constants/viewer-defaults'
import { createBillingLimitErrorFromResponse } from '../../lib/domain/billing/client/billing-limit-error'
import {
	capturedThumbnailFrameAtom,
	environmentFilesOf,
	lastSavedAtAtom,
	settledEnvironmentAtom
} from '../../lib/stores/publisher-config-store'
import { dispatchSaveProgressAtom } from '../../lib/stores/save-progress-store'
import { amendSceneHistoryAtom } from '../../lib/stores/scene-history-store'
import {
	environmentAtom,
	lightingAtom
} from '../../lib/stores/scene-settings-store'
import { useSceneSaveFlow } from './use-scene-save-flow'

import type { SceneEditSettings } from '../../lib/domain/scene/client/scene-history'
import type { SceneStatsData } from '../../types/api'
import type { SceneMetaState } from '../../types/publisher-config'
import type { SaveSceneResult } from '../../types/publisher-scene'
import type { SceneOptimizationRuntimeState } from '../../types/scene-optimization'
import type { ScenePersistenceState } from './contracts'
import type {
	HotspotDefinition,
	OptimizationReport,
	SceneSettings
} from '@vctrl/core'
import type { MockInstance } from 'vitest'

const {
	mockSetAtom,
	mockExecuteSceneSaveOrchestrator,
	dispatchSaveProgress,
	resolveSource,
	recordSavedSource
} = vi.hoisted(() => ({
	mockSetAtom: vi.fn(),
	mockExecuteSceneSaveOrchestrator: vi.fn(),
	dispatchSaveProgress: vi.fn(),
	resolveSource: vi.fn(),
	recordSavedSource: vi.fn()
}))

vi.mock('remix-utils/csrf/react', () => ({
	useAuthenticityToken: () => 'csrf-token'
}))
vi.mock('jotai/react', async () => {
	const actual =
		await vi.importActual<typeof import('jotai/react')>('jotai/react')

	return {
		...actual,
		useSetAtom: mockSetAtom
	}
})

vi.mock('../../lib/domain/scene', async () => {
	const actual = await vi.importActual<typeof import('../../lib/domain/scene')>(
		'../../lib/domain/scene'
	)

	return {
		...actual,
		executeSceneSaveOrchestrator: mockExecuteSceneSaveOrchestrator
	}
})

const createDeferred = <T,>() => {
	let resolve!: (value: T) => void
	let reject!: (reason?: unknown) => void

	const promise = new Promise<T>((res, rej) => {
		resolve = res
		reject = rej
	})

	return { promise, resolve, reject }
}

const createSettings = (margin: number): SceneSettings => ({
	bounds: {
		...defaultBoundsOptions,
		margin
	}
})

const OPTIMIZATION_SETTINGS = {} as never

const sceneMeta: SceneMetaState = {
	name: 'Scene',
	description: 'Test scene',
	thumbnailUrl: ''
}

interface HarnessApi {
	saveSceneSettings: () => Promise<
		SaveSceneResult | { unchanged: true } | undefined
	>
	rename: (name: string) => void
	setCurrentSettings: (settings: SceneSettings) => void
	setLastSavedSettings: (settings: SceneSettings | null) => void
	getLastSavedSettings: () => SceneSettings | null
	getHasUnsavedChanges: () => boolean
	openScene: (sceneId: string) => void
	runPass: () => void
	getSavedPassRevision: () => number | null
	getLatestSceneStats: () => SceneStatsData | null
}

interface SceneSaveFlowHarnessProps {
	apiRef: { current: HarnessApi | null }
	initialCurrentSettings: SceneSettings
	initialLastSavedSettings: SceneSettings | null
	hasUnsavedOriginalChoice?: boolean
	initialSceneId?: string | null
	initialStats?: SceneStatsData | null
	optimizationReport?: OptimizationReport | null
}

function SceneSaveFlowHarness({
	apiRef,
	initialCurrentSettings,
	initialLastSavedSettings,
	hasUnsavedOriginalChoice = false,
	initialSceneId = 'scene-1',
	initialStats = null,
	optimizationReport = null
}: SceneSaveFlowHarnessProps) {
	const [currentSettings, setCurrentSettings] = useState(initialCurrentSettings)
	const [sceneMetaState, setSceneMetaState] = useState(sceneMeta)
	const [lastSavedSettings, setLastSavedSettings] =
		useState<SceneSettings | null>(initialLastSavedSettings)
	const [lastSavedSceneMeta, setLastSavedSceneMeta] =
		useState<SceneMetaState | null>(sceneMeta)
	const [lastSavedSceneId, setLastSavedSceneId] = useState<string | null>(
		'scene-1'
	)
	const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
	const [currentSceneId, setCurrentSceneIdState] = useState<string | null>(
		initialSceneId
	)
	const [optimizationRuntime, setOptimizationRuntime] =
		useState<SceneOptimizationRuntimeState>({
			isPending: false,
			isSceneSizeLoading: false,
			optimizedSceneBytes: null,
			isProjectingSceneBytes: false,
			clientSceneBytes: null,
			workingSceneBytes: null,
			optimizedTextureBytes: null,
			clientTextureBytes: null,
			failedMaterials: null,
			lastSavedReportSignature: null,
			latestSceneStats: initialStats,
			dracoReport: null,
			unmatchedMaterials: [],
			publishedEncoding: null,
			passRevision: 0,
			savedPassRevision: 0
		})

	// Stable across renders, as the publisher's are: callbacks rebuilt every
	// render would recreate the hook's own callbacks on every render too, and
	// hide any dependency they leave out.
	const [stableActions] = useState(() => ({
		revalidate: vi.fn(),
		clearPendingDraft: vi.fn().mockResolvedValue(undefined),
		createRequestId: () => 'request-1',
		prepareGltfDocumentForUpload: vi.fn().mockResolvedValue(null),
		captureSceneThumbnail: vi.fn().mockResolvedValue(null),
		captureShadowBake: vi.fn().mockResolvedValue(null),
		resolveSource,
		recordSavedSource
	}))

	const scenePersistence: ScenePersistenceState = {
		hasModel: true,
		isOpeningSavedScene: false,
		isModelUpdating: false,
		userId: 'user-1',
		currentSceneId,
		setCurrentSceneId: setCurrentSceneIdState,
		currentSettings,
		sceneMetaState,
		setSceneMetaState,
		lastSavedSettings,
		setLastSavedSettings,
		lastSavedSceneMeta,
		setLastSavedSceneMeta,
		lastSavedSceneId,
		setLastSavedSceneId,
		suppressDirtyDetection: false,
		hasUnsavedOriginalChoice
	}

	const { saveSceneSettings } = useSceneSaveFlow({
		scenePersistence,
		optimizationState: {
			optimizationSettings: OPTIMIZATION_SETTINGS,
			optimizationReport,
			latestSceneStats: optimizationRuntime.latestSceneStats,
			clientSceneBytes: optimizationRuntime.clientSceneBytes,
			lastSavedReportSignature: optimizationRuntime.lastSavedReportSignature,
			passRevision: optimizationRuntime.passRevision,
			savedPassRevision: optimizationRuntime.savedPassRevision,
			setOptimizationRuntime
		},
		actions: { setHasUnsavedChanges, ...stableActions }
	})

	useEffect(() => {
		apiRef.current = {
			saveSceneSettings: () => saveSceneSettings(),
			rename: (name) => setSceneMetaState((prev) => ({ ...prev, name })),
			setCurrentSettings,
			setLastSavedSettings,
			getLastSavedSettings: () => lastSavedSettings,
			getHasUnsavedChanges: () => hasUnsavedChanges,
			openScene: setCurrentSceneIdState,
			getSavedPassRevision: () => optimizationRuntime.savedPassRevision,
			getLatestSceneStats: () => optimizationRuntime.latestSceneStats,
			runPass: () =>
				setOptimizationRuntime((prev) => ({
					...prev,
					passRevision: prev.passRevision + 1
				}))
		}
	}, [
		apiRef,
		hasUnsavedChanges,
		lastSavedSettings,
		optimizationRuntime.savedPassRevision,
		optimizationRuntime.latestSceneStats,
		saveSceneSettings
	])

	return null
}

const renderHarnessWith = (props: SceneSaveFlowHarnessProps) =>
	render(<SceneSaveFlowHarness {...props} />)

const renderHarness = () => {
	const apiRef: { current: HarnessApi | null } = { current: null }
	render(
		<SceneSaveFlowHarness
			apiRef={apiRef}
			initialCurrentSettings={createSettings(2)}
			initialLastSavedSettings={createSettings(1)}
		/>
	)
	return apiRef
}

describe('useSceneSaveFlow', () => {
	/*
	  A failed save is logged with the scene it was for. That line, and no
	  other console error.
	*/
	let consoleError: MockInstance<typeof console.error>
	beforeEach(() => {
		consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
	})

	beforeEach(() => {
		mockSetAtom.mockImplementation((atom: unknown) =>
			atom === dispatchSaveProgressAtom ? dispatchSaveProgress : vi.fn()
		)
		resolveSource.mockReturnValue({ kind: 'none' })
	})

	afterEach(() => {
		// Before clearAllMocks, which empties the spy's calls.
		for (const [message, detail] of consoleError.mock.calls) {
			expect(message).toBe('Failed to save scene settings:')
			expect(detail).toMatchObject({ sceneId: 'scene-1' })
		}
		vi.clearAllMocks()
		// The harness is still mounted here, and it reads both atoms.
		act(() => {
			getDefaultStore().set(capturedThumbnailFrameAtom, null)
			getDefaultStore().set(settledEnvironmentAtom, null)
		})
	})

	/*
	  The save uploads a large picked image and commits the marker at its new
	  address. Left on the picked image, the editor would upload it again on
	  every later save.
	*/
	it('moves the editor and the baseline to the address uploaded artwork got', async () => {
		const picked = 'data:image/png;base64,AAAA'
		const uploaded = '/api/scenes/scene-1/assets/asset-1'
		const marker = {
			id: 'hotspot-1',
			name: 'Badge',
			payloadUrl: picked
		} as HotspotDefinition
		const amendSceneHistory = vi.fn()
		mockSetAtom.mockImplementation((atom: unknown) =>
			atom === dispatchSaveProgressAtom
				? dispatchSaveProgress
				: atom === amendSceneHistoryAtom
					? amendSceneHistory
					: vi.fn()
		)
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({
			sceneId: 'scene-1',
			sceneMeta,
			keptOriginal: null,
			hotspotArtworkRewrites: [
				{ hotspotId: 'hotspot-1', from: picked, to: uploaded }
			]
		})
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: { hotspots: [marker] },
			initialLastSavedSettings: null
		})

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		// Through the history, so an undo step cannot bring the picked image back.
		const transform = amendSceneHistory.mock.calls[0][0] as (
			settings: SceneEditSettings
		) => SceneEditSettings
		expect(
			transform({ hotspots: [marker] } as SceneEditSettings).hotspots[0]
				.payloadUrl
		).toBe(uploaded)
		await waitFor(() =>
			expect(
				apiRef.current?.getLastSavedSettings()?.hotspots?.[0].payloadUrl
			).toBe(uploaded)
		)
	})

	it('hands the save panel every event the save reports', async () => {
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })
		const apiRef = renderHarness()

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(mockExecuteSceneSaveOrchestrator).toHaveBeenCalledWith(
			expect.objectContaining({ onProgress: dispatchSaveProgress })
		)
	})

	it("hands the save the page's token", async () => {
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })
		const apiRef = renderHarness()

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(mockExecuteSceneSaveOrchestrator).toHaveBeenCalledWith(
			expect.objectContaining({ csrfToken: 'csrf-token' })
		)
	})

	it('tells the save panel when a save fails', async () => {
		mockExecuteSceneSaveOrchestrator.mockRejectedValue(new Error('disk full'))
		const apiRef = renderHarness()

		await act(async () => {
			await expect(apiRef.current?.saveSceneSettings()).rejects.toThrow()
		})

		expect(dispatchSaveProgress).toHaveBeenCalledWith({
			type: 'failed',
			message: 'disk full',
			limit: null
		})
	})

	it('tells the save panel which limit refused the save, with its action', async () => {
		const upgrade = { kind: 'contact', plan: 'business', href: '/contact' }
		mockExecuteSceneSaveOrchestrator.mockRejectedValue(
			createBillingLimitErrorFromResponse(
				403,
				{
					success: false,
					error: 'Storage limit reached for your plan (500 MB).',
					quota: {
						limitKey: 'storage_bytes_total',
						currentValue: 499_000_000,
						limit: 500_000_000,
						plan: 'free',
						upgradeTo: 'business'
					},
					upgrade
				},
				'Refused'
			)
		)
		const apiRef = renderHarness()

		await act(async () => {
			await expect(apiRef.current?.saveSceneSettings()).rejects.toThrow()
		})

		expect(dispatchSaveProgress).toHaveBeenCalledWith({
			type: 'failed',
			message: 'Storage limit reached for your plan (500 MB).',
			limit: {
				title: 'Storage limit reached',
				body: 'Free includes 500 MB of storage. Team gives you 100 GB of storage.',
				upgrade,
				limitKey: 'storage_bytes_total',
				plan: 'free'
			}
		})
	})

	/*
	  The orchestrator compares the scene against this baseline to decide
	  whether the thumbnail still shows the opening frame. Every writer today
	  happens to change another input in the same render, so a stale closure
	  would only show up once one did not.
	*/
	it('hands the next save a baseline that changed on its own', async () => {
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })
		const apiRef = renderHarness()
		const rebased = createSettings(3)

		act(() => {
			apiRef.current?.setLastSavedSettings(rebased)
		})
		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(mockExecuteSceneSaveOrchestrator).toHaveBeenCalledWith(
			expect.objectContaining({ lastSavedSettings: rebased })
		)
	})

	it('keeps dirty state when settings change during an in-flight save', async () => {
		const deferred = createDeferred<SaveSceneResult>()
		const baselineSettings = createSettings(1.5)
		const preSaveSettings = createSettings(2)
		const midFlightSettings = createSettings(3)
		const apiRef: { current: HarnessApi | null } = { current: null }

		mockExecuteSceneSaveOrchestrator.mockReturnValue(deferred.promise)

		render(
			<SceneSaveFlowHarness
				apiRef={apiRef}
				initialCurrentSettings={preSaveSettings}
				initialLastSavedSettings={baselineSettings}
			/>
		)

		expect(apiRef.current).not.toBeNull()

		let savePromise: Promise<
			SaveSceneResult | { unchanged: true } | undefined
		> | null = null

		act(() => {
			savePromise = apiRef.current?.saveSceneSettings() ?? null
		})

		expect(savePromise).toBeDefined()

		act(() => {
			apiRef.current?.setCurrentSettings(midFlightSettings)
		})

		await act(async () => {
			deferred.resolve({
				sceneId: 'scene-1',
				sceneMeta,
				stats: null
			})

			await savePromise
		})

		await waitFor(() => {
			expect(apiRef.current?.getLastSavedSettings()).toEqual(preSaveSettings)
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		})
	})

	it('tells the save which frame the waiting capture painted', async () => {
		const record = { thumbnailUrl: 'data:image/webp;base64,AA==', frame: 'f' }
		getDefaultStore().set(capturedThumbnailFrameAtom, record)
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })
		const apiRef = renderHarness()

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(mockExecuteSceneSaveOrchestrator).toHaveBeenCalledWith(
			expect.objectContaining({ capturedThumbnailFrame: record })
		)
	})

	it('tells the save whether the environment map fell back', async () => {
		const store = getDefaultStore()
		store.set(settledEnvironmentAtom, {
			files: String(
				environmentFilesOf(store.get(environmentAtom), store.get(lightingAtom))
			),
			failed: true
		})
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })
		const apiRef = renderHarness()

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		const [{ isEnvironmentFallback }] =
			mockExecuteSceneSaveOrchestrator.mock.calls[0]
		expect(isEnvironmentFallback()).toBe(true)
		store.set(settledEnvironmentAtom, null)
		expect(isEnvironmentFallback()).toBe(false)
	})

	it('sends the original the save resolves to, and records it', async () => {
		const linked = {
			kind: 'linked',
			source: { assetId: 'original-1', url: '/a', fileName: 'source.glb' }
		}
		const keptOriginal = {
			assetId: 'original-2',
			url: '/api/scenes/s1/assets/original-2'
		}
		resolveSource.mockReturnValue(linked)
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({
			unchanged: true,
			keptOriginal
		})
		const apiRef = renderHarness()

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(mockExecuteSceneSaveOrchestrator).toHaveBeenCalledWith(
			expect.objectContaining({ source: linked })
		)
		expect(recordSavedSource).toHaveBeenCalledWith(keptOriginal)
	})

	it('records nothing about the original once another scene has opened', async () => {
		let finish: (result: unknown) => void = () => {}
		mockExecuteSceneSaveOrchestrator.mockReturnValue(
			new Promise((resolve) => (finish = resolve))
		)
		const apiRef = renderHarness()

		let saving: Promise<unknown> = Promise.resolve()
		act(() => {
			saving = apiRef.current?.saveSceneSettings() ?? saving
		})
		act(() => apiRef.current?.openScene('scene-2'))
		await act(async () => {
			finish({ unchanged: true, keptOriginal: null })
			await saving
		})

		expect(recordSavedSource).not.toHaveBeenCalled()
	})

	it('reports a choice about the original as unsaved again when the save fails', async () => {
		mockExecuteSceneSaveOrchestrator.mockRejectedValue(new Error('offline'))
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings,
			hasUnsavedOriginalChoice: true
		})
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)

		await act(async () => {
			await apiRef.current?.saveSceneSettings().catch(() => {})
		})

		expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
	})

	it('reports nothing unsaved after a failed save that had nothing to save', async () => {
		mockExecuteSceneSaveOrchestrator.mockRejectedValue(new Error('offline'))
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings
		})

		await act(async () => {
			await apiRef.current?.saveSceneSettings().catch(() => {})
		})

		expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
	})

	it('records nothing about the original when the save fails', async () => {
		mockExecuteSceneSaveOrchestrator.mockRejectedValue(new Error('offline'))
		const apiRef = renderHarness()

		await act(async () => {
			await apiRef.current?.saveSceneSettings().catch(() => {})
		})

		expect(recordSavedSource).not.toHaveBeenCalled()
	})

	// Keeping the original or not is part of what a save stores, so changing
	// that choice has to make the scene savable on its own.
	it('counts a changed choice about the original as an unsaved change', async () => {
		const settings = createSettings(1)
		const render = (hasUnsavedOriginalChoice: boolean) => {
			const apiRef: { current: HarnessApi | null } = { current: null }
			const view = renderHarnessWith({
				apiRef,
				initialCurrentSettings: settings,
				initialLastSavedSettings: settings,
				hasUnsavedOriginalChoice
			})
			return { apiRef, view }
		}

		const unchanged = render(false)
		await waitFor(() =>
			expect(unchanged.apiRef.current?.getHasUnsavedChanges()).toBe(false)
		)
		unchanged.view.unmount()

		const changed = render(true)
		await waitFor(() =>
			expect(changed.apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)
	})

	it('counts a pass since the last save as unsaved until it is saved', async () => {
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({
			sceneId: 'scene-1',
			sceneMeta,
			stats: null
		})
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings
		})
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
		)

		act(() => apiRef.current?.runPass())
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
		)
		// What opening the next scene compares against.
		expect(apiRef.current?.getSavedPassRevision()).toBe(1)
	})

	it.each([
		[true, 'scene-1', true],
		[false, 'scene-1', false],
		// Stats of the scene open before say nothing about this one.
		[true, 'scene-2', false]
	])(
		'says so with the save when the page promised it stays private (%s, %s)',
		async (savesArePrivate, sceneId, promisedPrivate) => {
			const apiRef: { current: HarnessApi | null } = { current: null }
			renderHarnessWith({
				apiRef,
				initialCurrentSettings: createSettings(2),
				initialLastSavedSettings: createSettings(1),
				initialStats: { sceneId, savesArePrivate } as SceneStatsData
			})
			mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })

			await act(async () => {
				await apiRef.current?.saveSceneSettings()
			})

			expect(
				mockExecuteSceneSaveOrchestrator.mock.calls[0][0].options
			).toMatchObject({ promisedPrivate })
		}
	)

	it('counts a name saved with unchanged settings as saved', async () => {
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: createSettings(1),
			initialLastSavedSettings: createSettings(1)
		})
		// Answered later, as a server does, so the page renders in between.
		const answer = createDeferred<unknown>()
		mockExecuteSceneSaveOrchestrator.mockReturnValue(answer.promise)
		await act(async () => apiRef.current?.rename('Renamed'))
		expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)

		let saving: Promise<unknown> | undefined
		await act(async () => {
			saving = apiRef.current?.saveSceneSettings()
		})
		await act(async () => {
			answer.resolve({ unchanged: true, stats: { sceneId: 'scene-1' } })
			await saving
		})

		expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
		// They say the old name is still the live one.
		expect(apiRef.current?.getLatestSceneStats()).toEqual({
			sceneId: 'scene-1'
		})
	})

	it('leaves a scene opened meanwhile as it is', async () => {
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: createSettings(1),
			initialLastSavedSettings: createSettings(1)
		})
		const answer = createDeferred<unknown>()
		mockExecuteSceneSaveOrchestrator.mockReturnValue(answer.promise)
		await act(async () => apiRef.current?.rename('Renamed'))
		let saving: Promise<unknown> | undefined
		await act(async () => {
			saving = apiRef.current?.saveSceneSettings()
		})
		act(() => {
			apiRef.current?.openScene('scene-2')
			apiRef.current?.rename(sceneMeta.name)
			getDefaultStore().set(lastSavedAtAtom, 'scene-2 saved')
		})
		await act(async () => {
			answer.resolve({
				unchanged: true,
				updatedAt: 'scene-1 saved',
				stats: { sceneId: 'scene-1' }
			})
			await saving
		})

		expect(getDefaultStore().get(lastSavedAtAtom)).toBe('scene-2 saved')
		expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
		expect(apiRef.current?.getLatestSceneStats()).toBeNull()
	})

	it('keeps the time the server gave the save, an unchanged one too', async () => {
		const apiRef = renderHarness()
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({
			unchanged: true,
			updatedAt: '2026-06-01T10:00:00.000Z'
		})

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(getDefaultStore().get(lastSavedAtAtom)).toBe(
			'2026-06-01T10:00:00.000Z'
		)
	})

	describe('the model counts a scene page shows', () => {
		const report = { appliedOptimizations: [] } as unknown as OptimizationReport
		const statsOf = (sceneId: string, counts: Partial<SceneStatsData>) =>
			({ sceneId, ...counts }) as SceneStatsData
		const counts = { meshesCount: 5, texturesCount: 7, verticesCount: 900 }
		const saveWith = async (props: Partial<SceneSaveFlowHarnessProps>) => {
			mockExecuteSceneSaveOrchestrator.mockResolvedValue({
				sceneId: 'scene-1',
				sceneMeta,
				stats: statsOf('scene-1', { baseline: counts, optimized: counts })
			})
			const apiRef: { current: HarnessApi | null } = { current: null }
			renderHarnessWith({
				apiRef,
				initialCurrentSettings: createSettings(2),
				initialLastSavedSettings: createSettings(1),
				optimizationReport: report,
				...props
			})
			await act(async () => {
				await apiRef.current?.saveSceneSettings()
			})
			return apiRef
		}
		const sentReport = (call = 0) =>
			mockExecuteSceneSaveOrchestrator.mock.calls[call][0].options
				.includeOptimizationReport

		it('go with a first save no pass ran before', async () => {
			await saveWith({ initialSceneId: null, initialLastSavedSettings: null })

			expect(sentReport()).toBe(true)
		})

		it('go with a first save after another scene that has them', async () => {
			await saveWith({
				initialSceneId: null,
				initialStats: statsOf('scene-0', { optimized: counts })
			})

			expect(sentReport()).toBe(true)
		})

		it('go with the next save of a scene stored without them, once', async () => {
			const apiRef = await saveWith({
				initialStats: statsOf('scene-1', { baseline: null, optimized: null })
			})
			expect(sentReport()).toBe(true)

			act(() => apiRef.current?.setCurrentSettings(createSettings(3)))
			await act(async () => {
				await apiRef.current?.saveSceneSettings()
			})
			expect(sentReport(1)).toBe(false)
		})

		// Opened again, its report measures the saved version as if it were the
		// original, and names no optimization.
		it('are left alone where they are stored and no pass ran', async () => {
			await saveWith({
				initialStats: statsOf('scene-1', {
					baseline: { ...counts, verticesCount: 5000 },
					optimized: counts
				})
			})

			expect(sentReport()).toBe(false)
		})

		// Their read can fail, which says nothing about what is stored.
		it('are left alone when a saved scene has no stats to ask', async () => {
			await saveWith({ initialStats: null })

			expect(sentReport()).toBe(false)
		})

		it("are left alone when the stats are another scene's", async () => {
			await saveWith({ initialStats: statsOf('scene-0', {}) })

			expect(sentReport()).toBe(false)
		})

		it('do not make a scene without them read as unsaved', async () => {
			const settings = createSettings(1)
			const apiRef: { current: HarnessApi | null } = { current: null }
			renderHarnessWith({
				apiRef,
				initialCurrentSettings: settings,
				initialLastSavedSettings: settings,
				optimizationReport: report,
				initialStats: statsOf('scene-1', {})
			})

			await waitFor(() =>
				expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
			)
		})
	})

	// A pass can rebuild exactly the document the scene stores; the server then
	// answers unchanged, and the scene has to read saved, not stay dirty.
	it('counts a pass as saved when the server finds nothing changed', async () => {
		mockExecuteSceneSaveOrchestrator.mockResolvedValue({ unchanged: true })
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings
		})
		act(() => apiRef.current?.runPass())
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)

		await act(async () => {
			await apiRef.current?.saveSceneSettings()
		})

		expect(apiRef.current?.getSavedPassRevision()).toBe(1)
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(false)
		)
	})

	// The save exported the document as it was when it started.
	it('keeps a pass that finished during a save unsaved', async () => {
		const deferred = createDeferred<SaveSceneResult>()
		mockExecuteSceneSaveOrchestrator.mockReturnValue(deferred.promise)
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings
		})

		let saving: Promise<unknown> = Promise.resolve()
		act(() => {
			saving = apiRef.current?.saveSceneSettings() ?? saving
		})
		act(() => apiRef.current?.runPass())
		await act(async () => {
			deferred.resolve({ sceneId: 'scene-1', sceneMeta, stats: null })
			await saving
		})

		expect(apiRef.current?.getSavedPassRevision()).toBe(0)
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)
	})

	it('keeps a pass unsaved when the save fails', async () => {
		mockExecuteSceneSaveOrchestrator.mockRejectedValue(new Error('offline'))
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings
		})
		act(() => apiRef.current?.runPass())
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)

		await act(async () => {
			await apiRef.current?.saveSceneSettings().catch(() => undefined)
		})

		expect(apiRef.current?.getSavedPassRevision()).toBe(0)
		await waitFor(() =>
			expect(apiRef.current?.getHasUnsavedChanges()).toBe(true)
		)
	})

	// The next scene's runtime holds its own saved revision.
	it('records no saved pass once another scene has opened', async () => {
		const deferred = createDeferred<SaveSceneResult>()
		mockExecuteSceneSaveOrchestrator.mockReturnValue(deferred.promise)
		const settings = createSettings(1)
		const apiRef: { current: HarnessApi | null } = { current: null }
		renderHarnessWith({
			apiRef,
			initialCurrentSettings: settings,
			initialLastSavedSettings: settings
		})
		act(() => apiRef.current?.runPass())

		let saving: Promise<unknown> = Promise.resolve()
		act(() => {
			saving = apiRef.current?.saveSceneSettings() ?? saving
		})
		act(() => apiRef.current?.openScene('scene-2'))
		await act(async () => {
			deferred.resolve({ sceneId: 'scene-1', sceneMeta, stats: null })
			await saving
		})

		expect(apiRef.current?.getSavedPassRevision()).toBe(0)
	})
})
