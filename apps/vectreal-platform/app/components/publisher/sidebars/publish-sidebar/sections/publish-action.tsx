import { ModelExporter } from '@vctrl/core/model-exporter'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useCallback, useRef, useState, type FC, type ReactNode } from 'react'
import { useNavigate, useRevalidator } from 'react-router'
import { toast } from 'sonner'

import {
	isBillingLimitError,
	toUpgradeModalPayload
} from '../../../../../lib/domain/billing/client/billing-limit-error'
import { runPublishExportInWorker } from '../../../../../lib/domain/scene/client/publish-export'
import { publishSceneFromGlb } from '../../../../../lib/domain/scene/client/scene-publish'
import {
	lightBakeWarning,
	occlusionBakeWarning
} from '../../../../../lib/domain/scene/client/studio-finish-reasons'
import {
	bakePreviewAtom,
	hasUnsavedChangesAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	dispatchSaveProgressAtom,
	runningOperationAtom
} from '../../../../../lib/stores/save-progress-store'
import { optimizationRuntimeAtom } from '../../../../../lib/stores/scene-optimization-store'
import {
	buildUpgradeModalState,
	upgradeModalAtom
} from '../../../../../lib/stores/upgrade-modal-store'
import { PublishingSection } from '../../../../publishing/scene-publish-sections/publishing-section'
import {
	useDownloadExtras,
	usePublishedFileState
} from '../../../optimization/use-publish-size-projection'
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

type PublishStatus = 'idle' | 'saving' | 'publishing' | 'success' | 'error'

/** The footer's line while republishing would ship the same file. */
export const UP_TO_DATE_NOTE =
	'Up to date. Setting changes go live when you save.'

interface PublishActionProps {
	sceneId?: string
	publishState: ScenePublishStateResponse
	saveSceneSettings: SaveSceneFn
	/** Passed to the status line's row: the island's way into the Publish view. */
	statusAction?: ReactNode
}

/**
 * Publishing the scene on screen: export, bake, encode, upload, and the
 * shared Publishing section that starts it and shows its state.
 *
 * Out of the Publish view so the sidebar can pin it in its footer, in view
 * on every one of its views: the Publish button had sat at the bottom of a
 * column that every new setting pushed further down.
 */
