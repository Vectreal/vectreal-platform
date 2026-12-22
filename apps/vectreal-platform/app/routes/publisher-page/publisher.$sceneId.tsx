import { PREPARING_PROGRESS } from '@shared/components/ui/load-progress'
import { LoadProgressIndicator } from '@shared/components/ui/load-progress-indicator'
import { cn } from '@shared/utils'
import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import AnimationPlaybackBar from '../../components/publisher/animation-playback-bar'
import { EnvironmentLoadingLabel } from '../../components/publisher/environment-loading-label'
import { LookThroughFrame } from '../../components/publisher/look-through/look-through-frame'
import { PublisherEditorScene } from '../../components/publisher/publisher-editor-scene'
import { usePublisherViewerCapture } from '../../components/publisher/publisher-viewer-capture-context'
import {
	PhoneFrame,
	usePhoneFrameStage
} from '../../components/publisher/shell/phone-frame'
import { PUBLISHER_LAYER } from '../../components/publisher/shell/shell-layout'
import { useAutomaticOpeningView } from '../../components/publisher/shell/use-opening-view'
import { useAnimationReconciliation } from '../../components/publisher/sidebars/compose-sidebar/animation-settings'
import {
	useAimCamera,
	useOrbitCamera
} from '../../components/publisher/sidebars/compose-sidebar/camera-controls-settings/use-orbit-camera'
import { useLightBalloon } from '../../components/publisher/sidebars/compose-sidebar/lighting-settings/light-balloon-state'
import { useShownBake } from '../../components/publisher/sidebars/compose-sidebar/lighting-settings/use-bake-preview'
import { usePlanStudioFinish } from '../../components/publisher/sidebars/compose-sidebar/lighting-settings/use-studio-finish-plan'
import { useModelCameraImport } from '../../components/publisher/use-model-camera-import'
import { useSceneHistoryRecorder } from '../../components/publisher/use-scene-history-recorder'
import { useStageMaterialVariants } from '../../components/publisher/use-stage-material-variants'
import { VISITOR_CONTROLS } from '../../components/publisher/visitor-controls'
import SceneEmbedInfoPopover from '../../components/scene-embed/scene-embed-info-popover'
import { ClientVectrealViewer } from '../../components/viewer/client-vectreal-viewer'
import {
	resolveSceneAltText,
	shouldShowFullscreenButton,
	shouldShowViewButtons,
	shouldShowInfoPopover,
	shouldShowInteractionHint,
	shouldShowMaterialVariantPicker,
	shouldShowSceneViewReturn
} from '../../lib/domain/scene/scene-presentation'
import { sceneViewerProps } from '../../lib/domain/scene/scene-viewer-props'
import {
	comparedEnvironmentQualityAtom,
	environmentLoadingAtom,
	cameraLimitsDrawingAtom,
	cameraGizmosAtom,
	selectCameraInSceneAtom,
	shownCameraIdAtom,
	activeCameraPropertyAtom,
	shownLocalLightIdAtom,
	isLightBalloonShownAtom,
	sceneLightOpenAtom,
	localLightMoveAtom,
	currentSceneIdAtom,
	settledEnvironmentAtom,
	viewDirectionAtom,
	isFinishDisplayedAtom,
	isPreviewModeAtom,
	litVisitorControlAtom,
	publishViewShowingAtom,
	showsVisitorChromeAtom,
	materialVariantPreviewAtom,
	openHotspotInHotspotToolAtom,
	openingFramedAtom,
	sceneMetaAtom,
	openComposeToolAtom,
	stageLightingAtom,
	viewArrivedAtom,
	viewMovedAtom,
	viewportControlsAtom
} from '../../lib/stores/publisher-config-store'
import { comparedModelAtom } from '../../lib/stores/scene-optimization-store'
import {
	activeHotspotIdAtom,
	bakedShadowSourceAtom,
	heldHotspotCardIdAtom,
	presentationAtom,
	rawModelDiagonalAtom,
	sceneViewerSettingsAtom,
	viewCameraIdAtom
} from '../../lib/stores/scene-settings-store'
import { toViewerLoadingThumbnail } from '../../lib/viewer/viewer-loading-thumbnail'

import type { LocalLightMove, ViewerInteractionEvent } from '@vctrl/viewer'
import type { ShouldRevalidateFunction } from 'react-router'

