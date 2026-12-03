import { useIsMobile } from '@shared/components/hooks/use-mobile'
import { cn } from '@shared/utils'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback, useMemo, type ReactNode } from 'react'
import { useNavigate, useNavigation, useSubmit } from 'react-router'
import { toast } from 'sonner'

import { DASHBOARD_ROUTES } from '../../constants/dashboard'
import { useFirstOpenFill } from '../../hooks/scene-loader/use-first-open-fill'
import { useOpenExampleScene } from '../../hooks/scene-loader/use-open-example-scene'
import { useImgTo3dGeneration } from '../../hooks/use-img-to-3d-generation'
import { useLocationChangeState } from '../../hooks/use-location-change-state'
import { useOptimizationDrawerFlow } from '../../hooks/use-optimization-drawer-flow'
import { usePublisherSaveAction } from '../../hooks/use-publisher-save-action'
import { usePublisherScene } from '../../hooks/use-publisher-scene'
import { resolveSceneMetrics } from '../../lib/domain/scene'
import { sceneDownloadBytes } from '../../lib/domain/scene/scene-environment-bytes'
import { isSceneOverSizeLimit } from '../../lib/domain/scene/scene-size-limit'
import { usePostHog } from '../../lib/posthog/posthog-react'
import { resolvePublisherSurface } from '../../lib/publisher/publisher-surface'
import {
	arePublisherActionsDisabledAtom,
	isPreviewModeAtom,
	lastSavedSceneIdAtom,
	processAtom,
	saveLocationAtom,
	showPublishPanelAtom
} from '../../lib/stores/publisher-config-store'
import { optimizationRuntimeAtom } from '../../lib/stores/scene-optimization-store'
import { PublisherLoaderData } from '../../types/api'
import OptimizationDrawer from './optimization/optimization-drawer'
import {
	useDownloadExtras,
	useLiveDownloadBytes,
	nextPublishModelBytes,
	usePublishSizeProjection,
	useSizeExcludesTextureEncoding
} from './optimization/use-publish-size-projection'
import { SaveProgressPanel } from './save-progress/save-progress-panel'
import { EmptyStage } from './shell/empty-stage'
import { PublishCard, type PublishCardProps } from './shell/publish-card'
import { PublisherHeader } from './shell/publisher-header'
import { PublisherSurfaceFallback } from './shell/publisher-surface-fallback'
import { PUBLISHER_EDGE_INSET, PUBLISHER_LAYER } from './shell/shell-layout'
import { ToolBar } from './shell/tool-bar'
import { useNextPublishFinish } from './sidebars/compose-sidebar/lighting-settings/use-bake-preview'
import { DynamicSidebar } from './sidebars/dynamic-sidebar'
import PublishSidebarContent from './sidebars/publish-sidebar/publish-sidebar-content'
import { PublishSidebarProvider } from './sidebars/publish-sidebar/publish-sidebar-context'
import { buildPublishSidebarViewModel } from './sidebars/publish-sidebar/publish-sidebar-view-model'
import { usePublishScene } from './sidebars/publish-sidebar/sections/use-publish-scene'
import { ToolSidebar } from './sidebars/tool-sidebar'
import { useSceneSizeInitializer } from './sidebars/use-scene-size-initializer'

/**
 * The publisher shell: a three-row grid of header, canvas stage, and footer.
 *
 * It owns the scene-loader state the rows and sidebars all read from, so the
 * canvas arrives as `children` rather than as a sibling of a pile of
 * fixed-position overlays.
 */
