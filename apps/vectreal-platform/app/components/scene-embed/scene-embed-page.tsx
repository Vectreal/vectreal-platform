import { LoadProgressIndicator } from '@shared/components/ui/load-progress-indicator'
import { matchViewerLocale } from '@vctrl/core/viewer-locale'
import { de } from '@vctrl/viewer/locales/de'
import { ViewerPoster } from '@vctrl/viewer/poster'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import {
	embedThumbnail,
	embedWaitsForVisitor
} from '../../lib/domain/embed/embed-poster'
import { useEmbedPosterBridge } from '../../lib/domain/embed/embed-poster-bridge'
import {
	resolveEmbedCameraControls,
	resolveEmbedHotspotPresentation,
	resolveEmbedInteractionHint,
	resolveEmbedPictureOffset
} from '../../lib/domain/embed/embed-presentation'
import { parseEmbedViewerTheme } from '../../lib/domain/embed/embed-viewer-theme'
import { useHostedPreviewBridge } from '../../lib/domain/embed/hosted-preview-bridge'
import {
	resolveSceneAltText,
	shouldShowInfoPopover
} from '../../lib/domain/scene/scene-presentation'
import { shouldShowLoadingThumbnail } from '../../lib/domain/scene/scene-presentation'
import { useErrorReport } from '../../lib/observability/use-error-report'
import { toViewerLoadingThumbnail } from '../../lib/viewer/viewer-loading-thumbnail'
import { EmbedErrorState } from './embed-error-state'
import SceneEmbedInfoPopover from './scene-embed-info-popover'
import SceneEmbedViewer from './scene-embed-viewer'
import { useSceneEmbedScene } from './use-scene-embed-scene'
import VectrealEmbedBadge from './vectreal-embed-badge'

import type { SceneEmbedManifestResponse } from '../../types/api'
import type { LoadProgressValue } from '@shared/components/ui/load-progress'
import type { ViewerMessages } from '@vctrl/viewer'
import type {
	VectrealViewerProps,
	ViewerCommand,
	ViewerCommandExecutor,
	ViewerInteractionEvent
} from '@vctrl/viewer'
import type { ViewerPosterState } from '@vctrl/viewer/poster'
import type { ReactNode } from 'react'

export interface SceneEmbedPageProps {
	projectId?: string
	sceneId?: string
	/**
	 * Rendered over the viewer. What belongs to the scene - its camera
	 * switcher, playback, the way back from a hotspot - the viewer draws
	 * itself, so both routes show it; this is for what only one surface adds.
	 */
	chrome?: ReactNode
	/**
	 * Color scheme, for a surface that knows its own background.
	 *
	 * `/preview` passes the app's, because it draws `PreviewChrome` over the
	 * viewer in app tokens and the two have to agree. `/embed` passes nothing
	 * and gets the rule below, which is about a page we cannot see.
	 */
	theme?: VectrealViewerProps['theme']
	/**
	 * Draws the Vectreal mark over the scene. Decided server-side from the
	 * owning organization's plan, so only `/embed` passes it; `/preview` is
	 * internal and carries no mark.
	 */
	showsVectrealBranding?: boolean
	/**
	 * The scene manifest, when the document carried it. Loading from it skips
	 * the manifest request; without it the page fetches one.
	 */
	initialManifest?: SceneEmbedManifestResponse | null
	/** Loads a live scene's saved version, which only `/preview` shows. */
	savedVersion?: boolean
}

/** Opening viewer state driven by the embed URL's query parameters. */
function useInitialCommands(): ViewerCommand[] {
	const [searchParams] = useSearchParams()
	return useMemo(() => {
		const commands: ViewerCommand[] = []

		const camera = searchParams.get('camera')?.trim()
		if (camera) {
			commands.push({ type: 'activate_camera', cameraId: camera })
		}

		const autoRotate = searchParams.get('autoRotate')
		if (autoRotate !== null) {
			commands.push({ type: 'set_auto_rotate', enabled: autoRotate !== '0' })
		}

		const transition = searchParams.get('transition')
		if (
			transition === 'none' ||
			transition === 'linear' ||
			transition === 'object_avoidance'
		) {
			commands.push({ type: 'set_transition', transitionType: transition })
		}

		return commands
	}, [searchParams])
}

/** The color scheme the embed URL asks for, defaulting to the visitor's own. */
function useEmbedViewerTheme() {
	const [searchParams] = useSearchParams()
	return parseEmbedViewerTheme(searchParams.get('theme'))
}

