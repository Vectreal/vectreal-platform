import { Button } from '@shared/components/ui/button'
import { LoadingSpinner } from '@shared/components/ui/loading-spinner'
import { motion, useReducedMotion } from 'framer-motion'
import { useAtomValue } from 'jotai/react'
import { Code, Globe, Save } from 'lucide-react'
import { useState } from 'react'

import { usePublisherSaveAction } from '../../../../hooks/use-publisher-save-action'
import { isSaveActionBlocked } from '../../../../lib/domain/scene'
import { isSavingAtom } from '../../../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../../../lib/stores/scene-optimization-store'
import {
	useDownloadExtras,
	useLiveDownloadBytes,
	nextPublishModelBytes,
	useSizeExcludesTextureEncoding
} from '../../optimization/use-publish-size-projection'
import { sidebarContentVariants } from '../animation'
import { DrillDown, DrillDownTrigger, DrillDownView } from '../drill-down'
import { GpuTexturesToggle } from './gpu-textures-toggle'
import { KeepOriginalToggle } from './keep-original-toggle'
import { usePublishSidebarContext } from './publish-sidebar-context'
import { DeliverySummary } from './sections/delivery-summary'
import { EmbedOptions } from './sections/embed-options'
import { OptimizationOptions } from './sections/optimization-options'
import { PublishAction } from './sections/publish-action'
import { PublishOptions } from './sections/publish-options'
import { SaveOptions } from './sections/save-options'
import { ScenePreview } from './sections/scene-preview'

import type { FC } from 'react'

/**
 * The publish sidebar's body: the delivery summary and preview at the top,
 * then the Download, Publish and Embed views, and a footer pinned below them
 * with the one primary action. It reads everything from
 * `PublishSidebarContext`; the panel header is `DynamicSidebar`'s.
 */
const PublishSidebarContent: FC = () => {
	const {
		sceneId,
		projectId,
		userId,
		onOpenOptimizationDrawer,
		viewModel,
		saveAvailability,
		onRequireAuth,
		saveSceneSettings
	} = usePublishSidebarContext()
	const isSaving = useAtomValue(isSavingAtom)
	const reduceMotion = useReducedMotion()
	const [path, setPath] = useState<string[]>([])
	const { handleSaveScene } = usePublisherSaveAction({
		sceneId: sceneId ?? null,
		userId,
		onRequireAuth,
		saveSceneSettings
	})
	const isSaveDisabled = isSaving || isSaveActionBlocked(saveAvailability)

	const sizeExcludesTextureEncoding = useSizeExcludesTextureEncoding()
	const currentSceneBytes = viewModel.publishMetricSizeInfo.currentSceneBytes
	const downloadExtras = useDownloadExtras()
	const liveDownloadBytes = useLiveDownloadBytes()
	const { optimizedSceneBytes } = useAtomValue(optimizationRuntimeAtom)
	const isAuthenticated = viewModel.isAuthenticated
	const hasSavedScene = viewModel.hasSavedScene
	const canAccessPublishFeatures = viewModel.canAccessPublishFeatures
	const publishState = viewModel.publishState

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
					>
						<DrillDownView id="root" className="space-y-3">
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
								sizeExcludesTextureEncoding={sizeExcludesTextureEncoding}
								onOpenOptimization={onOpenOptimizationDrawer}
							/>

							{canAccessPublishFeatures && <ScenePreview />}

							{/*
						  First in the list because it comes first in the workflow: what
						  ships is decided there, before anything below it matters.
						*/}
							<OptimizationOptions />

							{/* Beside the optimization, which is what makes an original worth keeping. */}
							{isAuthenticated && <KeepOriginalToggle />}

							{/* What ships: it changes the size Delivery reports above. */}
							{canAccessPublishFeatures && <GpuTexturesToggle />}

							<DrillDownTrigger
								to="download"
								icon={<Save />}
								label="Download"
							/>

							{canAccessPublishFeatures && (
								<>
									<DrillDownTrigger
										to="publish"
										icon={<Globe />}
										label="Publish"
										summary={
											publishState.status === 'published'
												? 'Published'
												: 'Draft'
										}
									/>
									{publishState.status === 'published' && (
										<DrillDownTrigger
											to="embed"
											icon={<Code />}
											label="Embed"
										/>
									)}
								</>
							)}
						</DrillDownView>

						<DrillDownView
							id="download"
							title="Download"
							caption="Export the optimized model for use in other applications."
						>
							<SaveOptions />
						</DrillDownView>

						{canAccessPublishFeatures && (
							<DrillDownView id="publish" title="Publish">
								<PublishOptions sceneId={sceneId} />
							</DrillDownView>
						)}

						{canAccessPublishFeatures &&
							publishState.status === 'published' && (
								<DrillDownView id="embed" title="Embed">
									<EmbedOptions sceneId={sceneId} projectId={projectId} />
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
			<motion.div
				variants={sidebarContentVariants}
				initial={reduceMotion ? false : 'initial'}
				animate="animate"
				exit="exit"
				className="shell-nested mx-4 mb-[max(1rem,env(safe-area-inset-bottom))] space-y-2 rounded-xl p-3"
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
					</>
				) : (
					<PublishAction
						sceneId={sceneId}
						publishState={publishState}
						saveSceneSettings={saveSceneSettings}
					/>
				)}
			</motion.div>
		</div>
	)
}

export default PublishSidebarContent
