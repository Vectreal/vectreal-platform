import { ModelExporter } from '@vctrl/core/model-exporter'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useRevalidator } from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'
import { toast } from 'sonner'

import {
	isBillingLimitError,
	limitNoticeOf
} from '../../../../../lib/domain/billing/client/billing-limit-error'
import { runPublishExportInWorker } from '../../../../../lib/domain/scene/client/publish-export'
import {
	publishSceneFromGlb,
	publishWithLiveModel
} from '../../../../../lib/domain/scene/client/scene-publish'
import {
	lightBakeWarning,
	occlusionBakeWarning
} from '../../../../../lib/domain/scene/client/studio-finish-reasons'
import {
	currentSceneIdAtom,
	hasUnsavedChangesAtom,
	isPreviewModeAtom,
	lastSavedAtAtom,
	lastSavedSceneMetaAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	dispatchSaveProgressAtom,
	runningOperationAtom
} from '../../../../../lib/stores/save-progress-store'
import {
	isModelUpdatingAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import { useUnpublishedSettings } from '../../../optimization/use-publication-state'
import { usePublishedFileIsCurrent } from '../../../optimization/use-publish-size-projection'
import {
	reusableFinish,
	settledPreview,
	usePublishExport,
	useShowPublishedFinish
} from '../../compose-sidebar/lighting-settings/use-bake-preview'

import type {
	PublishSceneResponse,
	ScenePublishStateResponse
} from '../../../../../types/api'
import type { SaveSceneFn } from '../../../../../types/publisher-scene'
import type { PublishExportProgress } from '../../../../../workers/publish-export.worker.types'

export interface PublishSceneController {
	/** Publishes the scene as it is now; the editor stays usable meanwhile. */
	publish: () => Promise<ScenePublishStateResponse | void>
	/** Whether a publish is running, wherever it was started. */
	isPublishing: boolean
	/**
	 * Why the last publish of the open scene did not ship, until the next one
	 * starts. Another scene opened since has none of its own.
	 */
	error: string | null
}

/**
 * Publishing the scene on screen: save, export, bake, encode, upload.
 *
 * Owned by the publisher shell rather than the Publish sidebar, because a
 * publish no longer holds the editor: the sidebar can close while one runs,
 * which unmounts it, and the progress panel retries a failed one. Both read
 * this one run.
 *
 * Everything the file is made from is taken when Publish is pressed: the
 * saved scene (it saves first), the model document and the export settings.
 * Save waits out a publish (`runningOperationAtom`), so the saved scene the
 * server fingerprints at the end is still that one, and an edit made while
 * it runs stays an unsaved change rather than reading as published.
 */
export function usePublishScene({
	sceneId,
	saveSceneSettings
}: {
	sceneId?: string
	saveSceneSettings: SaveSceneFn
}): PublishSceneController {
	const csrfToken = useAuthenticityToken()
	const [failure, setFailure] = useState<{
		sceneId?: string
		message: string
	} | null>(null)
	const setError = useCallback(
		(message: string | null) =>
			setFailure(message === null ? null : { sceneId, message }),
		[sceneId]
	)
	const dispatchProgress = useSetAtom(dispatchSaveProgressAtom)
	const { optimizer, file } = useModelContext(true)
	const navigate = useNavigate()
	const revalidator = useRevalidator()
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	const { isPending: isOptimizing, passRevision } = useAtomValue(
		optimizationRuntimeAtom
	)
	const setOptimizationRuntime = useSetAtom(optimizationRuntimeAtom)
	const publishExport = usePublishExport()
	const store = useStore()
	const showPublishedFinish = useShowPublishedFinish()
	const exporterRef = useRef<ModelExporter>(new ModelExporter())
	const isPublishing = useAtomValue(runningOperationAtom) === 'publish'
	// Only what an embed reads beside the model has changed, so the live file
	// stays. With nothing changed Republish builds it again on purpose.
	const publishedFileIsCurrent = usePublishedFileIsCurrent()
	const hasUnpublishedSettings = useUnpublishedSettings().length > 0
	const keepsModel = publishedFileIsCurrent && hasUnpublishedSettings

	// Closing or reloading the tab ends the publish with it, so the browser
	// asks first. Leaving within the app keeps the tab, and the publish
	// finishes there.
	useEffect(() => {
		if (!isPublishing) return
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			event.preventDefault()
			event.returnValue = ''
		}
		window.addEventListener('beforeunload', handleBeforeUnload)
		return () => window.removeEventListener('beforeunload', handleBeforeUnload)
	}, [isPublishing])

	// The stats describe the scene published, so they wait for it to be the one
	// open: another opened meanwhile keeps its own.
	const recordStats = useCallback(
		(publishedSceneId: string, { stats }: PublishSceneResponse) => {
			if (!stats || store.get(currentSceneIdAtom) !== publishedSceneId) return
			setOptimizationRuntime((prev) => ({ ...prev, latestSceneStats: stats }))
		},
		[store, setOptimizationRuntime]
	)

	const publish = useCallback(async () => {
		// It saves and exports the model, which is not what the settings say
		// until it has finished updating.
		if (store.get(isModelUpdatingAtom)) {
			setError('The model is updating. Publish once it is done.')
			return
		}
		const document = optimizer?.isReady ? optimizer._getDocument?.() : undefined
		if (!document) {
			setError(
				optimizer?.isReady
					? 'Model not loaded or optimization failed.'
					: 'Model is not ready yet. Load and optimize your scene first.'
			)
			return
		}

		const requiresSaveBeforePublish = !sceneId || hasUnsavedChanges
		setError(null)
		dispatchProgress({
			type: 'publish-started',
			saves: requiresSaveBeforePublish,
			keepsModel
		})
		const onExportProgress = (progress: PublishExportProgress) =>
			dispatchProgress(
				progress.stage === 'uvs'
					? { type: 'publish-step', key: 'uvs' }
					: progress.stage === 'textures'
						? {
								type: 'publish-step',
								key: 'textures',
								done: progress.texturesDone,
								total: progress.texturesTotal
							}
						: {
								type: 'publish-step',
								key: progress.stage,
								done: progress.fraction,
								total: 1
							}
			)
		// The scene this publish writes to; a failure is kept with it.
		let targetSceneId = sceneId
		try {
			// First, so the saved scene is the one on screen now; the server
			// fingerprints it when the publish lands. Saving after the export
			// saved whatever the author had changed by then.
			if (requiresSaveBeforePublish) {
				const saveResult = await saveSceneSettings()
				targetSceneId =
					typeof saveResult === 'object' &&
					saveResult &&
					'sceneId' in saveResult
						? (saveResult.sceneId ?? sceneId)
						: sceneId

				if (!sceneId && targetSceneId) {
					navigate(`/publisher/${targetSceneId}`, { replace: true })
				}
			}

			if (!targetSceneId) {
				throw new Error('Save succeeded but scene ID is missing. Please retry.')
			}

			// What a save by somebody else would no longer match; the server then
			// refuses rather than publish changes nobody here has seen.
			const savedMeta = store.get(lastSavedSceneMetaAtom)
			const madeFrom = {
				settingsUpdatedAt: store.get(lastSavedAtAtom),
				name: savedMeta?.name ?? '',
				description: savedMeta?.description ?? ''
			}

			if (keepsModel) {
				dispatchProgress({ type: 'publish-step', key: 'commit' })
				const published = await publishWithLiveModel({
					sceneId: targetSceneId,
					csrfToken,
					madeFrom
				})
				if (published) {
					recordStats(targetSceneId, published.response)
					dispatchProgress({ type: 'published' })
					revalidator.revalidate()
					toast.success('Scene published successfully.')
					return published.publishState
				}
				// The server knows better: publish with a new file after all.
			}

			// A bake still drawing is the finish this publish ships, so it is
			// waited for rather than baked a second time beside it.
			const current = await settledPreview(
				store,
				document,
				publishExport.finishKey
			)
			// A current finish is encoded as it is, unless a bake in it failed,
			// which baking again may well not.
			let finish = reusableFinish(current)
			const bakes = !finish && publishExport.bakesAnything
			// A finish baked here is kept on this device, as one drawn in the
			// Lighting tool is, so the next publish encodes it; it is never saved.
			let glb: Uint8Array
			if (finish) {
				glb = new Uint8Array(finish.bytes)
			} else {
				dispatchProgress({ type: 'publish-step', key: 'export' })
				;({ data: glb } = await exporterRef.current.exportDocumentGLB(document))
			}
			if (bakes) {
				const baked = await runPublishExportInWorker(
					{ glb, ...publishExport.finishRequest },
					onExportProgress
				)
				// Shown on the model, so the publisher shows what shipped.
				await showPublishedFinish(
					{ document, passRevision, bakes: publishExport.finishKey },
					baked
				)
				finish = {
					bytes: baked.buffer,
					reports: { occlusion: baked.occlusion, lights: baked.lights }
				}
				glb = new Uint8Array(baked.buffer)
			}

			const encoded = await runPublishExportInWorker(
				{ glb, ...publishExport.request },
				onExportProgress
			)
			// The encode bakes nothing; what shipped baked is the finish's.
			const result = { ...encoded, ...finish?.reports }
			const glbData = new Uint8Array(result.buffer)
			// It ships without a bake that failed, so that row must not read as done.
			for (const key of ['occlusion', 'lights'] as const) {
				const outcome = result[key]
				if (outcome && 'failed' in outcome) {
					dispatchProgress({ type: 'publish-step-failed', key })
				}
			}

			const keptTextures = result.textures?.kept ?? []
			if (keptTextures.length > 0) {
				toast.warning(
					`${keptTextures.length} texture${keptTextures.length === 1 ? '' : 's'} could not be GPU-compressed and shipped as before.`,
					{ description: keptTextures[0].reason }
				)
			}

			const baseName = file?.name?.replace(/\.[^/.]+$/, '') || 'scene'
			const reportUpload = (fraction: number) =>
				dispatchProgress({
					type: 'publish-step',
					key: 'upload',
					done: Math.round(glbData.byteLength * fraction),
					total: glbData.byteLength
				})
			reportUpload(0)
			const publishResult = await publishSceneFromGlb({
				sceneId: targetSceneId,
				csrfToken,
				baseFileName: baseName,
				glbData,
				madeFrom,
				onUploadProgress: reportUpload,
				onCommitting: () =>
					dispatchProgress({ type: 'publish-step', key: 'commit' })
			})

			// Only once it has shipped, and only if the document exported is the
			// one on screen: the same document object, so no other scene or upload
			// replaced it; no pass running when Publish was pressed; and no pass
			// started since. A pass clears publishedEncoding the moment it starts,
			// before its restore replaces the document, so in between the document
			// check alone would write it back for the document on its way out. The figures
			// then describe that file, in the codecs the export chose, rather than
			// the Draco and WebP projection; otherwise the newer figures win.
			const sameDocument = optimizer?._getDocument?.() === document
			const ktx2Total =
				(result.textures?.encoded.length ?? 0) +
				(result.textures?.kept.length ?? 0)
			recordStats(targetSceneId, publishResult.response)
			setOptimizationRuntime((prev) => ({
				...prev,
				...(sameDocument && !isOptimizing && prev.passRevision === passRevision
					? {
							optimizedSceneBytes: glbData.byteLength,
							optimizedTextureBytes: result.textureBytes,
							clientSceneBytes: prev.clientSceneBytes ?? glbData.byteLength,
							publishedEncoding: {
								geometryCodec: result.geometryCodec,
								geometrySizes: result.geometrySizes,
								...(result.textures && ktx2Total > 0
									? {
											ktx2Textures: {
												encoded: result.textures.encoded.length,
												total: ktx2Total
											}
										}
									: {})
							}
						}
					: {})
			}))

			// Only once it shipped: the warning says what the published file lacks.
			for (const warning of [
				occlusionBakeWarning(result.occlusion),
				lightBakeWarning(result.lights)
			]) {
				if (warning) {
					toast.warning(warning.message, { description: warning.description })
				}
			}

			dispatchProgress({ type: 'published' })
			revalidator.revalidate()
			toast.success('Scene published successfully.')
			return publishResult.publishState
		} catch (error) {
			console.error('Failed to publish scene:', error)

			const message =
				error instanceof Error ? error.message : 'Failed to publish scene'
			const limit = isBillingLimitError(error) ? limitNoticeOf(error) : null
			dispatchProgress({ type: 'publish-failed', message, limit })
			/*
			  A limit is drawn with the press that raises it, in the publish footer
			  or the save panel, so it is neither the line under the button nor a
			  toast: both would say it again without the way forward. Preview
			  hides both, so there the toast is all that says it.
			*/
			if (limit) {
				if (store.get(isPreviewModeAtom)) toast.error(message)
				return
			}
			setFailure({ sceneId: targetSceneId, message })
			toast.error(message)
			return
		}
	}, [
		csrfToken,
		optimizer,
		saveSceneSettings,
		hasUnsavedChanges,
		sceneId,
		navigate,
		revalidator,
		setOptimizationRuntime,
		file,
		store,
		publishExport,
		showPublishedFinish,
		isOptimizing,
		passRevision,
		dispatchProgress,
		setError,
		keepsModel,
		recordStats
	])

	const error = failure && failure.sceneId === sceneId ? failure.message : null
	return { publish, isPublishing, error }
}
