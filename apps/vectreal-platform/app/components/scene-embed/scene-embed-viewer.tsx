import { PREPARING_PROGRESS } from '@shared/components/ui/load-progress'
import { LoadProgressIndicator } from '@shared/components/ui/load-progress-indicator'
import { cn } from '@shared/utils'
import {
	lazy,
	memo,
	Suspense,
	useCallback,
	useEffect,
	useMemo,
	useState
} from 'react'

import { normalizeShadowOptions } from '../../constants/viewer-defaults'
import { resolveBakedShadowSource } from '../../lib/domain/scene/client/baked-shadow-source'
import {
	resolveSceneAltText,
	shouldShowFullscreenButton,
	shouldShowViewButtons,
	shouldShowMaterialVariantPicker,
	shouldShowInteractionHint,
	shouldUnloadWhenOffscreen,
	shouldShowSceneViewReturn
} from '../../lib/domain/scene/scene-presentation'
import { sceneViewerProps } from '../../lib/domain/scene/scene-viewer-props'
import { useErrorReport } from '../../lib/observability/use-error-report'
import { ClientVectrealViewer } from '../viewer/client-vectreal-viewer'

import type { EmbedHotspotPresentation } from '../../lib/domain/embed/embed-presentation'
import type { EmbedViewerTheme } from '../../lib/domain/embed/embed-viewer-theme'
import type { EnvironmentProps } from '@vctrl/core'
import type { ModelFile, ServerSceneData } from '@vctrl/hooks/use-load-model'
import type {
	VectrealViewerProps,
	ViewerInteractionEvent,
	ViewerLoadingThumbnail
} from '@vctrl/viewer'
import type { ReactNode } from 'react'

/* On demand: it needs three.js, which no embed's first load carries. */
const loadPictureOffset = () => import('./picture-offset')
const PictureOffset = lazy(loadPictureOffset)

export interface SceneEmbedViewerProps {
	file: ModelFile | null
	sceneData?: ServerSceneData
	/** Sizing for the wrapper. The viewer always fills it. */
	className?: string
	loadingThumbnail?: ViewerLoadingThumbnail
	/** The model's download and parse while `file` is still on its way. */
	loadProgress?: VectrealViewerProps['loadProgress']
	/** Usually `<SceneEmbedInfoPopover>`; omitted where the surface has its own. */
	popover?: ReactNode
	/**
	 * How the hotspots appear, where the embedding page asked for something
	 * other than the default. Omitted by every surface that is not an embed.
	 */
	hotspotPresentation?: EmbedHotspotPresentation
	/**
	 * False where the embedding page switches cameras itself
	 * (`?cameraControls=0`). Omitted, the viewer's default applies.
	 */
	showCameraControls?: boolean
	/**
	 * False where the embedding page withholds the first-time hint
	 * (`?hint=0`). Omitted, the scene's own setting decides.
	 */
	allowInteractionHint?: boolean
	/**
	 * How far beside the middle to draw the picture, as a share of the width,
	 * where the embedding page asked for it (`?offsetX=`). Zero is the middle.
	 */
	pictureOffset?: number
	/**
	 * The Vectreal mark, when the owning plan has not bought its removal.
	 *
	 * Separate from `popover` because the author controls one and the plan
	 * controls the other; they are composed into the viewer's single overlay
	 * slot here so both are gated on the scene being ready.
	 */
	branding?: ReactNode
	/**
	 * Color scheme for the viewer's own chrome.
	 *
	 * Required, and deliberately without a default. This component renders
	 * inside somebody else's page as often as inside ours, and
	 * `ClientVectrealViewer` defaults to `dark` - which is how every embed came
	 * to render dark chrome on light hosts, with nothing in the tree recording
	 * that a choice had been made. A default here would only move that silence
	 * one level up: each surface knows what its own background is, so each
	 * surface says so. That holds for the surfaces rendering this component;
	 * the publisher mounts `ClientVectrealViewer` directly and still takes its
	 * `dark` default, which is its own to fix.
	 *
	 * `EmbedViewerTheme` rather than `VectrealViewerProps['theme']`: the
	 * upstream prop is declared optional, so its type includes `undefined` and
	 * a required prop would still accept one - landing straight back on the
	 * wrapper's `dark`.
	 */
	theme: EmbedViewerTheme
	/**
	 * The scene's environment while its data is still loading, from a
	 * manifest the page already has, so the viewer can start on the
	 * environment map alongside the model. `sceneData` wins once it exists.
	 */
	environment?: EnvironmentProps
	/** The surface's own failure state, where the viewer's default does not fit. */
	renderFailure?: VectrealViewerProps['renderFailure']
	onCommandExecutorReady?: VectrealViewerProps['onCommandExecutorReady']
	onInteractionEvent?: VectrealViewerProps['onInteractionEvent']
}

/**
 * A published scene rendered exactly as an embed renders it: no chrome, no
 * editing affordances, every setting read from the scene's own saved data.
 *
 * The dashboard scene page, the internal preview route, and the external embed
 * route all show the same thing, so they all render this. Anything a surface
 * puts *on top* is its own business and stays outside this component.
 */