const OverlayControls = ({
	isMobileRequest,
	user,
	sceneId,
	projectId,
	sceneManifest,
	publishedMeta,
	maxSceneBytes,
	recentScenes,
	imgTo3dBatches,
	children
}: PublisherLoaderData & { children: ReactNode }) => {
	const navigate = useNavigate()
	const submit = useSubmit()
	const posthog = usePostHog()
	/*
	  The request hint only seeds the first paint. `/publisher` is `no-store` and
	  never prerendered, so the user-agent is a real signal here — but it answers
	  the wrong question after that, since the sidebars swap to drawers on a 768px
	  breakpoint, not on a device class. A narrow desktop window wants drawers too.
	*/
	const isMobile = useIsMobile(isMobileRequest)
	const reduceMotion = useReducedMotion()
	const { status, optimizer } = useModelContext(true)
	const showPublishPanel = useAtomValue(showPublishPanelAtom)
	const arePublisherActionsDisabled = useAtomValue(
		arePublisherActionsDisabledAtom
	)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	const setProcessState = useSetAtom(processAtom)
	const {
		latestSceneStats,
		isSceneSizeLoading,
		isProjectingSceneBytes,
		optimizedSceneBytes,
		clientSceneBytes,
		optimizedTextureBytes,
		clientTextureBytes
	} = useAtomValue(optimizationRuntimeAtom)

	// Ensure scene size is calculated and bottom bar is populated before the tool
	// sidebar is opened for the first time.
	useSceneSizeInitializer()
	usePublishSizeProjection(useNextPublishFinish())
	const sizeExcludesTextureEncoding = useSizeExcludesTextureEncoding()
	const downloadExtras = useDownloadExtras()
	const liveDownloadBytes = useLiveDownloadBytes()

	// Save location comes from the Jotai atom - initialized in publisher-layout
	// and updated by the shell-level SceneNameAndLocation picker.
	const saveLocationTarget = useAtomValue(saveLocationAtom)
	// Confirmed persisted-save signal (set only after a successful, non-unchanged
	// save). Used to reveal publish sections immediately on first save, bridging the
	// gap until the route param updates to the new scene id post-navigation.
	const sessionSavedSceneId = useAtomValue(lastSavedSceneIdAtom)
	const { hasUnsavedLocationChange } = useLocationChangeState()

	const {
		openSceneId,
		isRestoringDraft,
		uploadFiles,
		openModel,
		openingSubject,
		retrySceneLoad,
		saveSceneSettings,
		saveAvailability,
		persistPendingSceneDraft
	} = usePublisherScene({
		sceneId,
		userId: user?.id,
		sceneManifest
	})

	/*
	  The one place that decides what the publisher is showing. The canvas stage
	  below and the chrome around it both read it, so they cannot disagree.
	*/
	const navigation = useNavigation()
	// Here, not in the empty stage, which opening a variant unmounts.
	const imgTo3d = useImgTo3dGeneration(openModel, sceneId)
	const surface = resolvePublisherSurface({
		status,
		hasScene: Boolean(openSceneId),
		// Navigating within the publisher (to a scene just saved, or between
		// scenes) is a load, and so is reading a signed-in draft back out of
		// IndexedDB, and so is a variant the URL names before its open has
		// started: in each, a model is on its way and the stage should wait.
		// A download is the loader's own `loading`, so it needs no input here.
		isNavigating:
			isRestoringDraft ||
			(imgTo3d.opening !== null && imgTo3d.opening.error === null) ||
			(navigation.state === 'loading' &&
				Boolean(navigation.location?.pathname?.startsWith('/publisher')))
	})
	const openExampleScene = useOpenExampleScene(openModel)
	/*
	  The rail, the publish card, the sidebars and the header's scene controls
	  act on a scene, so an empty stage has none of them: nothing on screen is a
	  control that cannot do anything yet. The header itself stays, carrying the
	  way home and the account, as it does in every state.
	*/
	const showSceneChrome = surface !== 'empty'

	const sceneDetailsHref =
		sceneId && projectId
			? DASHBOARD_ROUTES.SCENE_DETAIL(projectId, sceneId)
			: undefined
	const isOptimizerPreparing = optimizer.isPreparing
	const optimizerStatusText =
		status === 'loading'
			? 'Reading model in the background...'
			: isOptimizerPreparing
				? 'Preparing optimizer...'
				: null
	const resolvedSceneMetrics = useMemo(
		() =>
			resolveSceneMetrics({
				stats: latestSceneStats,
				report: optimizer.report,
				info: optimizer.info,
				runtime: {
					initialSceneBytes: clientSceneBytes,
					currentSceneBytes: optimizedSceneBytes,
					initialTextureBytes: clientTextureBytes,
					currentTextureBytes: optimizedTextureBytes,
					isSceneSizeComputing: isSceneSizeLoading || isProjectingSceneBytes
				}
			}),
		[
			latestSceneStats,
			optimizer.report,
			optimizer.info,
			clientSceneBytes,
			optimizedSceneBytes,
			clientTextureBytes,
			optimizedTextureBytes,
			isSceneSizeLoading,
			isProjectingSceneBytes
		]
	)
	const currentSceneBytes = resolvedSceneMetrics.sceneBytes.current
	const isSceneSizeComputing = resolvedSceneMetrics.isSceneSizeComputing
	// Checked against a size publish would ship: the projection, or the file a
	// publish stored. The server checks the stored file when publishing. Never
	// the stored package the card falls back to before either is known, which
	// is uncompressed and would nudge scenes that publish well within it.
	const publishSizeBytes =
		optimizedSceneBytes ?? latestSceneStats?.currentSceneBytes ?? null
	const isOverSizeLimit =
		!isSceneSizeComputing &&
		isSceneOverSizeLimit(publishSizeBytes ?? undefined, maxSceneBytes)

	const {
		effectiveSaveAvailability,
		isOptimizationDrawerOpen,
		handleOptimizationDrawerChange,
		handleOpenOptimizationDrawer
	} = useOptimizationDrawerFlow({
		saveAvailability,
		hasUnsavedLocationChange,
		isOverSizeLimit
	})

	const publishedAt =
		typeof publishedMeta?.publishedAt === 'string'
			? publishedMeta.publishedAt
			: (publishedMeta?.publishedAt?.toISOString() ?? null)

	const handleRequireAuthForSave = useCallback(async () => {
		const draftId = await persistPendingSceneDraft()
		if (!draftId) {
			toast.error(
				'We could not preserve your unsaved scene in this browser before sign-in.'
			)
			return
		}

		const nextPathBase = openSceneId
			? `/publisher/${openSceneId}`
			: '/publisher'
		const nextPath = `${nextPathBase}?restore_draft=1&draft_id=${encodeURIComponent(draftId)}`
		const authPath = `/sign-in?next=${encodeURIComponent(nextPath)}&scene_saved=true`
		navigate(authPath)
	}, [persistPendingSceneDraft, openSceneId, navigate])

	// The save panel's Retry runs the same save the header's Save button does.
	const { handleSaveScene } = usePublisherSaveAction({
		sceneId,
		userId: user?.id,
		saveLocationTarget,
		onRequireAuth: handleRequireAuthForSave,
		saveSceneSettings
	})
	// A scene an agent saved has no thumbnail or bake until a browser makes them.
	useFirstOpenFill({ saveSceneSettings, saveAvailability, saveLocationTarget })

	const publishSidebarViewModel = useMemo(
		() =>
			buildPublishSidebarViewModel({
				sceneId: sceneId ?? undefined,
				sessionSavedSceneId: sessionSavedSceneId ?? undefined,
				userId: user?.id,
				publishedAt,
				publishedAssetSizeBytes:
					typeof publishedMeta?.publishedAssetSizeBytes === 'number'
						? publishedMeta.publishedAssetSizeBytes
						: null,
				resolvedMetrics: resolvedSceneMetrics
			}),
		[
			sceneId,
			sessionSavedSceneId,
			user?.id,
			publishedAt,
			publishedMeta?.publishedAssetSizeBytes,
			resolvedSceneMetrics
		]
	)

	// Here rather than in the Publish sidebar, which can close while a publish
	// runs; the save panel retries a failed one.
	const publish = usePublishScene({
		sceneId: publishSidebarViewModel.publishState.sceneId || undefined,
		saveSceneSettings
	})

	const publishSidebarValue = useMemo(
		() => ({
			// Prefer the session-resolved id so the publish/embed actions (and the
			// sidebar's own save) operate on the just-saved scene during the window
			// before the route param catches up, avoiding a redundant re-save and an
			// empty embed snippet.
			sceneId: publishSidebarViewModel.publishState.sceneId || undefined,
			projectId: projectId ?? undefined,
			userId: user?.id,
			onRequireAuth: handleRequireAuthForSave,
			saveSceneSettings,
			publish,
			saveAvailability: effectiveSaveAvailability,
			viewModel: publishSidebarViewModel
		}),
		[
			projectId,
			user?.id,
			handleRequireAuthForSave,
			saveSceneSettings,
			publish,
			effectiveSaveAvailability,
			publishSidebarViewModel
		]
	)

	const handleOpenPublishPanel = useCallback(() => {
		setProcessState((prev) => {
			if (prev.showPublishPanel && !prev.showSidebar) {
				return prev
			}

			return {
				...prev,
				showPublishPanel: true,
				showSidebar: false
			}
		})
	}, [setProcessState])

	const handleLogout = useCallback(async () => {
		posthog?.reset()
		await submit(null, { method: 'post', action: '/auth/logout' })
	}, [posthog, submit])

	const handlePublishPanelChange = useCallback(
		(isOpen: boolean) => {
			setProcessState((prev) => {
				const nextShowSidebar = isOpen ? false : prev.showSidebar
				if (
					prev.showPublishPanel === isOpen &&
					prev.showSidebar === nextShowSidebar
				) {
					return prev
				}

				return {
					...prev,
					showPublishPanel: isOpen,
					showSidebar: nextShowSidebar
				}
			})
		},
		[setProcessState]
	)

	const publishCardProps: PublishCardProps = {
		sceneBytes: sceneDownloadBytes(
			nextPublishModelBytes(
				liveDownloadBytes,
				currentSceneBytes,
				optimizedSceneBytes
			),
			downloadExtras
		),
		liveBytes: liveDownloadBytes,
		isSceneSizeLoading: isSceneSizeComputing,
		sizeExcludesTextureEncoding,
		statusText: optimizerStatusText,
		isPublished: Boolean(publishedAt),
		onOpenPublishPanel: handleOpenPublishPanel,
		onOpenOptimization: handleOpenOptimizationDrawer,
		disabled: arePublisherActionsDisabled
	}

	return (
		<>
			<PublisherHeader
				user={user}
				sceneId={sceneId}
				sceneDetailsHref={sceneDetailsHref}
				saveLocationTarget={saveLocationTarget}
				saveAvailability={effectiveSaveAvailability}
				saveSceneSettings={saveSceneSettings}
				onRequireAuth={handleRequireAuthForSave}
				onLogout={handleLogout}
				publishedAt={publishedAt}
				isPreviewMode={isPreviewMode}
				actionsDisabled={arePublisherActionsDisabled}
				showSceneControls={showSceneChrome}
			/>

			{/*
			  Row 2. This is the positioning ancestor for every piece of floating
			  canvas chrome — the tool bar, the publish card, the preview
			  controls, and both sidebars all anchor to it with `absolute`, which
			  is what keeps them from spilling over the header.
			*/}
			<div className="relative flex min-h-0 flex-1 flex-col">
				{surface === 'empty' ? (
					<EmptyStage
						isMobile={isMobile}
						onUpload={uploadFiles}
						onOpenModel={openModel}
						onOpenExample={openExampleScene}
						recentScenes={recentScenes}
						imgTo3d={
							imgTo3dBatches
								? { generation: imgTo3d, batches: imgTo3dBatches }
								: undefined
						}
					/>
				) : (
					/*
					  One fade as the stage leaves the empty state, on a box that stays
					  mounted from the loading screen to the model, so it runs once
					  however many hands the load passes through. It is not positioned,
					  so the floating chrome below still anchors to this row.
					*/
					<div className="animate-fade-in flex min-h-0 flex-1 flex-col">
						{surface === 'viewer' ? (
							children
						) : (
							<PublisherSurfaceFallback
								surface={surface}
								subject={openingSubject}
								onRetry={retrySceneLoad}
							/>
						)}
					</div>
				)}

				{showSceneChrome && (
					<>
						<ToolBar />

						<ToolSidebar isMobile={isMobile} />

						<motion.div
							/*
							  Moved by framer rather than a CSS transition, so the card
							  moving back out of the panel's header lands where the column
							  is going, not where it was when the card mounted.
							*/
							layout
							transition={
								reduceMotion
									? { duration: 0 }
									: { duration: 0.3, ease: 'easeInOut' }
							}
							className={cn(
								// Only the surfaces in the column take the pointer: the card
								// keeps its space while preview hides it, and the canvas
								// under that space must stay draggable.
								'pointer-events-none absolute top-0 right-0 bottom-0 flex w-60 flex-col justify-end gap-2',
								PUBLISHER_EDGE_INSET,
								PUBLISHER_LAYER.card,
								// Beside the publish panel while it is open, so a publish
								// started there shows its progress.
								showPublishPanel &&
									!isMobile &&
									'right-[calc(var(--container-detail-panel)+1rem)]'
							)}
						>
							{/* Moves, rather than jumps, as the card leaves or returns below it. */}
							<motion.div
								layout="position"
								transition={
									reduceMotion
										? { duration: 0 }
										: { duration: 0.3, ease: 'easeInOut' }
								}
							>
								<SaveProgressPanel
									onRetry={() => void handleSaveScene()}
									// Only the open scene's own failure: retrying publishes what is open.
									onRetryPublish={
										publish.error ? () => void publish.publish() : undefined
									}
								/>
							</motion.div>
							{/*
							  The panel's header is this card on desktop, moved into it as
							  the panel opens; one card at a time, so the scene never shows
							  two thumbnails. The phone's sheet covers the stage instead.
							*/}
							{/*
							  Held through its exit, so it fades out as the header fades in
							  with the panel, rather than vanishing at the first frame.
							*/}
							<AnimatePresence initial={false}>
								{(!showPublishPanel || isMobile) && (
									<PublishCard {...publishCardProps} morphs={!isMobile} />
								)}
							</AnimatePresence>
						</motion.div>

						<DynamicSidebar
							open={showPublishPanel}
							onOpenChange={handlePublishPanelChange}
							zIndexClassName={PUBLISHER_LAYER.sidebar}
							isMobile={isMobile}
							direction="right"
							entrance="fade"
							title="Scene Info & Publish"
							description="Save, publish, and embed your latest scene."
							showDesktopHeader
						>
							<PublishSidebarProvider value={publishSidebarValue}>
								<PublishSidebarContent
									header={
										<PublishCard
											{...publishCardProps}
											placement="sidebar"
											morphs={!isMobile}
										/>
									}
								/>
							</PublishSidebarProvider>
						</DynamicSidebar>

						<OptimizationDrawer
							open={isOptimizationDrawerOpen}
							onOpenChange={handleOptimizationDrawerChange}
							isOverSizeLimit={isOverSizeLimit}
							maxSceneBytes={maxSceneBytes}
							isMobile={isMobile}
						/>
					</>
				)}
			</div>
		</>
	)
}

export default OverlayControls