/**
 * How the embed's hotspots appear, from the same query string.
 *
 * A channel of its own rather than one more entry in `useInitialCommands`,
 * because none of these is a `ViewerCommand`. Those are executed once when the
 * viewer reports ready; suppressing the markers is not something the viewer
 * does at a moment, it is something it is - as a command it would draw the
 * markers first and take them away on the ready event.
 */
function useHotspotPresentation() {
	const [searchParams] = useSearchParams()
	return useMemo(
		() => resolveEmbedHotspotPresentation(searchParams),
		[searchParams]
	)
}

/** Whether the embedding page left the camera switcher to the viewer. */
function useEmbedCameraControls() {
	const [searchParams] = useSearchParams()
	return resolveEmbedCameraControls(searchParams)
}

/** Whether the embedding page left the first-time hint to the viewer. */
function useEmbedInteractionHint() {
	const [searchParams] = useSearchParams()
	return resolveEmbedInteractionHint(searchParams)
}

/** How far beside the middle the embedding page wants the picture. */
function useEmbedPictureOffset() {
	const [searchParams] = useSearchParams()
	return resolveEmbedPictureOffset(searchParams)
}

interface SceneEmbedSceneProps extends SceneEmbedPageProps {
	/**
	 * Set where a poster stands in front of the scene until it is ready: the
	 * load reports here, and a failed load is handed back to the poster
	 * rather than drawn as the page's own error state.
	 */
	reportTo?: {
		onLoadProgress: (progress: LoadProgressValue | null) => void
		onReady: () => void
		onLoadFailed: (failure: { code: string; recoverable: boolean }) => void
	}
}

