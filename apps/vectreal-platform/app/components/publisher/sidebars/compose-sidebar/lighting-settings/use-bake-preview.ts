import { ModelExporter } from '@vctrl/core/model-exporter'
import { ModelLoader } from '@vctrl/core/model-loader'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom, useAtomValue, useStore } from 'jotai/react'
import { useCallback, useEffect, useMemo, useRef } from 'react'

import {
	resolvePublishGeometryOptions,
	rewriteStudioFinishInWorker,
	runPublishExportInWorker
} from '../../../../../lib/domain/scene/client/publish-export'
import {
	failuresToReport,
	failWith,
	passFailure,
	StudioFinishError,
	studioFinishFailure
} from '../../../../../lib/domain/scene/client/studio-finish-reasons'
import { STUDIO_FINISH_FILENAME } from '../../../../../lib/domain/scene/scene-asset-roles'
import {
	bakesKey,
	eligibleBakes,
	publishBakes
} from '../../../../../lib/domain/scene/studio-finish'
import { useErrorReport } from '../../../../../lib/observability/use-error-report'
import {
	deleteCachedFinish,
	readCachedFinish,
	writeCachedFinish
} from '../../../../../lib/persistence/studio-finish-cache'
import {
	bakePreviewAtom,
	currentSceneIdAtom,
	hasUnsavedChangesAtom,
	openingFramedAtom,
	savedFinishSourceAtom,
	type BakePreview
} from '../../../../../lib/stores/publisher-config-store'
import { runningOperationAtom } from '../../../../../lib/stores/save-progress-store'
import {
	documentOptimizationsAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import { lightingAtom } from '../../../../../lib/stores/scene-settings-store'
import { disposeModel } from '../../../optimization/use-hold-to-compare'
import {
	useCompressesTexturesForGpu,
	useSizeExcludesTextureEncoding,
	type NextPublishFinish,
	type SizePartLeftOut
} from '../../../optimization/use-publish-size-projection'
import { useStudioFinishPlan } from './use-studio-finish-plan'

import type { StudioFinishFile } from '../../../../../lib/domain/scene/studio-finish'
import type {
	BakePassOutcome,
	PublishExportOutcome
} from '../../../../../workers/publish-export.worker.types'
import type { LightingSettings } from '@vctrl/core'
import type { Object3D } from 'three'

/**
 * What publishing would export now, in its two parts. The studio finish is
 * the bake alone, the model with occlusion and light maps drawn in and no
 * codec applied, keyed on what it bakes down to the lights a light map holds.
 * The publish encode then takes the finish, or the model when nothing is
 * baked, and applies the codecs the scene asks for. Keeping the codecs out of
 * the finish is what lets a codec switch, such as GPU-compressed textures,
 * leave a finish that took minutes to draw in place.
 */
export function usePublishExport() {
	const lighting = useAtomValue(lightingAtom)
	// The settings the document was derived from, as publish reads them.
	const optimizations = useAtomValue(documentOptimizationsAtom)
	const { dracoReport } = useAtomValue(optimizationRuntimeAtom)
	const ktx2 = useCompressesTexturesForGpu()
	const plan = useStudioFinishPlan()
	return useMemo(() => {
		// The key stays the lighting's: a bake with nothing to take draws the
		// same file whether it runs or not, so the plan landing leaves a
		// preview made before it current.
		const asked = publishBakes(lighting)
		const bakes = eligibleBakes(asked, plan)
		const geometry = resolvePublishGeometryOptions(optimizations, dracoReport)
		return {
			/** The bake alone: no Draco or meshopt, no KTX2. */
			finishRequest: { dracoWorthApplying: false, ktx2: false, ...bakes },
			finishKey: finishKeyOf(lighting),
			/** The codecs publish encodes the finish, or the model, with. */
			request: { ...geometry, ktx2, occlusion: false, lights: false as const },
			bakesAnything: bakes.occlusion || Boolean(bakes.lights),
			/** Whether the lighting asks for any bake, whether or not it can run. */
			asksAnything: asked.occlusion || Boolean(asked.lights)
		}
	}, [lighting, optimizations, dracoReport, ktx2, plan])
}

/** What a finish for `lighting` is keyed on: what it bakes, nothing else. */
export const finishKeyOf = (lighting: LightingSettings | undefined) =>
	JSON.stringify(bakesKey(lighting))

/**
 * Whether a preview still belongs to the document on screen and to what
 * publishing would bake. A new model, optimization pass or bake leaves it
 * describing something else, so it reads as no preview at all. A codec
 * switch does not: publish encodes the finish as it is.
 */
const isCurrent = (
	preview: BakePreview | null,
	now: { document: unknown; passRevision: number; finishKey: string }
): preview is BakePreview =>
	preview !== null &&
	preview.source.document === now.document &&
	preview.source.passRevision === now.passRevision &&
	preview.source.bakes === now.finishKey

/** The preview while it is current; see `isCurrent`. */
export function useCurrentPreview(): BakePreview | null {
	const preview = useAtomValue(bakePreviewAtom)
	const { optimizer } = useModelContext(true)
	const { passRevision } = useAtomValue(optimizationRuntimeAtom)
	const { finishKey } = usePublishExport()
	const document = optimizer?._getDocument?.()
	return isCurrent(preview, { document, passRevision, finishKey })
		? preview
		: null
}

/**
 * The studio finish the next publish ships, for the size the publisher shows,
 * decided as publish decides it: a current preview whose bakes all worked is
 * encoded as it is, whatever the plan says since; without one, publish bakes
 * when the lighting asks for something the model can take.
 */
export function useNextPublishFinish(): NextPublishFinish | null {
	const { bakesAnything, finishKey } = usePublishExport()
	const bytes = reusableFinish(useCurrentPreview())?.bytes ?? null
	return useMemo(
		() => (bytes || bakesAnything ? { key: finishKey, bytes } : null),
		[bakesAnything, finishKey, bytes]
	)
}

/**
 * Whether the size shown leaves out a studio finish: a projection, for a
 * scene whose publish bakes one not drawn yet, which only the bake measures.
 */
export function useSizeExcludesStudioFinish(): boolean {
	const finish = useNextPublishFinish()
	const { optimizedSceneBytes, publishedEncoding } = useAtomValue(
		optimizationRuntimeAtom
	)
	return (
		finish !== null &&
		finish.bytes === null &&
		typeof optimizedSceneBytes === 'number' &&
		!publishedEncoding
	)
}

/** What the size shown leaves out, for the surfaces that show it. */
export function useSizeLeavesOut(): SizePartLeftOut[] {
	const textures = useSizeExcludesTextureEncoding()
	const finish = useSizeExcludesStudioFinish()
	return useMemo(
		() => [
			...(textures ? (['GPU textures'] as const) : []),
			...(finish ? (['studio finish'] as const) : [])
		],
		[textures, finish]
	)
}

type Store = ReturnType<typeof useStore>

/**
 * The preview once no bake is drawing, current for `document` and the bakes
 * `finishKey` names, read from the store rather than a render: a save or
 * publish asks after awaiting, when the render it started from is long gone.
 */
export async function settledPreview(
	store: Store,
	document: unknown,
	finishKey: string
): Promise<BakePreview | null> {
	await new Promise<void>((resolve) => {
		if (store.get(bakePreviewAtom)?.status !== 'baking') return resolve()
		const unsubscribe = store.sub(bakePreviewAtom, () => {
			if (store.get(bakePreviewAtom)?.status === 'baking') return
			unsubscribe()
			resolve()
		})
	})
	const preview = store.get(bakePreviewAtom)
	const { passRevision } = store.get(optimizationRuntimeAtom)
	return isCurrent(preview, { document, passRevision, finishKey })
		? preview
		: null
}

/*
  A finish gone stale is cleared, unless all that changed is the document
  and nothing its bakes read: a material's color or roughness, say. Then the
  new values are written onto it in the worker, a moment instead of a bake,
  while it reads as drawing; if the bakes would read something new it is
  cleared after all. One that failed is cleared, to be baked again.
*/
function useFinishRewrite(current: BakePreview | null) {
	const [preview, setPreview] = useAtom(bakePreviewAtom)
	const { optimizer } = useModelContext(true)
	const { passRevision, isPending } = useAtomValue(optimizationRuntimeAtom)
	const { finishKey } = usePublishExport()
	const exporter = useMemo(() => new ModelExporter(), [])
	const loader = useMemo(() => new ModelLoader(), [])
	const document = optimizer?._getDocument?.()
	// The rewrite in flight: a newer one stops it, so workers never pile up
	// while edits come faster than a rewrite.
	const runningRef = useRef<AbortController | null>(null)
	useEffect(() => () => runningRef.current?.abort(), [])

	useEffect(() => {
		if (!preview || current) return
		const { file, finishInput } = preview
		// A rewrite in flight holds its file, so a newer change supersedes it
		// rather than losing the finish; a bake in flight holds none.
		if (
			preview.status === 'failed' ||
			!file ||
			!finishInput ||
			anyBakeFailed(preview.reports) ||
			preview.source.bakes !== finishKey ||
			!document
		) {
			setPreview(null)
			return
		}
		// A pass rewrites the document in place: wait for the one it lands on.
		if (isPending) return
		const source = { document, passRevision, bakes: finishKey }
		const { reports, uvLayoutFailure, durationMs, shown } = preview
		setPreview({
			status: 'baking',
			source,
			shown,
			reports,
			file,
			uvLayoutFailure,
			finishInput,
			durationMs
		})
		const stale = () =>
			setPreview((now) => (now?.source === source ? null : now))
		runningRef.current?.abort()
		const running = new AbortController()
		runningRef.current = running
		void (async () => {
			try {
				const { data } = await exporter.exportDocumentGLB(document)
				if (running.signal.aborted) return
				const buffer = await rewriteStudioFinishInWorker(
					{ finish: file, working: data, input: finishInput },
					running.signal
				)
				if (!buffer) return stale()
				const next = await finishedPreview(
					loader,
					source,
					{
						buffer,
						occlusion: reports?.occlusion,
						lights: reports?.lights,
						uvLayoutFailure,
						finishInput
					},
					durationMs
				)
				setPreview((now) => {
					if (now?.source !== source) {
						if (next.model) disposeModel(next.model)
						return now
					}
					return { ...next, shown: now.shown }
				})
			} catch (error) {
				// Stopped for a newer one, which owns the preview now.
				if (running.signal.aborted) return
				console.warn('Rewriting the studio finish failed:', error)
				stale()
			}
		})()
	}, [
		current,
		preview,
		document,
		passRevision,
		isPending,
		finishKey,
		exporter,
		loader,
		setPreview
	])
}

/*
  Owns the preview's lifetime from the publisher route, which outlives the
  panel: a preview gone stale is cleared, and a baked model is freed only once
  the viewer has stopped drawing it, after the commit that replaced it.
*/
function usePreviewLifetime(current: BakePreview | null) {
	const [preview, setPreview] = useAtom(bakePreviewAtom)
	const drawnRef = useRef<Object3D | undefined>(undefined)

	// A finish that fails leaves the publisher working, so nothing else would
	// report it. Keyed on the failure and reports, which survive showing and
	// hiding the preview, so one failure is reported once.
	const failure = current?.failure
	const reports = current?.reports
	const uvLayoutFailure = current?.uvLayoutFailure
	const reportable = useMemo(() => {
		const reported = failuresToReport({ failure, reports, uvLayoutFailure })
		// One report per run, naming every fault in it.
		return reported.length > 0
			? new Error(
					`Studio finish ${reported
						.map(({ reason, detail }) => `${reason}: ${detail}`)
						.join('; ')}`
				)
			: undefined
	}, [failure, reports, uvLayoutFailure])
	useErrorReport(reportable, 'client-fallback')

	useFinishRewrite(current)

	useEffect(() => {
		const previous = drawnRef.current
		drawnRef.current = preview?.model
		if (previous && previous !== preview?.model) disposeModel(previous)
	}, [preview?.model])

	useEffect(
		() => () => {
			if (drawnRef.current) disposeModel(drawnRef.current)
			drawnRef.current = undefined
			setPreview(null)
		},
		[setPreview]
	)
}

/** How many materials a bake reached; none when it failed. */
export const bakedCount = (report: BakePassOutcome | undefined) =>
	report && 'baked' in report ? report.baked.length : 0

/** What a preview says while it draws: which step, and how far it has come. */
export const drawingLabel = (progress: BakePreview['progress']) => {
	if (!progress) return 'Drawing the finish'
	if (progress.stage === 'uvs') return 'Preparing the model'
	if (progress.stage === 'textures') {
		return `Compressing textures (${progress.texturesDone} of ${progress.texturesTotal})`
	}
	return `Drawing the ${progress.stage === 'occlusion' ? 'depth' : 'environment lights'} (${Math.round(progress.fraction * 100)}%)`
}

/*
  A finished bake as a preview to show: the bakes it reports, its file
  loaded for the viewer, and the file itself, which publish encodes.
  Throws the first bake's reason when every bake failed, since then it has
  nothing to show; publish ships whichever bake worked.
*/
async function finishedPreview(
	loader: ModelLoader,
	source: BakePreview['source'],
	outcome: Pick<
		PublishExportOutcome,
		'buffer' | 'occlusion' | 'lights' | 'uvLayoutFailure' | 'finishInput'
	>,
	durationMs?: number
): Promise<BakePreview> {
	const reports = { occlusion: outcome.occlusion, lights: outcome.lights }
	const outcomes = [reports.occlusion, reports.lights].filter(
		(report) => report !== undefined
	)
	const failure = passFailure(outcomes[0])
	if (failure && outcomes.every((report) => 'failed' in report)) {
		throw new StudioFinishError(failure, reports)
	}
	const { scene } = await loader
		.loadToThreeJS(
			new File([outcome.buffer], 'baked.glb', { type: 'model/gltf-binary' })
		)
		.catch(failWith('unprepared'))
	return {
		status: 'ready',
		source,
		shown: true,
		model: scene,
		reports,
		file: outcome.buffer,
		uvLayoutFailure: outcome.uvLayoutFailure,
		finishInput: outcome.finishInput,
		durationMs
	}
}

/** A preview that drew nothing, with why, and every bake's report it has. */
function failedPreview(
	source: BakePreview['source'],
	error: unknown
): BakePreview {
	const failure = studioFinishFailure(error)
	console.warn('Studio finish failed:', failure)
	return {
		status: 'failed',
		source,
		shown: true,
		failure,
		...(error instanceof StudioFinishError && error.reports
			? { reports: error.reports }
			: {})
	}
}

/** The bakes a saved scene's finish source names; see `describeFinishSource`. */
const sourceBakes = (source: string): string | null | undefined =>
	(JSON.parse(source) as { bakes?: string | null }).bakes

/**
 * The studio finish this device keeps for the open scene, in both
 * directions. Call it once, from the publisher layout.
 *
 * A finish is never uploaded. While the scene on screen is the saved scene
 * (no pass, edit, save or publish since, and the bakes it saves are the ones
 * on screen), a finish drawn for it is kept under the saved scene's finish
 * source, and a kept one whose source still matches is restored as the
 * preview, so publish encodes it rather than baking again. A kept finish
 * whose source no longer matches is dropped. Without one, as on another
 * device, publish bakes.
 */
export function useDeviceFinish() {
	const [preview, setPreview] = useAtom(bakePreviewAtom)
	const current = useCurrentPreview()
	const saved = useAtomValue(savedFinishSourceAtom)
	const openSceneId = useAtomValue(currentSceneIdAtom)
	const framed = useAtomValue(openingFramedAtom)
	const { optimizer, file } = useModelContext(true)
	const { passRevision, savedPassRevision, isPending } = useAtomValue(
		optimizationRuntimeAtom
	)
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	const isIdle = useAtomValue(runningOperationAtom) === null
	const lighting = useAtomValue(lightingAtom)
	const { finishKey } = usePublishExport()
	const loader = useMemo(() => new ModelLoader(), [])
	const restoredRef = useRef<string | null>(null)
	const document = optimizer?._getDocument?.()
	const sceneId = saved?.sceneId
	const source = saved?.source ?? null
	const asSaved =
		Boolean(sceneId && source && document) &&
		// The key names the scene on screen, never one opened before it, and
		// that scene's own model has loaded: opening one scene from another
		// keeps the last one's document until the new model replaces it.
		sceneId === openSceneId &&
		framed?.sceneId === openSceneId &&
		framed.file === file &&
		!isPending &&
		isIdle &&
		passRevision === savedPassRevision &&
		!hasUnsavedChanges &&
		source !== null &&
		sourceBakes(source) === bakesKey(lighting)
	const key = asSaved ? `${sceneId}\n${source}` : null

	// Restores a kept finish, once per scene and source: one the author has
	// moved past is not brought back.
	useEffect(() => {
		if (!key || !sceneId || !source || !document || preview) return
		if (restoredRef.current === key) return
		restoredRef.current = key
		const bakesFor = { document, passRevision, bakes: finishKey }
		void (async () => {
			const kept = await readCachedFinish(sceneId)
			if (!kept) return
			if (kept.source !== source) {
				await deleteCachedFinish(sceneId)
				return
			}
			try {
				const { scene } = await loader.loadToThreeJS(
					new File([kept.file], STUDIO_FINISH_FILENAME, {
						type: 'model/gltf-binary'
					})
				)
				setPreview((now) => {
					// A preview the author started meanwhile is theirs.
					if (now) {
						disposeModel(scene)
						return now
					}
					return {
						status: 'ready',
						source: bakesFor,
						shown: true,
						model: scene,
						reports: kept.reports,
						file: kept.file,
						finishInput: kept.finishInput,
						keptAs: key
					}
				})
			} catch {
				// The scene opens without its finish, and publish bakes it.
			}
		})()
	}, [
		key,
		sceneId,
		source,
		document,
		preview,
		passRevision,
		finishKey,
		loader,
		setPreview
	])

	// Keeps a finish drawn for the saved scene, once per scene and source.
	// The last file and key written, so neither a re-render mid-write nor a
	// write the device refused (full, blocked, over the limit) repeats it.
	const writtenRef = useRef<{ file: ArrayBuffer; key: string } | null>(null)
	const keepable =
		Boolean(key) &&
		current?.keptAs !== key &&
		bakedAnything(current) &&
		reusableFinish(current) !== undefined
	useEffect(() => {
		const finish = reusableFinish(current)
		if (!keepable || !key || !sceneId || !source || !finish) return
		const file = finish.bytes
		const written = writtenRef.current
		if (written?.file === file && written.key === key) return
		writtenRef.current = { file, key }
		void writeCachedFinish(sceneId, {
			source,
			reports: finish.reports,
			file,
			finishInput: current?.finishInput
		}).then((kept) => {
			if (!kept) return
			setPreview((now) => (now?.file === file ? { ...now, keptAs: key } : now))
		})
	}, [keepable, key, sceneId, source, current, setPreview])
}

/**
 * Shows the finish a publish just baked as the preview, so the publisher
 * shows the finish it shipped and a save keeps it. For a bake run with the
 * document and request on screen; a failure to show it leaves the publish as
 * it was.
 */
export function useShowPublishedFinish() {
	const [, setPreview] = useAtom(bakePreviewAtom)
	const loader = useMemo(() => new ModelLoader(), [])
	return useCallback(
		async (source: BakePreview['source'], outcome: PublishExportOutcome) => {
			try {
				const next = await finishedPreview(loader, source, outcome)
				setPreview((current) => {
					// A preview asked for since, of other lights or codecs, is the
					// author's newer request and stays.
					if (current && current.source.bakes !== source.bakes) {
						if (next.model) disposeModel(next.model)
						return current
					}
					// One of the same export still drawing is dropped when it lands.
					return { ...next, shown: current?.shown ?? true }
				})
			} catch (error) {
				// Every bake failed. The publish already warned about it; the
				// preview says so too, as one that failed would.
				setPreview((current) =>
					current && current.source.bakes !== source.bakes
						? current
						: failedPreview(source, error)
				)
			}
		},
		[loader, setPreview]
	)
}

const anyBakeFailed = (reports: BakePreview['reports']) =>
	[reports?.occlusion, reports?.lights].some(
		(report) => report !== undefined && 'failed' in report
	)

/**
 * A current preview's file and reports, when every bake in it worked: the
 * finish publish encodes rather than baking again. A failed bake may well
 * work on a second try, so that one is baked again instead.
 */
export function reusableFinish(
	preview: BakePreview | null
): StudioFinishFile | undefined {
	return preview?.status === 'ready' &&
		preview.file &&
		!anyBakeFailed(preview.reports)
		? {
				bytes: preview.file,
				reports: {
					occlusion: preview.reports?.occlusion,
					lights: preview.reports?.lights
				}
			}
		: undefined
}

/** Whether a finished preview changed anything a viewer would draw. */
export const bakedAnything = (preview: BakePreview | null) =>
	bakedCount(preview?.reports?.occlusion) +
		bakedCount(preview?.reports?.lights) >
	0

/**
 * Whether the author shows a finished preview in place of the model. A bake
 * that changed nothing has no switch to turn it off, and its copy would only
 * freeze an animated model in its rest pose.
 */
export const isFinishShown = (
	preview: BakePreview | null
): preview is BakePreview =>
	preview?.status === 'ready' && bakedAnything(preview) && preview.shown

/** What the viewer is doing with the model the bake would stand in for. */
export interface ShownBakeContext {
	isLightingOpen: boolean
	/** Whether the viewer can pose the model: it has clips the runtime may play. */
	canAnimate: boolean
	/** Whether a clip is playing right now. */
	isAnimating: boolean
	/** Whether a clip holds the model off its bind pose, as the viewer reports it. */
	isPosed: boolean
}

export interface ShownBake {
	/** The baked copy the viewer draws in place of the model, if any. */
	model: Object3D | undefined
	/** Whether a finish the author shows is held back because the model is posed. */
	heldByPose: boolean
}

/**
 * The baked model the viewer shows in place of the model, while the author
 * shows it. Call it once, from the publisher route: it also owns the
 * preview's lifetime.
 *
 * The viewer never animates the copy it draws in place of the model, so the
 * copy only matches the model while the model rests in its bind pose, which
 * keeps it in every tool. While a clip poses the model (playing, paused
 * mid-clip, scrubbed or held at its end) the copy is held back, except inside
 * the Lighting tool while nothing plays, where the author asked to look at
 * the bake.
 */
export function useShownBake({
	isLightingOpen,
	canAnimate,
	isAnimating,
	isPosed
}: ShownBakeContext): ShownBake {
	const preview = useCurrentPreview()
	usePreviewLifetime(preview)
	const shows = isFinishShown(preview)
	const matchesModel =
		!canAnimate || !isPosed || (isLightingOpen && !isAnimating)
	return {
		model: shows && matchesModel ? preview.model : undefined,
		heldByPose: shows && !matchesModel
	}
}

/**
 * Bakes what publishing would bake, off the main thread: the publish worker
 * runs with only the bakes on, and its GLB is shown in place of the model.
 * One preview at a time; baking again replaces it.
 */
export function useBakePreview() {
	const [, setPreview] = useAtom(bakePreviewAtom)
	const preview = useCurrentPreview()
	const { optimizer, file } = useModelContext(true)
	const { passRevision, isPending } = useAtomValue(optimizationRuntimeAtom)
	const publishExport = usePublishExport()
	const exporter = useMemo(() => new ModelExporter(), [])
	const loader = useMemo(() => new ModelLoader(), [])
	const document = optimizer?._getDocument?.()

	// A pass rewrites the document in place, so a bake mid-pass would capture
	// a model that is neither the one before nor the one after.
	const canBake = Boolean(document) && !isPending && publishExport.bakesAnything

	const bake = useCallback(async () => {
		if (!document || isPending || !publishExport.bakesAnything) return
		const source = { document, passRevision, bakes: publishExport.finishKey }
		const started = performance.now()
		// The model it replaces is freed once the viewer lets go of it.
		setPreview({ status: 'baking', source, shown: true })
		// Written only while this bake is still the latest one; a result that
		// lost was never drawn, so it is freed at once.
		const settle = (next: BakePreview) =>
			setPreview((current) => {
				if (current?.source !== source) {
					if (next.model) disposeModel(next.model)
					return current
				}
				return next
			})
		// The worker reports before it finishes, so this lands only while baking.
		const report = (progress: NonNullable<BakePreview['progress']>) =>
			setPreview((current) =>
				current?.source === source ? { ...current, progress } : current
			)

		try {
			const { data } = await exporter
				.exportDocumentGLB(document)
				.catch(failWith('unprepared'))
			const outcome = await runPublishExportInWorker(
				{ glb: data, ...publishExport.finishRequest },
				report
			)
			settle(
				await finishedPreview(
					loader,
					source,
					outcome,
					performance.now() - started
				)
			)
		} catch (error) {
			settle(failedPreview(source, error))
		}
	}, [
		publishExport,
		document,
		exporter,
		isPending,
		loader,
		passRevision,
		setPreview
	])

	const setShown = useCallback(
		(shown: boolean) =>
			setPreview((current) => (current ? { ...current, shown } : current)),
		[setPreview]
	)

	return {
		preview,
		canBake,
		/** Whether any bake will run: asked for, and able to take a material. */
		bakesAnything: publishExport.bakesAnything,
		/** Whether the lighting asks for any bake at all. */
		asksAnything: publishExport.asksAnything,
		isOptimizing: isPending,
		// The viewer draws the preview unanimated, in its rest pose.
		isAnimated: Boolean(file?.animations?.length),
		bake,
		setShown
	}
}