export const PublishAction: FC<PublishActionProps> = ({
	sceneId,
	publishState,
	saveSceneSettings,
	statusAction
}) => {
	const [publishStatus, setPublishStatus] = useState<PublishStatus>('idle')
	const [publishError, setPublishError] = useState<string | null>(null)
	const dispatchProgress = useSetAtom(dispatchSaveProgressAtom)
	const { optimizer, file } = useModelContext(true)
	const navigate = useNavigate()
	const revalidator = useRevalidator()
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	const { isPending: isOptimizing, passRevision } = useAtomValue(
		optimizationRuntimeAtom
	)
	const setOptimizationRuntime = useSetAtom(optimizationRuntimeAtom)
	const setUpgradeModal = useSetAtom(upgradeModalAtom)
	const publishExport = usePublishExport()
	const store = useStore()
	const showPublishedFinish = useShowPublishedFinish()
	const exporterRef = useRef<ModelExporter>(new ModelExporter())
	// What visitors of the live scene download: an embed reads the saved
	// settings, so an unsaved quality change is not what they get yet.
	const downloadExtras = useDownloadExtras('saved')
	const canPublish = Boolean(optimizer?.isReady)
	// A save already running finishes before a publish starts.
	const isSaveRunning = useAtomValue(runningOperationAtom) === 'save'
	const isWorking = publishStatus === 'saving' || publishStatus === 'publishing'

	const handlePublish = useCallback(async () => {
		if (!canPublish) {
			setPublishStatus('error')
			setPublishError(
				'Model is not ready yet. Load and optimize your scene first.'
			)
			return
		}

		const document = optimizer?._getDocument?.()
		if (!document) {
			setPublishStatus('error')
			setPublishError('Model not loaded or optimization failed.')
			return
		}

		setPublishStatus('saving')
		setPublishError(null)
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
		try {
			// A bake still drawing is the finish this publish ships, so it is
			// waited for rather than baked a second time beside it. The panel
			// shows the publish meanwhile.
			if (store.get(bakePreviewAtom)?.status === 'baking') {
				dispatchProgress({
					type: 'publish-started',
					saves: !sceneId || hasUnsavedChanges
				})
			}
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
			const requiresSaveBeforePublish = !sceneId || hasUnsavedChanges
			dispatchProgress({
				type: 'publish-started',
				saves: requiresSaveBeforePublish
			})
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
				// Shown on the model, so the publisher shows what shipped, and
				// in place before the save below, which takes it from there.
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

			let targetSceneId = sceneId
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

			setPublishStatus('publishing')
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
				baseFileName: baseName,
				glbData,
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
			const data = publishResult.response as PublishSceneResponse
			const sameDocument = optimizer?._getDocument?.() === document
			const ktx2Total =
				(result.textures?.encoded.length ?? 0) +
				(result.textures?.kept.length ?? 0)
			setOptimizationRuntime((prev) => ({
				...prev,
				...(data.stats ? { latestSceneStats: data.stats } : {}),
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

			const publishStateUpdate: ScenePublishStateResponse =
				publishResult.publishState

			setPublishStatus('success')
			dispatchProgress({ type: 'published' })
			revalidator.revalidate()
			toast.success('Scene published successfully.')
			return publishStateUpdate
		} catch (error) {
			console.error('Failed to publish scene:', error)

			if (isBillingLimitError(error)) {
				const modalPayload = toUpgradeModalPayload(error)
				setUpgradeModal(
					buildUpgradeModalState({
						...modalPayload,
						actionAttempted: 'scene_publish'
					})
				)
			}

			setPublishStatus('error')
			setPublishError(
				error instanceof Error ? error.message : 'Failed to publish scene'
			)
			dispatchProgress({
				type: 'publish-failed',
				message:
					error instanceof Error ? error.message : 'Failed to publish scene'
			})
			toast.error(
				error instanceof Error ? error.message : 'Failed to publish scene'
			)
			return
		}
	}, [
		canPublish,
		optimizer,
		saveSceneSettings,
		hasUnsavedChanges,
		sceneId,
		navigate,
		revalidator,
		setOptimizationRuntime,
		setUpgradeModal,
		file,
		store,
		publishExport,
		showPublishedFinish,
		isOptimizing,
		passRevision,
		dispatchProgress
	])

	/*
	  Nothing publishing would change: the published file is what the saved
	  scene, and anything unsaved here, would ship. Settings an embed reads
	  live don't count; saving puts them on every embed. A publish from before
	  the file was fingerprinted reads unknown, never current.

	  Republish stays on regardless. The fingerprint records what a publish
	  asked for, not what it shipped, so a bake that failed or textures left
	  uncompressed still read current, and only republishing retries them.
	*/
	const publishedFileState = usePublishedFileState()
	const isUpToDate =
		publishState.status === 'published' && publishedFileState === 'current'

	// One line under the button: why the last try failed, that it would ship
	// the same file, or what pressing it does first. The button's spinner and
	// the progress panel cover the rest.
	const note =
		publishStatus === 'error'
			? publishError || 'Publishing failed. Retry to continue.'
			: isUpToDate && !isWorking
				? UP_TO_DATE_NOTE
				: hasUnsavedChanges && !isWorking
					? 'Saves your latest changes first.'
					: undefined

	// Revoking deletes the published GLB, so the size it gave the scene goes
	// with it, here as on the server; what the scene stores describes it again.
	const handlePublishStateChange = useCallback(
		(next: ScenePublishStateResponse) => {
			if (next.status !== 'draft') return
			setOptimizationRuntime((prev) => ({
				...prev,
				latestSceneStats: prev.latestSceneStats
					? { ...prev.latestSceneStats, currentSceneBytes: null }
					: null,
				...(prev.publishedEncoding
					? { optimizedSceneBytes: null, publishedEncoding: null }
					: {})
			}))
		},
		[setOptimizationRuntime]
	)

	return (
		<PublishingSection
			publishState={publishState}
			downloadExtras={downloadExtras}
			action={{
				kind: 'publish',
				onPublish: handlePublish,
				isPending: isWorking,
				disabledReason: !canPublish
					? 'Model is not ready yet. Load and optimize your scene first.'
					: isSaveRunning
						? 'Saving. Publish once the save finishes.'
						: undefined,
				note
			}}
			onStateChange={handlePublishStateChange}
			statusAction={statusAction}
		/>
	)
}