/** The scene, loading as soon as it mounts. */
const SceneEmbedScene = ({
	projectId,
	sceneId,
	chrome,
	theme,
	showsVectrealBranding = false,
	initialManifest,
	savedVersion,
	reportTo
}: SceneEmbedSceneProps) => {
	const { file, sceneData, loadError, loadProgress, retrySceneLoad } =
		useSceneEmbedScene({
			sceneId,
			projectId,
			initialManifest,
			savedVersion,
			fromServer: Boolean(reportTo)
		})
	const initialCommands = useInitialCommands()
	const hotspotPresentation = useHotspotPresentation()
	const showCameraControls = useEmbedCameraControls()
	const allowInteractionHint = useEmbedInteractionHint()
	const pictureOffset = useEmbedPictureOffset()
	const embedTheme = useEmbedViewerTheme()
	const bridge = useHostedPreviewBridge({
		sceneId,
		interactions: sceneData?.interactions,
		cameras: sceneData?.camera?.cameras,
		hotspots: sceneData?.hotspots,
		initialCommands,
		// Behind a poster, the poster tells the page; see `useEmbedPosterBridge`.
		loadError: reportTo ? null : loadError
	})

	// `useHostedPreviewBridge` returns a fresh object each render, and the viewer
	// re-runs its executor-registration effect whenever these props change
	// identity — unregistering with `null` on the way through. Reading the bridge
	// from a ref keeps the callbacks below referentially stable.
	const bridgeRef = useRef(bridge)
	bridgeRef.current = bridge

	const [viewerExecutor, setViewerExecutor] =
		useState<null | ViewerCommandExecutor>(null)

	/*
	  The bridge reads a registered executor as "the scene is ready": it answers
	  the host page's ping with the scene's cameras and hotspots, and runs the
	  author's `viewer_ready` interactions. The viewer now mounts while the
	  scene is still loading, and registers before any of those exist, so the
	  bridge is told only once the scene data has arrived. Keyed on whether it
	  has, not on its identity, so the bridge hears of each executor once.
	*/
	const hasSceneData = Boolean(sceneData)
	useEffect(() => {
		if (!hasSceneData || !viewerExecutor) return
		bridgeRef.current.onCommandExecutorReady?.(viewerExecutor)
		return () => bridgeRef.current.onCommandExecutorReady?.(null)
	}, [hasSceneData, viewerExecutor])

	/*
	  A missing environment map leaves the scene lit by a neutral room and the
	  page working, so nothing else reports it: the room is what visitors of
	  this embed see until somebody notices.
	*/
	const [environmentFailure, setEnvironmentFailure] = useState<Error>()
	useErrorReport(environmentFailure, 'client-fallback')

	const reportToRef = useRef(reportTo)
	reportToRef.current = reportTo
	const loadFailed = Boolean(loadError && !file?.model)
	const hasReporter = Boolean(reportTo)
	useEffect(() => {
		if (hasReporter) reportToRef.current?.onLoadProgress(loadProgress ?? null)
	}, [hasReporter, loadProgress])
	const failureCode = loadFailed ? loadError?.code : undefined
	const failureRecoverable = loadError?.recoverable ?? false
	useEffect(() => {
		if (failureCode)
			reportToRef.current?.onLoadFailed({
				code: failureCode,
				recoverable: failureRecoverable
			})
	}, [failureCode, failureRecoverable])

	const onInteractionEvent = useCallback((event: ViewerInteractionEvent) => {
		// Once the scene is on screen, not at `viewer_ready`: the camera sends
		// that while the viewer's loader still hides the scene. A scene that
		// cannot be drawn here shows the viewer's own failure, which says why
		// and offers to try again, so the poster lifts for that too.
		if (event.type === 'scene_shown' || event.type === 'render_failed') {
			reportToRef.current?.onReady()
		}
		if (event.type === 'environment_load_failed') {
			setEnvironmentFailure(
				new Error(`Environment map failed to load: ${event.files.join(', ')}`)
			)
		}
		bridgeRef.current.onInteractionEvent?.(event)
	}, [])

	// From the manifest the document carried until the scene data exists, so
	// the thumbnail is up from the first paint rather than after the model.
	// Behind the loader only where the author chose that, and never for a
	// scene that loads on click: its poster already shows the thumbnail over
	// the load and leaves once the viewer is ready, which would uncover this
	// one, blurred under its scrim, for the second its fade takes.
	const showsThumbnailWhileLoading =
		!embedWaitsForVisitor(initialManifest) &&
		shouldShowLoadingThumbnail(
			initialManifest?.settings?.presentation ?? sceneData?.presentation
		)
	const loadingThumbnail = useMemo(
		() =>
			showsThumbnailWhileLoading
				? toViewerLoadingThumbnail(
						embedThumbnail(
							sceneData?.assetRefs ?? initialManifest?.assetRefs,
							initialManifest?.thumbnailPlaceholder
						)
					)
				: undefined,
		[
			showsThumbnailWhileLoading,
			sceneData?.assetRefs,
			initialManifest?.assetRefs,
			initialManifest?.thumbnailPlaceholder
		]
	)

	if (loadFailed) {
		// The poster in front of the scene says it instead.
		if (reportTo) return null
		return (
			<EmbedErrorState
				kind="load_failed"
				onRetry={() => void retrySceneLoad()}
			/>
		)
	}

	return (
		/*
		  `dvh`, never `vh`. `100vh` is the *large* viewport - the height the page
		  would have with the browser toolbars retracted - so on any browser with
		  persistent bottom chrome (Arc mobile, Safari iOS, Chrome Android) this box
		  overhangs the visible area by exactly the bar height. Everything anchored
		  to its bottom edge, which is the whole preview chrome, lands behind the
		  bar, and the overhang makes `<body>` scrollable.

		  That body scroll is unrecoverable: the canvas fills this box and
		  OrbitControls sets `touch-action: none` on it, so every touch is consumed
		  as an orbit gesture and never reaches the page. The user is left stuck
		  mid-scroll with the controls clipped off.

		  `overflow-hidden` is the backstop - this surface never scrolls, so no
		  child can reintroduce the trap.
		*/
		<div className="relative h-dvh w-full overflow-hidden">
			<SceneEmbedViewer
				file={file}
				sceneData={sceneData}
				loadProgress={loadProgress}
				loadingThumbnail={loadingThumbnail}
				// A scene that names no environment is lit by the default, which
				// `{}` asks for; an absent manifest says nothing yet.
				environment={
					initialManifest
						? (initialManifest.settings?.environment ?? {})
						: undefined
				}
				onCommandExecutorReady={setViewerExecutor}
				onInteractionEvent={onInteractionEvent}
				hotspotPresentation={hotspotPresentation}
				showCameraControls={showCameraControls}
				allowInteractionHint={allowInteractionHint}
				pictureOffset={pictureOffset}
				theme={theme ?? embedTheme}
				branding={showsVectrealBranding ? <VectrealEmbedBadge /> : undefined}
				/*
				  Omitted, not hidden, when the author switched it off: the slot
				  takes a node, so passing nothing is how a surface says it has no
				  popover. Absent settings still get one - see
				  `shouldShowInfoPopover`.
				*/
				popover={
					shouldShowInfoPopover(sceneData?.presentation) ? (
						<SceneEmbedInfoPopover
							title={sceneData?.meta?.name?.trim() || undefined}
							description={sceneData?.meta?.description?.trim() || undefined}
						/>
					) : undefined
				}
			/>
			{chrome}
		</div>
	)
}

