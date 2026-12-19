import {
	fetchManifestAssetData,
	useLoadProgress,
	useModelContext
} from '@vctrl/hooks/use-load-model'
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { originalPreset } from '../../../constants/optimizations'
import {
	resolveDerivedSettings,
	resolveSceneMetrics
} from '../../../lib/domain/scene'
import { materialRederiveSettings } from '../../../lib/domain/scene/client/material-rederive'
import { optimizationsMatch } from '../../../lib/domain/scene/client/optimization-inference'
import { openComposeToolAtom } from '../../../lib/stores/publisher-config-store'
import {
	documentOptimizationsAtom,
	keptOriginalAtom,
	optimizationAtom,
	optimizationRuntimeAtom
} from '../../../lib/stores/scene-optimization-store'
import { materialsAtom } from '../../../lib/stores/scene-settings-store'
import { resolveSimplificationOutcome } from './model/simplification-outcome'
import { runOptimizationPass } from './run-optimization-pass'
import { useLatestWins } from './use-latest-wins'
import { useOptimizationSteps } from './use-optimization-steps'
import { useSceneSizeCalculator } from './utils'

import type { SceneSourceRef } from '../../../types/api'
import type { LoadProgress, MaterialOverride, Optimizations } from '@vctrl/core'

export type SizeInfo = {
	initialSceneBytes?: number | null
	currentSceneBytes?: number | null
	/** Uncompressed working-document size, when it differs from the published one. */
	workingSceneBytes?: number | null
	initialTextureBytes?: number | null
	currentTextureBytes?: number | null
	isSceneSizeComputing?: boolean
	isInitialMetricsHydrating?: boolean
}

/**
 * Wires the optimization pass to React state.
 *
 * The pass itself lives in `run-optimization-pass.ts` as a plain function; this
 * hook only assembles its dependencies and exposes the results the drawer
 * renders.
 */
/** A choice of settings, bound to the scene it was made for. */
interface DeriveRequest {
	settings: Optimizations
	/** The scene's material edits, put on the source before the settings run. */
	materials: MaterialOverride[]
	/**
	 * The load that put the scene on screen. Opening another scene starts a new
	 * load at once, while its source only replaces this one once it is ingested,
	 * and the new scene's state is hydrated in between.
	 */
	loadId: number | null
	/** Changes without a new load when a restored draft states its original. */
	source: Uint8Array | null
}

/**
 * What the drawer is waiting on before any choice can be made: the scene's own
 * model, or, once that is here, the kept original it derives presets from.
 */
export interface SourceWait {
	subject: 'scene' | 'original'
	progress: LoadProgress
}

interface OptimizationProcessOptions {
	/** Whether the drawer is open, which is when a kept original loads. */
	isOpen: boolean
}