export const shouldRevalidate: ShouldRevalidateFunction = ({
	currentUrl,
	nextUrl,
	formMethod,
	actionResult,
	defaultShouldRevalidate
}) => {
	if (formMethod && formMethod !== 'GET') {
		return true
	}

	if (actionResult) {
		return true
	}

	if (currentUrl.pathname === nextUrl.pathname) {
		return false
	}

	return defaultShouldRevalidate
}

/**
 * The publisher's canvas.
 *
 * It renders the loaded model and nothing else: the shell decides whether this
 * surface is the one on screen, so there is no "what if there is no model yet"
 * branch here to disagree with it.
 */
const PublisherPage = () => {
	const loadedModel = useModelContext()
	const { file } = loadedModel
	// Here rather than in the Animation tool, so a saved config is matched to
	// the model's clips whether or not that tool is ever opened.
	useAnimationReconciliation()
	// Undo steps are every change to the saved settings, wherever it came from.
	useSceneHistoryRecorder()
	// An optimization pass swaps the rendered object but keeps the load, so the
	// viewer keeps the camera and framing where the user left them.
	const modelKey =
		loadedModel.status === 'ready' ? loadedModel.loadId : undefined
	// A held comparison only changes what is drawn: the camera, framing,
	// shadows, animation and hotspots keep following the loaded model.
	const comparedModel = useAtomValue(comparedModelAtom)
	// The scene's lighting, at the other environment quality while the
	// Lighting tool compares the two.
	const lighting = useAtomValue(stageLightingAtom)
	const comparedEnvironmentQuality = useAtomValue(
		comparedEnvironmentQualityAtom
	)
	// The stage still shows an earlier map while the one asked for loads.
	const environmentLoading = useAtomValue(environmentLoadingAtom)
	const setRawDiagonal = useSetAtom(rawModelDiagonalAtom)
	const importModelCameras = useModelCameraImport()
	const sceneSettings = useAtomValue(sceneViewerSettingsAtom)
	const { animation, camera, controls, hotspots } = sceneSettings

	const viewCameraId = useAtomValue(viewCameraIdAtom)
	const [activeHotspotId, setActiveHotspotId] = useAtom(activeHotspotIdAtom)
	const heldHotspotCardId = useAtomValue(heldHotspotCardIdAtom)
	const sceneMeta = useAtomValue(sceneMetaAtom)
	const presentation = useAtomValue(presentationAtom)
	const materialVariantPreview = useAtomValue(materialVariantPreviewAtom)
	const reportStageMaterialVariants = useStageMaterialVariants(file?.model)
	// The tool whose panel is open, not the one merely selected. Every in-scene
	// affordance below scopes to it, so no tool's handles outlive its drawer.
	const openComposeTool = useAtomValue(openComposeToolAtom)
	const isPreviewMode = useAtomValue(isPreviewModeAtom)
	// Preview, or the Publish view: where the author looks as a visitor, the
	// canvas draws every control the published viewer would.
	const showsVisitorChrome = useAtomValue(showsVisitorChromeAtom)
	const litVisitorControl = useAtomValue(litVisitorControlAtom)
	const isPublishViewShowing = useAtomValue(publishViewShowingAtom)
	const {
		isPhoneFrame,
		stageClassName,
		stageStyle,
		insetClassName: frameInsetClassName
	} = usePhoneFrameStage()
	const viewportControls = useAtomValue(viewportControlsAtom)
	const viewArrived = useSetAtom(viewArrivedAtom)
	const openHotspotInHotspotTool = useSetAtom(openHotspotInHotspotToolAtom)
	const loadingThumbnail = toViewerLoadingThumbnail(
		sceneMeta.thumbnailUrl,
		'Scene thumbnail preview'
	)
	const {
		commandExecutor,
		registerSceneScreenshotCapture,
		registerSceneCameraSnapshotCapture,
		registerSceneCameraSnapshotRestore,
		registerCameraShow,
		registerShadowBakeCapture,
		registerCommandExecutor,
		registerHotspotPositionSetter
	} = usePublisherViewerCapture()

	// Persisted shadow bake resolved from the loaded scene's inlined asset data
	// (a data URL, no separate request). The viewer ignores it once the bake inputs
	// change during editing (signature mismatch) and re-bakes live.
	const bakedShadow = useAtomValue(bakedShadowSourceAtom) ?? undefined
	const captureOpeningView = useAutomaticOpeningView()

	/**
	 * Mirrors the viewer's own camera changes back into the camera your view
	 * is on (`viewArrivedAtom`), which the viewer is handed back as its active
	 * camera. The selection is the Camera tool's and does not follow.
	 *
	 * A command (Back to camera, a hotspot or the switcher in Preview) moves
	 * the viewer's internal selection directly. Without this the atom never
	 * learns, and the next unrelated edit to the camera list would see the two
	 * disagree and fly the view back to the stale camera.
	 *
	 * It cannot loop. The write re-runs the viewer's selection effect, which
	 * recomputes the identical key and signature the command path already stored
	 * and returns before animating or re-emitting. `viewCameraIdAtom` is not
	 * part of `sceneViewerSettingsAtom`, so it also cannot mark the scene dirty.
	 */
	// Whether the viewer is playing, as it reports it. Drives the stage's own
	// playback bar, which sends commands but cannot know the outcome itself:
	// a sequence can run out, and the runtime resets when animation is off.
	const [animationStatus, setAnimationStatus] = useState({
		playing: false,
		complete: false,
		posed: false
	})

	// The same rule the viewer mounts its animation runtime by
	// (`useAnimationRuntime`): without it nothing can move the model off its
	// bind pose. With it, the bake stays on screen while the viewer reports
	// the model unposed.
	const canAnimate =
		(file?.animations?.length ?? 0) > 0 &&
		(Boolean(animation?.enabled) ||
			Boolean(hotspots?.some((hotspot) => hotspot.linkedAnimationClipId)))
	const shownBake = useShownBake({
		isLightingOpen: openComposeTool === 'lighting',
		canAnimate,
		isAnimating: animationStatus.playing,
		isPosed: animationStatus.posed
	})
	usePlanStudioFinish()

	const setSettledEnvironment = useSetAtom(settledEnvironmentAtom)
	const setViewDirection = useSetAtom(viewDirectionAtom)
	const currentSceneId = useAtomValue(currentSceneIdAtom)
	const setOpeningFramed = useSetAtom(openingFramedAtom)

	const handleInteractionEvent = useCallback(
		(event: ViewerInteractionEvent) => {
			if (event.type === 'camera_changed' && event.cameraId) {
				viewArrived(event.cameraId)
			}
			if (event.type === 'animation_state_changed') {
				setAnimationStatus({
					playing: event.playing,
					complete: event.complete,
					posed: event.posed
				})
			}
			// The map the viewer lights the scene with now, loaded or failed.
			if (event.type === 'environment_load_failed') {
				setSettledEnvironment({ files: String(event.files), failed: true })
			} else if (event.type === 'environment_loaded') {
				setSettledEnvironment({ files: String(event.files), failed: false })
			}
			if (event.type === 'initial_framing_completed') {
				setOpeningFramed({ sceneId: currentSceneId, file })
			}
			if (event.type === 'material_variant_changed') {
				reportStageMaterialVariants(event)
			}
			captureOpeningView(event)
		},
		[
			captureOpeningView,
			currentSceneId,
			file,
			setSettledEnvironment,
			setOpeningFramed,
			reportStageMaterialVariants,
			viewArrived
		]
	)

	/**
	 * In the editor a marker is always picked up for editing, never flown to as
	 * a visitor would: inside the Hotspot tool a click toggles the selection,
	 * and outside it a click opens the tool on that hotspot. Neither moves the
	 * view: placing a marker writes its camera, and standing on that camera
	 * would jerk the view with every placement.
	 *
	 * Preview passes nothing, which is exactly what gives a marker the
	 * visitor's behavior there - a click flies its camera, and the viewer's own
	 * way back leads out.
	 */
	const handleHotspotSelect = useMemo(() => {
		if (isPreviewMode) return undefined
		if (openComposeTool === 'hotspots') {
			return (id: string) =>
				setActiveHotspotId((previous) => (previous === id ? null : id))
		}
		return openHotspotInHotspotTool
	}, [
		isPreviewMode,
		openComposeTool,
		openHotspotInHotspotTool,
		setActiveHotspotId
	])

	// Memoized: a fresh object here re-creates the viewer's screenshot capture on
	// every render, which would de-register it for the frame a save runs in.
	const cameraOptions = useMemo(
		() => ({ ...camera, activeCameraId: viewCameraId }),
		[camera, viewCameraId]
	)
	// The selected camera's drawings, one at a time and only while its view is
	// open in the Camera tool (the store owns which).
	const shownCameraId = useAtomValue(shownCameraIdAtom)
	const activeCameraProperty = useAtomValue(activeCameraPropertyAtom)
	// Every camera drawn small while the Camera tool is open; a click on one
	// selects it.
	const cameraGizmos = useAtomValue(cameraGizmosAtom)
	const selectCameraInScene = useSetAtom(selectCameraInSceneAtom)
	// Its handles' drags, stored as the Position controls store them.
	const orbitCamera = useOrbitCamera()
	const aimCamera = useAimCamera()
	// The studio lights on a balloon, while the Lighting tool is open.
	const {
		lightBalloon,
		onBalloonLightTurn,
		onBalloonLightOpen,
		onBalloonTurn
	} = useLightBalloon()
	// The local light whose view is open in the Lighting tool, and its drags,
	// which the Lighting panel applies through its draft.
	const shownLocalLightId = useAtomValue(shownLocalLightIdAtom)
	// Every scene light's chip while the Lighting tool is open, as the
	// balloon is; a pressed chip opens its light in the panel.
	const sceneLightsShown = useAtomValue(isLightBalloonShownAtom)
	const openSceneLight = useSetAtom(sceneLightOpenAtom)
	const setLocalLightMove = useSetAtom(localLightMoveAtom)
	const moveLocalLight = useCallback(
		(id: string, move: LocalLightMove) => setLocalLightMove({ id, move }),
		[setLocalLightMove]
	)
	// Off the camera it last went to, your view stays put while that camera
	// is edited, so its drawing and handles stay to drag.
	const isViewMoved = useAtomValue(viewMovedAtom)
	const cameraLimitsFocus = useAtomValue(cameraLimitsDrawingAtom)

	const isAnimationBarShown =
		!showsVisitorChrome &&
		!comparedModel &&
		Boolean(animation?.enabled) &&
		(file?.animations?.length ?? 0) > 0
	/*
	  Drawn in place of the model. Holding to compare an optimization wins over
	  a bake preview: it is the more deliberate, shorter act.
	*/
	const displayedModel = comparedModel?.model ?? shownBake.model
	const isFinishDisplayed =
		displayedModel !== undefined && displayedModel === shownBake.model
	const setFinishDisplayed = useSetAtom(isFinishDisplayedAtom)
	useEffect(() => {
		setFinishDisplayed(isFinishDisplayed)
		return () => setFinishDisplayed(false)
	}, [isFinishDisplayed, setFinishDisplayed])
	const isPlaybackNoteShown =
		!showsVisitorChrome && !comparedModel && shownBake.heldByPose
	return (
		<div className="z-0 min-h-0 grow overflow-clip">
			{/*
			  No entrance of its own: the shell fades the stage in once as it leaves
			  the empty state. A fade here ran again when the loading surface handed
			  over to this one, dipping the spinner out and back mid-load.
			*/}
			<div
				className={cn(
					'bg-muted/50 relative flex h-full w-full',
					/*
					  The publish panel lies over the canvas, which keeps its size so
					  the scene never moves. The viewer's controls step in from the
					  right by the panel's width instead, so every one stays in view.
					  They arrive with the Publish view, so they never slide.
					*/
					isPublishViewShowing &&
						!isPhoneFrame &&
						'md:[--vctrl-viewer-chrome-inset-right:calc(var(--container-detail-panel)+1rem)]',
					stageClassName,
					// The control a row in What visitors see points at.
					showsVisitorChrome &&
						litVisitorControl &&
						VISITOR_CONTROLS[litVisitorControl].outline
				)}
				style={stageStyle}
			>
				<PhoneFrame active={isPhoneFrame}>
					<ClientVectrealViewer
						model={file?.model}
						{...sceneViewerProps(sceneSettings)}
						// Overridden below where the editor shows more than the saved
						// scene: its own camera and controls, and the stage lighting.
						modelKey={modelKey}
						displayedModel={displayedModel}
						onViewChange={setViewDirection}
						animations={file?.animations}
						/*
						  The built-in controls are the published scene's, set by the
						  author's "Visitor controls" choice, so they show in preview. The
						  editor draws its own bar below, clear of the publish card.
						*/
						showAnimationControls={showsVisitorChrome}
						cameraOptions={cameraOptions}
						controlsOptions={viewportControls}
						// The editor moves freely; each camera's limits apply in Preview.
						freeCamera={!isPreviewMode}
						viewMoved={isViewMoved}
						// And the editor draws the limit being set, which Preview enforces.
						cameraLimitsFocus={cameraLimitsFocus}
						// Thumbnails and opening views are what a visitor opens on.
						captureControlsOptions={controls}
						lighting={lighting}
						bakedShadow={bakedShadow}
						onShadowBakeReady={registerShadowBakeCapture}
						/*
						  The publisher is the surface those two flags exist for: it is where
						  `internalOnly` hotspots are authored, and where a hidden one has to
						  stay findable so it can be switched back on. Neither changes a step
						  number - the viewer ranks those over the published set - so the
						  numbers here are the numbers a visitor gets.
						*/
						showInternalHotspots
						showHiddenHotspots
						/*
						  Gated on the tool, like `onHotspotSelect` below it. Left ungated
						  the ring stayed on after switching to the lighting or camera tool,
						  where there is no gizmo and no way to clear it from the canvas.
						*/
						selectedHotspotId={
							openComposeTool === 'hotspots' ? activeHotspotId : null
						}
						onHotspotSelect={handleHotspotSelect}
						/*
						  Preview leaves the cards to clicks, as a visitor gets them. The
						  editor holds the card of the hotspot whose content is being
						  written, and every other card closed, so a card opened in
						  preview does not outlive it and none stays up under another
						  tool. Gated on the tool like the selection above, for the
						  frame the panel's unmount has not yet cleared the atom.
						*/
						revealedHotspotId={
							isPreviewMode
								? undefined
								: openComposeTool === 'hotspots'
									? heldHotspotCardId
									: null
						}
						/*
						  A visitor's way back from a hotspot's camera, so only where the
						  author is looking as a visitor, and only if the author left it
						  on, so preview shows what ships. In the editor the way back is
						  leaving a hotspot camera's view in the Camera tool.
						*/
						showSceneViewReturn={
							showsVisitorChrome && shouldShowSceneViewReturn(presentation)
						}
						/*
						  The visitor's camera switcher, so preview shows what ships. The
						  editor switches cameras in the Camera tool, and the selection
						  follows the viewer either way through `camera_changed` above.
						*/
						showCameraControls={showsVisitorChrome}
						/*
						  The rest of what a visitor gets, so the canvas shows what ships
						  wherever the author looks as a visitor.
						*/
						popover={
							showsVisitorChrome && shouldShowInfoPopover(presentation) ? (
								<SceneEmbedInfoPopover
									title={sceneMeta.name}
									description={sceneMeta.description}
								/>
							) : undefined
						}
						showFullscreenButton={
							showsVisitorChrome && shouldShowFullscreenButton(presentation)
						}
						showViewButtons={
							showsVisitorChrome && shouldShowViewButtons(presentation)
						}
						showInteractionHint={
							showsVisitorChrome && shouldShowInteractionHint(presentation)
						}
						// A preview: the author's own presses never use the hint up.
						interactionHintMode="whileEnabled"
						materialVariant={
							materialVariantPreview
								? materialVariantPreview.variant
								: presentation?.materialVariant
						}
						showMaterialVariantPicker={
							showsVisitorChrome &&
							shouldShowMaterialVariantPicker(presentation)
						}
						label={resolveSceneAltText(presentation, sceneMeta)}
						onHotspotPositionSetterReady={registerHotspotPositionSetter}
						loadingThumbnail={loadingThumbnail}
						/*
						  How a scene is delivered stays the embed's: Preview loads at once
						  and keeps its canvas. Unloading off-screen would unmount the
						  editor's canvas, and with it the camera, controls and captures
						  the tools hold, if the stage ever scrolled out of view.
						*/
						unloadWhenOffscreen={false}
						onScreenshotCaptureReady={registerSceneScreenshotCapture}
						onCameraSnapshotCaptureReady={registerSceneCameraSnapshotCapture}
						onCameraSnapshotRestoreReady={registerSceneCameraSnapshotRestore}
						onCameraShowReady={registerCameraShow}
						// The camera the Camera tool edits, where it stands.
						cameraGizmos={cameraGizmos}
						onCameraSelect={selectCameraInScene}
						shownCameraId={shownCameraId}
						onShownCameraOrbit={orbitCamera}
						onShownCameraAim={aimCamera}
						activeCameraProperty={activeCameraProperty}
						shownLocalLightId={isPreviewMode ? null : shownLocalLightId}
						sceneLightsShown={sceneLightsShown}
						onShownLocalLightMove={moveLocalLight}
						onSceneLightOpen={openSceneLight}
						lightBalloon={lightBalloon}
						onBalloonLightTurn={onBalloonLightTurn}
						onBalloonLightOpen={onBalloonLightOpen}
						onBalloonTurn={onBalloonTurn}
						onCommandExecutorReady={registerCommandExecutor}
						onRawDiagonalComputed={setRawDiagonal}
						onModelCameras={importModelCameras}
						onInteractionEvent={handleInteractionEvent}
						/*
						  While the viewer's code arrives the model is already here, so
						  this is preparing; at once, since the stage's own indicator
						  was on screen until a moment ago.
						*/
						fallback={
							<LoadProgressIndicator
								progress={PREPARING_PROGRESS}
								delayMs={0}
							/>
						}
					>
						{file?.model && (
							<PublisherEditorScene displayedModel={displayedModel} />
						)}
					</ClientVectrealViewer>
					<LookThroughFrame />
				</PhoneFrame>
				<AnimationPlaybackBar
					visible={isAnimationBarShown}
					playing={animationStatus.playing}
					complete={animationStatus.complete}
					onToggle={() =>
						commandExecutor.current?.execute({
							type: 'set_animation_playing',
							playing: !animationStatus.playing
						})
					}
					onRestart={() =>
						commandExecutor.current?.execute({ type: 'restart_animation' })
					}
					note={
						isPlaybackNoteShown
							? 'The studio finish shows while the model is in its rest pose.'
							: undefined
					}
				/>
				{/* Holds the spot below while the stage waits for a map to load. */}
				{environmentLoading && !comparedModel && (
					<div
						className={cn(
							'pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3',
							// Centered on the canvas the Publish view narrows, not under its panel.
							isPublishViewShowing &&
								'md:pr-[calc(var(--container-detail-panel)+1.75rem)]',
							// Centered on the phone frame while it shows.
							frameInsetClassName,
							// Above the playback bar and its note, which share the bottom
							// center except on a phone, where they move to the top.
							isPlaybackNoteShown
								? 'sm:bottom-24'
								: isAnimationBarShown && 'sm:bottom-16',
							PUBLISHER_LAYER.compareLabel
						)}
					>
						<EnvironmentLoadingLabel />
					</div>
				)}
				{/*
				  Says which map is on screen while the Lighting tool compares. The
				  tool's own status announces the change, so this stays silent.
				*/}
				{comparedEnvironmentQuality &&
					!comparedModel &&
					!environmentLoading && (
						<div
							aria-hidden
							className={cn(
								'pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3',
								// Centered on the canvas the Publish view narrows, not under its panel.
								isPublishViewShowing &&
									'md:pr-[calc(var(--container-detail-panel)+1.75rem)]',
								// Centered on the phone frame while it shows.
								frameInsetClassName,
								PUBLISHER_LAYER.compareLabel
							)}
						>
							<p className="ds-overlay rounded-full px-3 py-1 text-xs font-medium">
								Showing {comparedEnvironmentQuality}
							</p>
						</div>
					)}
				{comparedModel && (
					<div
						className={cn(
							'pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3',
							// Centered on the canvas the Publish view narrows, not under its panel.
							isPublishViewShowing &&
								'md:pr-[calc(var(--container-detail-panel)+1.75rem)]',
							// Centered on the phone frame while it shows.
							frameInsetClassName,
							PUBLISHER_LAYER.compareLabel
						)}
					>
						<p
							role="status"
							className="ds-overlay rounded-full px-3 py-1 text-xs font-medium"
						>
							{comparedModel.isOriginal
								? 'Showing the original'
								: 'Showing the saved version'}
						</p>
					</div>
				)}
			</div>
		</div>
	)
}

export default PublisherPage