const SceneEmbedViewer = memo(
	({
		file,
		sceneData,
		className,
		loadingThumbnail,
		loadProgress,
		popover,
		hotspotPresentation,
		showCameraControls,
		allowInteractionHint = true,
		pictureOffset = 0,
		branding,
		theme,
		environment,
		renderFailure,
		onCommandExecutorReady,
		onInteractionEvent
	}: SceneEmbedViewerProps) => {
		// Stored rows predate the current shadow shape, so they go through the same
		// normalization the publisher applies. Without it a scene composed in the
		// publisher and the same scene embedded would light differently.
		const shadowsOptions = useMemo(
			() => normalizeShadowOptions(sceneData?.shadows),
			[sceneData?.shadows]
		)

		// The persisted bake, so a scene renders its stored shadow alongside the
		// model instead of re-baking on load.
		//
		// Validated against the basis it was baked on rather than this model,
		// which is the Draco-compressed GLB on a published scene and can never
		// reproduce the editor model's vertex count. Settings changes still
		// invalidate it.
		const bakedShadow = useMemo(() => {
			const source = resolveBakedShadowSource(shadowsOptions, {
				assetData: sceneData?.assetData,
				assetRefs: sceneData?.assetRefs
			})
			const basis = shadowsOptions.baked?.basis
			return source && basis ? { ...source, basis } : source
		}, [shadowsOptions, sceneData?.assetData, sceneData?.assetRefs])

		// Reported here so every surface showing a scene reports it the same way.
		// The viewer draws its own failure state; the page around it is fine, so
		// this is a fallback rather than a broken page.
		const [renderError, setRenderError] = useState<Error>()
		useErrorReport(renderError, 'client-fallback')
		const handleInteractionEvent = useCallback(
			(event: ViewerInteractionEvent) => {
				if (event.type === 'render_failed') {
					setRenderError(new Error(`Viewer stopped drawing: ${event.reason}`))
				}
				onInteractionEvent?.(event)
			},
			[onInteractionEvent]
		)

		// Alongside the model, so the first picture shown is already in its place.
		useEffect(() => {
			if (pictureOffset) void loadPictureOffset()
		}, [pictureOffset])

		return (
			<div className={cn('relative h-full w-full', className)}>
				<ClientVectrealViewer
					model={file?.model}
					animations={file?.animations}
					{...(sceneData && sceneViewerProps(sceneData))}
					// The surface's own map while no scene has arrived.
					envOptions={sceneData ? sceneData.environment : environment}
					/*
					  `hotspots` comes straight from the scene's own settings, through
					  `sceneViewerProps` above, and never with
					  `showInternalHotspots` or `showHiddenHotspots` beside it.

					  That omission is load-bearing rather than tidy. A draft is served
					  the *unredacted* working manifest on both surfaces that show one -
					  the dashboard's scene detail panel and `/preview` - so hotspots the
					  author marked `internalOnly` genuinely do arrive in this array, and
					  the viewer's own default is the only thing that stops them being
					  drawn. A published scene, on every surface, gets the manifest
					  `redactSettingsForEmbed` has already stripped server-side; these
					  are two independent gates, and this surface must never open either.
					*/
					/*
					  Undefined where the surface passed no presentation, so the
					  viewer's own defaults apply and nothing here has to restate
					  them.
					*/
					hotspotColor={hotspotPresentation?.color}
					showHotspotMarkers={hotspotPresentation?.showMarkers}
					revealHotspotContent={hotspotPresentation?.revealContent}
					showCameraControls={showCameraControls}
					/*
					  The author's, so read here like every other scene setting
					  rather than handed in by each surface: one that forgot would
					  draw a control the author switched off.
					*/
					showSceneViewReturn={shouldShowSceneViewReturn(
						sceneData?.presentation
					)}
					showFullscreenButton={shouldShowFullscreenButton(
						sceneData?.presentation
					)}
					showViewButtons={shouldShowViewButtons(sceneData?.presentation)}
					showInteractionHint={
						allowInteractionHint &&
						shouldShowInteractionHint(sceneData?.presentation)
					}
					unloadWhenOffscreen={shouldUnloadWhenOffscreen(
						sceneData?.presentation
					)}
					locale={sceneData?.presentation?.locale}
					materialVariant={sceneData?.presentation?.materialVariant}
					showMaterialVariantPicker={shouldShowMaterialVariantPicker(
						sceneData?.presentation
					)}
					label={resolveSceneAltText(sceneData?.presentation, sceneData?.meta)}
					// Normalized, so a scene saved before a shadow field existed
					// renders the way it was authored.
					shadowsOptions={shadowsOptions}
					bakedShadow={bakedShadow}
					/*
					  Every surface here only shows a scene, and the dashboard and
					  embeds are opened on phones: a scene with no valid stored bake
					  draws a contact shadow there rather than bake live, which a
					  heavy model can take the WebGL context down with.
					*/
					liveShadowBake="within-budget"
					loadingThumbnail={loadingThumbnail}
					loadProgress={loadProgress}
					popover={
						popover || branding ? (
							<>
								{popover}
								{branding}
							</>
						) : undefined
					}
					theme={theme}
					renderFailure={renderFailure}
					onCommandExecutorReady={onCommandExecutorReady}
					onInteractionEvent={handleInteractionEvent}
					/*
					  Mounted while the model is still downloading, so the viewer's
					  code, its WebGL context and the environment map load alongside
					  it. The viewer draws its own loader from `loadProgress`; until
					  its code is here, the same drawing stands in for it.
					*/
					fallback={
						<LoadProgressIndicator
							progress={
								loadProgress ?? (file?.model ? PREPARING_PROGRESS : null)
							}
						/>
					}
				>
					{/* With the model only: the viewer reads children alone as a scene to show. */}
					{pictureOffset !== 0 && file?.model ? (
						<Suspense fallback={null}>
							<PictureOffset offset={pictureOffset} />
						</Suspense>
					) : undefined}
				</ClientVectrealViewer>
			</div>
		)
	}
)

SceneEmbedViewer.displayName = 'SceneEmbedViewer'

export default SceneEmbedViewer