export const useOptimizationProcess = ({
	isOpen
}: OptimizationProcessOptions) => {
	const model = useModelContext(true)
	const sceneProgress = useLoadProgress(model)
	const { optimizer, file, isLatestLoad } = model
	const loadId = model.status === 'ready' ? model.loadId : null
	const {
		isReady,
		isPreparing,
		texturesOptimization,
		applyOptimization,
		restoreSource,
		applyMaterialOverrides,
		getSource,
		setSource,
		loadFromGlbBuffer,
		getModel,
		info,
		report
	} = optimizer

	const { optimizations: plannedOptimizations } = useAtomValue(optimizationAtom)
	const documentOptimizations = useAtomValue(documentOptimizationsAtom)
	const setOptimizationState = useSetAtom(optimizationAtom)
	const store = useStore()
	const [optimizationRuntime, setOptimizationRuntime] = useAtom(
		optimizationRuntimeAtom
	)
	const {
		isPending,
		optimizedSceneBytes,
		clientSceneBytes,
		workingSceneBytes,
		optimizedTextureBytes,
		clientTextureBytes,
		latestSceneStats,
		dracoReport: runtimeDracoReport
	} = optimizationRuntime

	const { steps: optimizingStep, controller: stepsController } =
		useOptimizationSteps()

	const { calculateSceneBytes, refreshOptimizedSizeInfo } =
		useSceneSizeCalculator(
			optimizer,
			file ?? null,
			isReady,
			report?.stats.textureBytes.after
		)

	// What the document on screen was derived from answers whether it is
	// optimized, including for a restored draft, which carries no measurement
	// of its own. `appliedOptimizations` covers scenes saved before
	// `derivedFrom` was recorded. Not a size: every scene's publish size is
	// projected as it opens.
	const hasCompletedOptimizationPass =
		!optimizationsMatch(documentOptimizations, originalPreset) ||
		(latestSceneStats?.appliedOptimizations?.length ?? 0) > 0

	/**
	 * Makes the document `source` plus `settings`, in one pass, as long as the
	 * scene it was asked for is still open. A choice made for the previous scene,
	 * or a pass that settles after the scene changed, never describes the scene
	 * that replaced it.
	 */
	/**
	 * The derive asked for last and not settled yet, queued or running. A
	 * material edit made meanwhile is derived with its settings, so a preset
	 * on its way is kept rather than replaced by the document's older ones.
	 */
	const pendingRequestRef = useRef<DeriveRequest | null>(null)
	/**
	 * The material edits a pass for the scene on screen failed on. Asked for
	 * again, they would fail again, forever; a request that was dropped or
	 * superseded never ran, so it is not here and is asked for again.
	 */
	const failedMaterialsRef = useRef<MaterialOverride[] | null>(null)
	// A failure on another model says nothing about this one.
	useEffect(() => {
		failedMaterialsRef.current = null
	}, [loadId])
	// Settling a request can change nothing else the trigger below reads.
	const [settledRequests, setSettledRequests] = useState(0)

	const runDerive = useCallback(
		async ({
			settings,
			materials,
			loadId,
			source
		}: DeriveRequest): Promise<void> => {
			const isCurrent = () =>
				loadId !== null && isLatestLoad(loadId) && getSource() === source
			if (isPreparing || !isReady || !isCurrent()) return

			// Every figure the pass records lands after an await, and the scene
			// it describes may have closed by then. The next scene's hydration
			// resets the runtime, so nothing is lost by dropping these.
			const writeRuntime: typeof setOptimizationRuntime = (update) => {
				if (isCurrent()) setOptimizationRuntime(update)
			}

			const result = await runOptimizationPass({
				optimizations: settings,
				isSameLoad: () => loadId !== null && isLatestLoad(loadId),
				materials: {
					overrides: materials,
					// A source that carries edits digests as edited.
					byFingerprint:
						store.get(optimizationAtom).sourceMaterials.length === 0
				},
				isCurrent,
				steps: stepsController,
				model: {
					restoreSource,
					applyMaterialOverrides,
					loadFromGlbBuffer,
					getModel,
					texturesOptimization,
					applyOptimization
				},
				baseline: {
					clientSceneBytes,
					clientTextureBytes,
					sourcePackageBytes: file?.sourcePackageBytes,
					sourceTextureBytes: file?.sourceTextureBytes,
					statsSceneBytes: latestSceneStats?.initialSceneBytes,
					reportTextureBytesBefore: report?.stats.textureBytes.before,
					calculateSceneBytes
				},
				setRuntime: writeRuntime,
				setRuntimeUnfiltered: setOptimizationRuntime
			})

			if (!isCurrent()) return

			failedMaterialsRef.current = result.materialsApplied ? null : materials
			// A failed pass puts the source back on screen, so the source is what
			// describes the document then.
			setOptimizationState((prev) => ({
				...prev,
				derivedFrom: result.succeeded
					? resolveDerivedSettings(settings, prev.sourceSettings)
					: prev.sourceSettings,
				derivedMaterials: result.materialsApplied
					? materials
					: prev.sourceMaterials
			}))
			writeRuntime((prev) => ({
				...prev,
				unmatchedMaterials: result.unmatchedMaterials
			}))
			void refreshOptimizedSizeInfo(writeRuntime)
		},
		[
			isPreparing,
			isReady,
			isLatestLoad,
			getSource,
			stepsController,
			store,
			restoreSource,
			applyMaterialOverrides,
			loadFromGlbBuffer,
			getModel,
			texturesOptimization,
			applyOptimization,
			clientSceneBytes,
			clientTextureBytes,
			file?.sourcePackageBytes,
			file?.sourceTextureBytes,
			latestSceneStats?.initialSceneBytes,
			report?.stats.textureBytes.before,
			calculateSceneBytes,
			setOptimizationRuntime,
			setOptimizationState,
			refreshOptimizedSizeInfo
		]
	)

	const derivePass = useCallback(
		async (request: DeriveRequest) => {
			try {
				await runDerive(request)
			} finally {
				if (pendingRequestRef.current === request) {
					pendingRequestRef.current = null
				}
				setSettledRequests((count) => count + 1)
			}
		},
		[runDerive]
	)

	// Choosing presets faster than a pass runs derives the last one once more,
	// never each one in between.
	const deriveLatest = useLatestWins(derivePass)

	/**
	 * A reopened scene's kept original becomes the source while the drawer or
	 * the Materials tool is open, before any choice can be made: each shows it
	 * loading until it has loaded or failed. It waits for the optimizer
	 * to be ready, since `setSource` cannot replace a document still being
	 * taken in. A failed download leaves passes on the saved version and is
	 * tried again the next time either opens.
	 */
	const { stored, unreadable } = useAtomValue(keptOriginalAtom)
	// The Materials tool wants it too: an edit records the material it was
	// made on, and the original's are the ones every later pass starts from.
	const openComposeTool = useAtomValue(openComposeToolAtom)
	const wantsOriginal = isOpen || openComposeTool === 'materials'
	const loadingOriginalRef = useRef<SceneSourceRef | null>(null)
	const [originalProgress, setOriginalProgress] = useState<LoadProgress | null>(
		null
	)
	useEffect(() => {
		if (!wantsOriginal) {
			if (unreadable) {
				store.set(keptOriginalAtom, (prev) => ({ ...prev, unreadable: false }))
			}
			return
		}
		if (!stored || unreadable || loadId === null) return
		if (isPreparing || !isReady) return
		// `setSource` itself re-renders the optimizer not ready, then ready.
		if (loadingOriginalRef.current === stored) return
		loadingOriginalRef.current = stored
		// Another scene, or the same one stated anew, may be loading by now;
		// only the load still in flight may state the source.
		const isOwner = () =>
			isLatestLoad(loadId) && loadingOriginalRef.current === stored

		void (async () => {
			try {
				setOriginalProgress({ phase: 'fetching' })
				const { original } = await fetchManifestAssetData(
					{ original: stored },
					{
						onBytes: (bytes) => {
							if (isOwner()) setOriginalProgress({ phase: 'fetching', bytes })
						}
					}
				)
				if (!isOwner()) return
				setOriginalProgress({ phase: 'parsing' })
				// Fetched bytes are always a `Uint8Array`; the map's type also
				// covers the base64 and array forms a serialized scene carries.
				await setSource(original.data as Uint8Array)
				if (!isOwner()) return
				setOptimizationState((prev) => ({
					...prev,
					sourceSettings: originalPreset,
					sourceMaterials: []
				}))
				store.set(keptOriginalAtom, (prev) => ({ ...prev, stored: null }))
			} catch (error) {
				// The original stays stored, so a save keeps linking it.
				console.warn('[optimization] the kept original did not load', error)
				if (isOwner()) {
					store.set(keptOriginalAtom, (prev) => ({ ...prev, unreadable: true }))
				}
			} finally {
				if (loadingOriginalRef.current === stored) {
					loadingOriginalRef.current = null
					setOriginalProgress(null)
				}
			}
		})()
	}, [
		wantsOriginal,
		stored,
		unreadable,
		loadId,
		isPreparing,
		isReady,
		isLatestLoad,
		setSource,
		setOptimizationState,
		store
	])
	const isLoadingOriginal = isOpen && stored !== null && !unreadable

	// The scene's own load comes first: the original only downloads once the
	// scene is on screen, so until then the scene is what the drawer waits on.
	// A scene that failed to load never reaches its original, so nothing is
	// waited on then; the stage says what went wrong.
	const sourceWait: SourceWait | null = !isOpen
		? null
		: sceneProgress
			? { subject: 'scene', progress: sceneProgress }
			: isLoadingOriginal && loadId !== null
				? {
						subject: 'original',
						// Before its download starts, the optimizer is still
						// taking the scene in.
						progress:
							originalProgress ??
							(isPreparing || !isReady
								? { phase: 'preparing' }
								: { phase: 'fetching' })
					}
				: null

	/** Downloads the kept original again after a failed attempt. */
	const retryOriginal = useCallback(() => {
		store.set(keptOriginalAtom, (prev) => ({ ...prev, unreadable: false }))
	}, [store])

	/** Makes the document the current source plus `settings` and the material edits. */
	const derive = useCallback(
		(settings: Optimizations) => {
			const request: DeriveRequest = {
				settings,
				materials: store.get(materialsAtom),
				loadId,
				source: getSource()
			}
			pendingRequestRef.current = request
			return deriveLatest(request)
		},
		[deriveLatest, loadId, getSource, store]
	)

	/*
	  A material edit, its undo or redo, re-derives the document with the
	  optimizations it already has: none when it is just its source, since every
	  pass starts from the source. Opening a saved scene derives nothing: its
	  document already carries the edits it was saved with.
	*/
	const materials = useAtomValue(materialsAtom)
	const { derivedMaterials, derivedFrom, sourceSettings } =
		useAtomValue(optimizationAtom)
	useEffect(() => {
		if (loadId === null || isPreparing || !isReady) return
		const settings = materialRederiveSettings({
			materials,
			derivedMaterials,
			derivedFrom,
			sourceSettings,
			pending: pendingRequestRef.current,
			failedMaterials: failedMaterialsRef.current
		})
		if (settings) void derive(settings)
	}, [
		materials,
		derivedMaterials,
		derivedFrom,
		sourceSettings,
		settledRequests,
		loadId,
		isPreparing,
		isReady,
		derive
	])

	/** Applies what the panel shows, for edits made in the advanced controls. */
	const applyPlanned = useCallback(
		() => derive(plannedOptimizations),
		[derive, plannedOptimizations]
	)

	const resolvedMetrics = useMemo(
		() =>
			resolveSceneMetrics({
				stats: latestSceneStats,
				report,
				info,
				runtime: {
					initialSceneBytes: clientSceneBytes,
					currentSceneBytes: optimizedSceneBytes,
					initialTextureBytes: clientTextureBytes,
					currentTextureBytes: optimizedTextureBytes,
					isSceneSizeComputing:
						optimizationRuntime.isSceneSizeLoading ||
						optimizationRuntime.isProjectingSceneBytes
				}
			}),
		[
			latestSceneStats,
			report,
			info,
			clientSceneBytes,
			optimizedSceneBytes,
			clientTextureBytes,
			optimizedTextureBytes,
			optimizationRuntime.isSceneSizeLoading,
			optimizationRuntime.isProjectingSceneBytes
		]
	)

	const sizeInfo: SizeInfo = {
		initialSceneBytes: resolvedMetrics.sceneBytes.initial,
		currentSceneBytes: resolvedMetrics.sceneBytes.current,
		// Only meaningful when Draco is what makes the two diverge.
		workingSceneBytes:
			runtimeDracoReport?.isWorthApplying && workingSceneBytes != null
				? workingSceneBytes
				: null,
		initialTextureBytes: resolvedMetrics.textureBytes.initial,
		currentTextureBytes: resolvedMetrics.textureBytes.current,
		isSceneSizeComputing: resolvedMetrics.isSceneSizeComputing,
		isInitialMetricsHydrating: resolvedMetrics.isInitialMetricsHydrating
	}

	// Keyed on what the displayed run actually did, not on the settings currently
	// staged for the next one. `plannedOptimizations` is the live atom the preset
	// cards and the advanced panel write, and the results panel renders beside
	// both, so gating on it made an already-finished result restate itself: flip
	// mesh reduction on and an untouched triangle count started reading as a
	// failed reduction, pick a preset after a simplifying pass and the reduction
	// that just happened disappeared. The persisted stats carry the answer for a
	// reopened scene, whose in-memory report has no applied steps of its own.
	const didSimplify =
		(report?.appliedOptimizations?.includes('simplification') ?? false) ||
		(latestSceneStats?.appliedOptimizations?.includes('simplification') ??
			false)

	// Measured, not projected. The ratio is still read from the live settings as
	// the "requested" figure to compare against.
	const simplificationOutcome = useMemo(
		() =>
			didSimplify
				? resolveSimplificationOutcome(
						report,
						plannedOptimizations.simplification?.ratio
					)
				: null,
		[report, didSimplify, plannedOptimizations.simplification]
	)

	// The same reading as simplification's: what the displayed run did. Only
	// the in-memory report carries the before and after, so a reopened scene
	// shows no mesh row, as it shows no triangle reduction.
	const didMerge =
		report?.appliedOptimizations?.includes('mesh merging') ?? false
	const mergedMeshesCount = didMerge
		? (report?.stats.meshesCount ?? null)
		: null

	return {
		info,
		report,
		// The runtime value alone, deliberately. A pass clears it up front and
		// sets it only if a geometry phase measured Draco, so it always describes
		// the latest run. Falling back to the optimizer's own `report.draco`
		// resurrected the previous measurement after a texture-only pass, which
		// also invalidates any projected size it was quoting.
		dracoReport: runtimeDracoReport ?? null,
		publishedEncoding: optimizationRuntime.publishedEncoding,
		simplificationOutcome,
		mergedMeshesCount,
		resolvedMetrics,
		isPending,
		isLoadingOriginal,
		isOriginalUnreadable: isOpen && stored !== null && unreadable,
		retryOriginal,
		sourceWait,
		isOptimizerPreparing: isPreparing,
		isOptimizerReady: isReady,
		hasImproved: resolvedMetrics.hasImproved,
		hasCompletedOptimizationPass,
		sizeInfo,
		optimizingStep,
		derive,
		applyPlanned
	}
}
