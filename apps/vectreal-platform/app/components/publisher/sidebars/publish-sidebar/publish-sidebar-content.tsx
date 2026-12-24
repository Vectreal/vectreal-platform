import { Button } from '@shared/components/ui/button'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'
import { cn, formatFileSize } from '@shared/utils'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { motion, useReducedMotion } from 'framer-motion'
import { useAtomValue, useSetAtom } from 'jotai/react'
import {
	ArrowUpRight,
	Camera,
	Save,
	SlidersHorizontal,
	Sparkles
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { usePublisherSaveAction } from '../../../../hooks/use-publisher-save-action'
import { isSaveActionBlocked } from '../../../../lib/domain/scene'
import { estimateDeliveryTime } from '../../../../lib/domain/scene/scene-delivery-estimate'
import {
	hasUnsavedChangesAtom,
	isPreviewModeAtom,
	isSavingAtom,
	litVisitorControlAtom,
	publishViewOpenAtom
} from '../../../../lib/stores/publisher-config-store'
import {
	dismissSavePanelAtom,
	runningOperationAtom,
	savePanelAtom
} from '../../../../lib/stores/save-progress-store'
import {
	isModelUpdatingAtom,
	optimizationRuntimeAtom
} from '../../../../lib/stores/scene-optimization-store'
import { useEmbedApiKeys } from '../../../embed/use-embed-api-keys'
import { useShownPublishState } from '../../../publishing/use-shown-publish-state'
import { useUnpublish } from '../../../publishing/use-unpublish'
import { LimitNotice } from '../../../upgrade/limit-notice'
import { useDeliveryFigures } from '../../optimization/use-delivery-figures'
import { usePublicationState } from '../../optimization/use-publication-state'
import { SaveProgressLine } from '../../save-progress/save-progress-panel'
import { sidebarContentVariants } from '../animation'
import {
	DRILL_DOWN_HEADER_CLASS,
	DrillDown,
	DrillDownTrigger,
	DrillDownView
} from '../drill-down'
import { useSidebarCoversCanvas } from '../dynamic-sidebar'
import { PanelRowButton } from '../panel-row-button'
import { usePublishSidebarContext } from './publish-sidebar-context'
import { OpeningViewSetting } from './sections/opening-view-setting'
import { PublishOptions } from './sections/publish-options'
import { PublishStatus } from './sections/publish-status'
import { SaveOptions } from './sections/save-options'

import type { ScenePublishStateResponse } from '../../../../types/api'
import type { FC } from 'react'

/** Why publishing cannot start, or nothing while it can or is running. */
function usePublishDisabledReason(): string | undefined {
	const { optimizer } = useModelContext(true)
	// A save already running finishes before a publish starts.
	const isSaveRunning = useAtomValue(runningOperationAtom) === 'save'
	const isModelUpdating = useAtomValue(isModelUpdatingAtom)
	if (!optimizer?.isReady) return 'The model is not ready yet.'
	if (isSaveRunning) return 'Saving. Publish once the save finishes.'
	if (isModelUpdating) return 'The model is updating. Publish once it is done.'
	return undefined
}

/** The scene's publication as last answered, and what follows from a change. */
function usePublication(loaded: ScenePublishStateResponse) {
	const [state, setState] = useShownPublishState(loaded)
	const setOptimizationRuntime = useSetAtom(optimizationRuntimeAtom)
	const onUnpublished = useCallback(
		(next: ScenePublishStateResponse) => {
			setState(next)
			// Unpublishing deletes the published GLB, so the size it gave the
			// scene goes with it, here as on the server, and so does what
			// visitors saw; what the scene stores describes it again.
			setOptimizationRuntime((prev) => ({
				...prev,
				latestSceneStats: prev.latestSceneStats
					? {
							...prev.latestSceneStats,
							currentSceneBytes: null,
							publishedIsCurrent: null,
							live: null
						}
					: null,
				...(prev.publishedEncoding
					? { optimizedSceneBytes: null, publishedEncoding: null }
					: {})
			}))
		},
		[setState, setOptimizationRuntime]
	)
	return { state, onPublished: setState, onUnpublished }
}

/**
 * The publish sidebar's body: the scene's status and its one main action,
 * which stay in view, and below them a quiet list that leads to everything
 * else. The status decides the action: sign in, save once, publish, or take
 * the embed code away. It reads everything from `PublishSidebarContext`; the
 * panel header is `DynamicSidebar`'s.
 */
const PublishSidebarContent: FC = () => {
	const {
		sceneId,
		projectId,
		userId,
		viewModel,
		saveAvailability,
		onRequireAuth,
		saveSceneSettings,
		publish,
		publishRights,
		onOpenOptimizationDrawer
	} = usePublishSidebarContext()
	const isSaving = useAtomValue(isSavingAtom)
	const reduceMotion = useReducedMotion()
	const [path, setPath] = useState<string[]>([])
	const statusRef = useRef<HTMLDivElement>(null)
	const setPublishViewOpen = useSetAtom(publishViewOpenAtom)
	const setLitVisitorControl = useSetAtom(litVisitorControlAtom)
	const publishViewOpen = path[0] === 'publish'
	// The phone's sheet covers the canvas, so there the view leaves it as is.
	const coversCanvas = useSidebarCoversCanvas()

	// The canvas draws the visitor controls while the Publish view is open, and
	// stops when the view or the whole panel closes, with nothing left lit.
	useEffect(() => {
		setPublishViewOpen(publishViewOpen && !coversCanvas)
		return () => {
			setPublishViewOpen(false)
			setLitVisitorControl(null)
		}
	}, [coversCanvas, publishViewOpen, setPublishViewOpen, setLitVisitorControl])
	const { handleSaveScene } = usePublisherSaveAction({
		sceneId: sceneId ?? null,
		userId,
		onRequireAuth,
		saveSceneSettings
	})
	const isSaveDisabled = isSaving || isSaveActionBlocked(saveAvailability)

	const isAuthenticated = viewModel.isAuthenticated
	const hasSavedScene = viewModel.hasSavedScene
	const canAccessPublishFeatures = viewModel.canAccessPublishFeatures
	const {
		state: publishState,
		onPublished,
		onUnpublished
	} = usePublication(viewModel.publishState)
	const hasUnsavedChanges = useAtomValue(hasUnsavedChangesAtom)
	const hasChanges = usePublicationState() === 'changed' || hasUnsavedChanges
	const unpublish = useUnpublish({
		sceneId: publishState.sceneId,
		disabled: publish.isPublishing,
		onUnpublished: (state) => {
			onUnpublished(state)
			// It spoke of a live scene.
			publish.clearError()
		},
		nextFocus: () =>
			statusRef.current?.querySelector<HTMLElement>('button:not([disabled])')
	})
	const isPublished = publishState.status === 'published'
	// Null just after a first save, until the page has loaded the scene: it is
	// in a project its author may save to, and the server decides regardless.
	const rights = publishRights ?? { canPublish: true, canUnpublish: true }
	const liveEmbed =
		canAccessPublishFeatures && isPublished && sceneId && projectId
			? { sceneId, projectId }
			: null
	const { visitorBytes } = useDeliveryFigures(
		viewModel.publishMetricSizeInfo.currentSceneBytes
	)
	const isSlow = Boolean(estimateDeliveryTime(visitorBytes)?.isSlow)
	// One read of the project's keys and domain rule, for the copy button
	// here and the Access and Embed Code items in Publish settings.
	const keysApi = useEmbedApiKeys({
		projectId,
		enabled: Boolean(liveEmbed)
	})
	// While this panel is open the run shows here, not in the floating panel.
	const run = useAtomValue(savePanelAtom)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	const limit =
		!isPreviewMode && run?.status === 'failed' ? (run.limit ?? null) : null
	// A failed publish says why in the status; a failed save has only its line.
	const showsRun =
		run && !isPreviewMode && !(run.publish && run.status === 'failed')
	const dismissRun = useSetAtom(dismissSavePanelAtom)
	// A payment refusal names no plan limit. Pressing again would be refused
	// again, while a limit may have been cleared in the meantime.
	const paymentDue = limit && !limit.limitKey ? limit : null
	const isPaymentDue = Boolean(paymentDue)
	// It was paid elsewhere, if it was: in another tab, or by whoever may. So
	// coming back to this window lets the author press again.
	useEffect(() => {
		if (!isPaymentDue) return
		window.addEventListener('focus', dismissRun)
		return () => window.removeEventListener('focus', dismissRun)
	}, [isPaymentDue, dismissRun])
	const cannotPublishNow = usePublishDisabledReason()
	const disabledReason = paymentDue?.body ?? cannotPublishNow
	const progress =
		showsRun || limit ? (
			<>
				{showsRun && <SaveProgressLine state={run} />}
				{/* The floating panel stands down while this one is open, so its notice shows here. */}
				{limit && (
					<LimitNotice
						{...limit}
						announce
						actionAttempted={run?.publish ? 'scene_publish' : 'scene_save'}
					/>
				)}
			</>
		) : undefined

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{/*
			  Outside the scrolling column, so the status and the one main action
			  stay in view on every view of the sidebar.
			*/}
			<div
				ref={statusRef}
				className={cn(
					'border-shell-border-soft shrink-0 border-b p-4',
					DRILL_DOWN_HEADER_CLASS
				)}
			>
				<motion.div
					variants={sidebarContentVariants}
					initial={reduceMotion ? false : 'initial'}
					animate="animate"
					exit="exit"
					className="space-y-2"
				>
					{!isAuthenticated ? (
						<>
							<p className="text-muted-foreground text-xs">
								Sign up and save this scene once to unlock Publish and Embed.
							</p>
							<Button
								type="button"
								className="w-full"
								disabled={isSaveActionBlocked(saveAvailability)}
								onClick={() => void onRequireAuth?.()}
							>
								Sign In or Sign Up to Save
							</Button>
						</>
					) : !hasSavedScene ? (
						<>
							<p className="text-muted-foreground text-xs">
								Save this scene once to unlock Publish and Embed.
							</p>
							<Button
								type="button"
								className="w-full"
								disabled={isSaveDisabled}
								onClick={() => void handleSaveScene()}
							>
								{isSaving ? (
									<>
										<LoadingSpinner />
										Saving...
									</>
								) : (
									'Save Scene'
								)}
							</Button>
							{progress}
						</>
					) : (
						<PublishStatus
							publishState={publishState}
							publish={publish}
							canPublish={rights.canPublish}
							disabledReason={disabledReason}
							progress={progress}
							embed={liveEmbed && { ...liveEmbed, keysApi }}
							isCompact={path.length > 0}
							onPublished={onPublished}
						/>
					)}
				</motion.div>
			</div>

			<div className="no-scrollbar min-h-0 flex-1 scroll-pt-8 overflow-x-clip overflow-y-auto pb-[env(safe-area-inset-bottom)]">
				<motion.div
					variants={sidebarContentVariants}
					initial={reduceMotion ? false : 'initial'}
					animate="animate"
					exit="exit"
					key="publish-sidebar"
					// One column owns the sidebar's gutter and rhythm, so every view
					// lines up with the status above.
					className="p-4"
				>
					<DrillDown
						path={path}
						onPathChange={setPath}
						rootTitle="Scene Info & Publish"
					>
						<DrillDownView id="root" className="space-y-2">
							<PanelRowButton
								onClick={onOpenOptimizationDrawer}
								icon={<Sparkles aria-hidden />}
								label="Optimize"
								summary={
									visitorBytes === null ? undefined : (
										<span className="inline-flex items-center gap-1.5 tabular-nums">
											{isSlow && (
												<span
													className="size-1.5 shrink-0 rounded-full bg-amber-500"
													aria-hidden
												/>
											)}
											{formatFileSize(visitorBytes)}
											{isSlow && (
												<span className="sr-only">, slow to load</span>
											)}
										</span>
									)
								}
								trailingIcon={<ArrowUpRight aria-hidden />}
							/>
							{canAccessPublishFeatures && (
								<>
									<DrillDownTrigger
										to="opening-view"
										icon={<Camera />}
										label="Opening view"
									/>
									<DrillDownTrigger
										to="publish"
										icon={<SlidersHorizontal />}
										label="Publish settings"
									/>
								</>
							)}
							<DrillDownTrigger
								to="download"
								icon={<Save />}
								label="Download"
							/>
						</DrillDownView>

						<DrillDownView
							id="download"
							title="Download"
							caption="Export the optimized model for use in other applications."
						>
							<SaveOptions />
						</DrillDownView>

						{canAccessPublishFeatures && (
							<DrillDownView id="opening-view" title="Opening view">
								<OpeningViewSetting />
							</DrillDownView>
						)}

						{canAccessPublishFeatures && (
							<DrillDownView id="publish" title="Publish settings" hideTitle>
								<PublishOptions
									sceneId={sceneId}
									projectId={projectId}
									isPublished={isPublished}
									keysApi={keysApi}
									publication={
										isPublished && (rights.canPublish || rights.canUnpublish)
											? {
													rights,
													disabledReason,
													isPublishing: publish.isPublishing,
													onPublishAgain: async () => {
														const state = await publish.publish({
															rebuild: true
														})
														if (state) onPublished(state)
													},
													hasChanges,
													unpublish
												}
											: null
									}
								/>
							</DrillDownView>
						)}
					</DrillDown>
				</motion.div>
			</div>
			{unpublish.dialog}
		</div>
	)
}

export default PublishSidebarContent
