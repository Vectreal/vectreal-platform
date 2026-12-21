import { Button } from '@shared/components/ui/button'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'
import { cn } from '@shared/utils'
import { motion, useReducedMotion } from 'framer-motion'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { ChevronRight, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { usePublisherSaveAction } from '../../../../hooks/use-publisher-save-action'
import { isSaveActionBlocked } from '../../../../lib/domain/scene'
import {
	isPreviewModeAtom,
	isSavingAtom,
	litVisitorControlAtom,
	publishViewOpenAtom
} from '../../../../lib/stores/publisher-config-store'
import { savePanelAtom } from '../../../../lib/stores/save-progress-store'
import { optimizationRuntimeAtom } from '../../../../lib/stores/scene-optimization-store'
import { LiveEmbedSection } from '../../../embed/live-embed-section'
import { useEmbedApiKeys } from '../../../embed/use-embed-api-keys'
import { LimitNotice } from '../../../upgrade/limit-notice'
import {
	useDownloadExtras,
	useLiveDownloadBytes,
	nextPublishModelBytes
} from '../../optimization/use-publish-size-projection'
import { SaveProgressLine } from '../../save-progress/save-progress-panel'
import { sidebarContentVariants } from '../animation'
import { useSizeLeavesOut } from '../compose-sidebar/lighting-settings/use-bake-preview'
import { DrillDown, DrillDownTrigger, DrillDownView } from '../drill-down'
import { useSidebarCoversCanvas } from '../dynamic-sidebar'
import { KeepOriginalToggle } from './keep-original-toggle'
import { usePublishSidebarContext } from './publish-sidebar-context'
import { DeliverySummary } from './sections/delivery-summary'
import { OpeningViewSetting } from './sections/opening-view-setting'
import { PublishAction } from './sections/publish-action'
import { PublishOptions } from './sections/publish-options'
import { SaveOptions } from './sections/save-options'

import type { DrillDownController } from '../drill-down'
import type { FC } from 'react'

/**
 * The publish sidebar's body. Once the scene is live, the root leads with its
 * embed code, since taking it away is what publishing was for. Below it the
 * root prepares the model: the delivery summary, preview, optimization,
 * keeping the original, and Download. The footer pinned below it holds the
 * one primary action, and its "Publish settings" link opens the Publish view:
 * viewer, access, embed code and advanced, everything about the published
 * scene. It reads everything from
 * `PublishSidebarContext`; the panel header is `DynamicSidebar`'s.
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
		onOpenOptimizationDrawer
	} = usePublishSidebarContext()
	const isSaving = useAtomValue(isSavingAtom)
	const reduceMotion = useReducedMotion()
	const [path, setPath] = useState<string[]>([])
	const drillDownRef = useRef<DrillDownController>(null)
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

	const sizeLeavesOut = useSizeLeavesOut()
	const currentSceneBytes = viewModel.publishMetricSizeInfo.currentSceneBytes
	const downloadExtras = useDownloadExtras()
	const liveDownloadBytes = useLiveDownloadBytes()
	const { optimizedSceneBytes } = useAtomValue(optimizationRuntimeAtom)
	const isAuthenticated = viewModel.isAuthenticated
	const hasSavedScene = viewModel.hasSavedScene
	const canAccessPublishFeatures = viewModel.canAccessPublishFeatures
	const publishState = viewModel.publishState
	const isPublished = publishState.status === 'published'
	const liveEmbed =
		canAccessPublishFeatures && isPublished && sceneId && projectId
			? { sceneId, projectId }
			: null
	// One read of the project's keys and domain rule, for the live block here
	// and the Access and Embed Code items in Publish settings.
	const keysApi = useEmbedApiKeys({
		projectId,
		enabled: Boolean(liveEmbed)
	})
	// While this panel is open the run shows here, not in the floating panel.
	const run = useAtomValue(savePanelAtom)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	const progress =
		run && !isPreviewMode ? (
			<>
				<SaveProgressLine state={run} />
				{/* The floating panel stands down while this one is open, so its notice shows here. */}
				{run.status === 'failed' && run.limit ? (
					<LimitNotice
						{...run.limit}
						announce
						actionAttempted={run.publish ? 'scene_publish' : 'scene_save'}
					/>
				) : null}
			</>
		) : undefined

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="no-scrollbar min-h-0 flex-1 scroll-pt-8 overflow-x-clip overflow-y-auto pb-2">
				<motion.div
					variants={sidebarContentVariants}
					initial={reduceMotion ? false : 'initial'}
					animate="animate"
					exit="exit"
					key="publish-sidebar"
					// One column owns the sidebar's gutter and rhythm, so every view
					// lines up with the delivery summary at the top.
					className="p-4"
				>
					<DrillDown
						path={path}
						onPathChange={setPath}
						rootTitle="Scene Info & Publish"
						controllerRef={drillDownRef}
					>
						<DrillDownView id="root" className="space-y-3">
							{liveEmbed && (
								<LiveEmbedSection
									sceneId={liveEmbed.sceneId}
									projectId={liveEmbed.projectId}
									keysApi={keysApi}
								/>
							)}

							<DeliverySummary
								modelBytes={nextPublishModelBytes(
									liveDownloadBytes,
									currentSceneBytes,
									optimizedSceneBytes
								)}
								downloadExtras={downloadExtras}
								liveBytes={liveDownloadBytes}
								sizeReductionPercent={viewModel.sizeReductionPercent}
								originalBytes={
									viewModel.publishMetricSizeInfo.initialSceneBytes
								}
								sizeLeavesOut={sizeLeavesOut}
								onOpenOptimization={onOpenOptimizationDrawer}
							/>

							{canAccessPublishFeatures && <OpeningViewSetting />}

							{/* Beside the optimization, which is what makes an original worth keeping. */}
							{isAuthenticated && <KeepOriginalToggle />}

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
							<DrillDownView id="publish" title="Publish settings" hideTitle>
								<PublishOptions
									sceneId={sceneId}
									projectId={projectId}
									isPublished={isPublished}
									keysApi={keysApi}
								/>
							</DrillDownView>
						)}
					</DrillDown>
				</motion.div>
			</div>

			{/*
		  Outside the scrolling column, so the one primary action is in view on
		  every view of the sidebar. It used to sit at the bottom of the Publish
		  view, below every setting, and each new setting pushed it further out
		  of sight. The state decides which action it is: sign in, save once,
		  then publish.
		*/}
			{/* Below the home indicator on a phone, where the sheet meets it. */}
			<div className="shell-nested mx-4 mb-[max(1rem,env(safe-area-inset-bottom))] shrink-0 rounded-xl p-3">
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
						<PublishAction
							publishState={publishState}
							publish={publish}
							progress={progress}
							statusAction={
								/*
							  The way into the Publish view. There the back link is the
							  way out, so this hides, but stays in place: unmounting it
							  dropped the status row to a line of text, and the footer
							  jumped every time the view opened or closed.
							*/
								<Button
									type="button"
									data-drill-down-opener="publish-settings"
									variant="ghost"
									size="sm"
									className={cn(
										'text-muted-foreground hover:text-foreground -mr-2 h-auto shrink-0 gap-0.5 px-2 py-1 text-xs',
										publishViewOpen && 'invisible'
									)}
									onClick={() =>
										drillDownRef.current?.open('publish', 'publish-settings')
									}
								>
									Publish settings
									<ChevronRight className="size-3.5" />
								</Button>
							}
						/>
					)}
				</motion.div>
			</div>
		</div>
	)
}

export default PublishSidebarContent