/** Words the poster can show in the server's HTML, for a scene that names its language. */
const POSTER_CATALOGS: Partial<Record<string, ViewerMessages>> = { de }

type PosterPhase = 'waiting' | 'loading' | 'failed' | 'shown'

/**
 * The full-viewport scene page shared by `/embed` and `/preview`.
 *
 * Both routes render exactly the same thing; they differ only in how their
 * layout authenticates the request. Anything a surface adds on top (the
 * internal preview's chrome) wraps this rather than being switched on inside.
 *
 * A scene set to load on click (`embedWaitsForVisitor`) shows its poster
 * first and mounts nothing of the scene: no model is fetched, the viewer's
 * code is not downloaded, and nothing in it can be clicked, focused or
 * scrolled. Pressed, the scene mounts behind the poster, whose button turns
 * into the loader, and the poster leaves once the viewer is ready. A load
 * that fails puts the poster back with a way to try again.
 */
const SceneEmbedPage = (props: SceneEmbedPageProps) => {
	const { sceneId, initialManifest, theme, chrome } = props
	const waits = embedWaitsForVisitor(initialManifest)
	const embedTheme = useEmbedViewerTheme()
	const [phase, setPhase] = useState<PosterPhase>(waits ? 'waiting' : 'shown')
	// A new key per attempt, so a retry loads a fresh scene.
	const [attempt, setAttempt] = useState(0)
	const [progress, setProgress] = useState<LoadProgressValue | null>(null)
	const [failure, setFailure] = useState<null | {
		code: string
		recoverable: boolean
	}>(null)
	const pageRef = useRef<HTMLDivElement>(null)
	// Whether the visitor pressed the poster, rather than the page asking.
	const pressedRef = useRef(false)

	const start = useCallback((pressed: boolean) => {
		pressedRef.current = pressed
		setProgress(null)
		setFailure(null)
		setAttempt((count) => count + 1)
		setPhase('loading')
	}, [])
	useEmbedPosterBridge({
		sceneId,
		waiting: phase === 'waiting' || phase === 'failed',
		failure,
		onLoadRequested: () => start(false)
	})

	const reportTo = useMemo(
		() => ({
			onLoadProgress: setProgress,
			onReady: () => setPhase('shown'),
			onLoadFailed: (next: { code: string; recoverable: boolean }) => {
				setFailure(next)
				setPhase('failed')
			}
		}),
		[]
	)

	/*
	  The poster held focus while the scene loaded, when the visitor pressed
	  it; with the poster gone it would fall to the page, so it moves into the
	  viewer, whose keys now work. A load the page started takes no focus.
	*/
	useEffect(() => {
		if (phase !== 'shown' || !waits || !pressedRef.current) return
		const page = pageRef.current
		if (!page || document.activeElement !== document.body) return
		page
			.querySelector<HTMLElement>('.vctrl-viewer[tabindex="0"]')
			?.focus({ preventScroll: true })
	}, [phase, waits])

	if (!waits) return <SceneEmbedScene {...props} />

	const presentation = initialManifest?.settings?.presentation
	const locale = presentation?.locale
	const language = matchViewerLocale(locale)
	const poster = embedThumbnail(
		initialManifest?.assetRefs,
		initialManifest?.thumbnailPlaceholder
	)
	const posterState: ViewerPosterState =
		phase === 'failed' ? 'failed' : phase === 'loading' ? 'loading' : 'idle'
	const shown = phase === 'shown'

	return (
		<div ref={pageRef} className="relative h-dvh w-full overflow-hidden">
			{(phase === 'loading' || shown) && (
				<SceneEmbedScene
					key={attempt}
					{...props}
					// Drawn here above the poster until the scene shows.
					chrome={shown ? chrome : undefined}
					reportTo={reportTo}
				/>
			)}
			{!shown && (
				<>
					<div className="absolute inset-0 z-10">
						<ViewerPoster
							thumbnail={poster?.src}
							thumbnailSizes={poster}
							label={resolveSceneAltText(
								presentation,
								initialManifest?.meta ?? undefined
							)}
							state={posterState}
							onActivate={() => start(true)}
							loader={<LoadProgressIndicator progress={progress} />}
							locale={locale}
							messages={language ? POSTER_CATALOGS[language] : undefined}
							theme={theme ?? embedTheme}
						/>
					</div>
					{/* Absolute on its own tier (`z-page-chrome`), above the poster. */}
					{chrome}
				</>
			)}
		</div>
	)
}

export default SceneEmbedPage
