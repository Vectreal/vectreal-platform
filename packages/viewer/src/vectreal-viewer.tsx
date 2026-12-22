/* vectreal-core | vctrl/viewer
Copyright (C) 2024 Moritz Becker

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>. */

import { Center } from '@react-three/drei'
import {
	resolveEnvironmentFiles,
	resolveLighting,
	resolveNormalizedScale,
	sceneBackdropCss
} from '@vctrl/core'
import {
	AnimationSettings,
	BoundsProps,
	CameraProps,
	ControlsProps,
	EnvironmentProps,
	HotspotDefinition,
	LightingSettings,
	SceneLightRole,
	NormalizationOptions,
	SceneInteractionStart,
	ShadowsProps
} from '@vctrl/core'
import {
	canTurn,
	resolveCameraConstraints,
	resolveCameraMotion,
	resolveHotspotCameraTargets,
	selectCamera,
	type OpeningPose,
	type OrbitAnchor
} from '@vctrl/core/scene-camera'
// import { Perf } from 'r3f-perf'
import {
	lazy,
	memo,
	PropsWithChildren,
	Suspense,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react'
import { AnimationClip, Object3D, type Vector3 } from 'three'

import {
	AnimationControls,
	CameraControls,
	Canvas,
	MaterialVariantPicker,
	Overlay,
	SceneViewReturn
} from './components'
import { CHROME_PLACEMENT } from './components/chrome-classes'
import { cn, withHostClasses } from './components/class-names'
import FullscreenControl from './components/fullscreen-control'
import { describeInteraction } from './components/interaction-help'
import InteractionHint from './components/interaction-hint'
import {
	ProgressLoader,
	ViewerLoadClockContext,
	ViewerLoadProgress
} from './components/load-progress'
import {
	SceneAnimation,
	SceneBounds,
	SceneCamera,
	SceneControls,
	defaultCameraOptions,
	defaultControlsOptions,
	type ViewerView,
	SceneEnvironment,
	resolveHotspotMarkers,
	SceneHotspots,
	SceneLights,
	SceneModel,
	ScenePostProcessing,
	SceneShadows
} from './components/scene'
import { shouldShowCameraControls } from './components/scene/camera-controls-rule'
import { type CameraLimitsFocus } from './components/scene/camera-limits-geometry'
import { type ClipExtentRegistry } from './components/scene/clip-planes'
import { controlsSwitches } from './components/scene/controls-switches'
import EnvironmentPrewarm from './components/scene/environment-prewarm'
import {
	type LightBalloon,
	type LightBalloonTurn
} from './components/scene/light-balloon-drawing'
import {
	type LiveBakeSkipReason,
	type LiveShadowBake
} from './components/scene/live-bake-budget'
import { type LocalLightMove } from './components/scene/local-light-drawing'
import { useModelFrame, type ModelKey } from './components/scene/model-frame'
import { prefersReducedMotion } from './components/scene/reduced-motion'
import SceneDoubleClickFocus from './components/scene/scene-double-click-focus'
import { preloadEnvironmentFiles } from './components/scene/scene-environment'
import SceneKeyboardControls, {
	type ViewerKeyPress
} from './components/scene/scene-keyboard-controls'
import { litLights } from './components/scene/scene-lighting'
import {
	resolveHotspotViewName,
	resolveSceneViewCameras
} from './components/scene/scene-view-return'
import { useShownEnvironment } from './components/scene/use-shown-environment'
import {
	describeViewerKeys,
	resolveViewerKeys
} from './components/scene/viewer-keys'
import {
	TapToActivateButton,
	TapToDeactivateButton,
	tapToActivateWords
} from './components/tap-to-activate'
import { VariantFadeCapture, type VariantFade } from './components/variant-fade'
import { ViewerKeysContext } from './components/viewer-keys-context'
import {
	useResolvedViewerMessages,
	ViewerMessagesContext
} from './components/viewer-messages'
import { useAnimationRuntime } from './hooks/use-animation-runtime'
import { type ContextLossEvent } from './hooks/use-context-loss-recovery'
import { useHeldExecutor } from './hooks/use-held-executor'
import { pointerInput, useInteractionHint } from './hooks/use-interaction-hint'
import { useLoadEvents, useViewerLoadProgress } from './hooks/use-load-progress'
import { useMaterialVariants } from './hooks/use-material-variants'
import { useSceneViewReturn } from './hooks/use-scene-view-return'
import { useSrcModel } from './hooks/use-src-model'
import { useVariantSwatches } from './hooks/use-variant-swatches'
import { useViewerColorScheme } from './hooks/use-viewer-color-scheme'
import { useViewerLoading } from './hooks/use-viewer-loading'

import type { HotspotPositionSetter } from './components/scene'
import type { CameraGizmos } from './components/scene/camera-gizmos'
import type { ModelCamera } from './components/scene/model-cameras'
import type { ViewerTheme } from './hooks/use-viewer-color-scheme'
import type { SrcLoadOptions, SrcModel } from './load-src'
import type { ViewerMessages } from './locales/en'
import type {
	BakedShadow,
	SceneCameraSnapshot,
	SceneCameraSnapshotCapture,
	SceneCameraSnapshotRestore,
	SceneScreenshotCapture,
	ScreenAnchorTracker,
	ShadowBakeCapture,
	ViewerCommand,
	ViewerHostExecutor,
	ViewerInteractionEvent,
	ViewerLoadingThumbnail
} from './types/viewer-types'
import type { LoadProgress } from '@vctrl/core'

export type {
	BakedShadow,
	SceneCameraSnapshot,
	SceneCameraSnapshotCapture,
	SceneCameraSnapshotRestore,
	SceneScreenshotCapture,
	SceneScreenshotOptions,
	ScreenAnchor,
	ScreenAnchorTarget,
	ScreenAnchorTracker,
	ShadowBakeCapture,
	ShadowBakeResult,
	ViewerCommandExecutor,
	ViewerCommand,
	ViewerHostExecutor,
	ViewerImageSizes,
	ViewerInteractionEvent,
	ViewerLoadingThumbnail
} from './types/viewer-types'

export type { ModelCamera }

export interface VectrealViewerProps extends PropsWithChildren {
	// --- Content ---

	/**
	 * The 3D model to render in the viewer. (three.js `Object3D`)
	 */
	model?: Object3D

	/**
	 * A model file to load from a URL, for a host that has an address rather
	 * than a loaded model: GLB, glTF, STL, FBX or OBJ, fetched and parsed in the
	 * browser. The host has to allow cross-origin reads, and a `.gltf` brings
	 * the files it references on its own origin. Ignored while `model` is set.
	 *
	 * The parsers load on first use, so a page that only passes `model` never
	 * downloads them. A new address loads afresh; new `srcOptions` alone do not.
	 */
	src?: string | URL

	/**
	 * How `src` is fetched and decoded: `init` goes with every request (headers,
	 * `credentials`, a `signal`), and `dracoDecoderPath` / `ktx2TranscoderPath`
	 * say where the decoders for a compressed model are served, `/draco/` and
	 * `/basis/` on the page's origin unless set.
	 */
	srcOptions?: SrcLoadOptions

	/** Called with the model and its animation clips once `src` has loaded. */
	onLoad?: (result: SrcModel) => void

	/** Called when `src` could not be fetched or parsed. */
	onLoadError?: (error: unknown) => void

	/**
	 * Which model `model` renders, when the caller can say so. A new `model`
	 * under the same key is a new rendition of the same model, such as an
	 * optimization pass's output: the camera, the framing and the centering stay
	 * exactly where they are. A new key is a new model and is framed afresh.
	 * Defaults to the object's identity, so every new object counts as a new model.
	 */
	modelKey?: ModelKey

	/**
	 * Draws this object in place of `model` without changing what the scene is
	 * about: `model` stays mounted, hidden, and framing, normalization, shadow
	 * sizing, animation and hotspots keep reading it, so swapping this in and out
	 * leaves all of them as they were. Shadows are cast by what is drawn. Used to
	 * show another rendition of the same model for a moment, such as the
	 * original beside an optimized result. The displayed object is not animated:
	 * playback stays bound to `model`.
	 */
	displayedModel?: Object3D

	/**
	 * Animation clips belonging to `model`, as parsed from the same glTF.
	 * Without these no animation runtime is mounted.
	 */
	animations?: AnimationClip[]
	/**
	 * Called once per model with the cameras its glTF carries, each in the
	 * scene's space (after the viewer centers the model), aimed at the model's
	 * center, with its field of view in degrees. An animated or orthographic
	 * camera comes back skipped, with the reason. A host can offer them as the
	 * scene's own cameras; the viewer itself keeps its framing.
	 */
	onModelCameras?: (cameras: ModelCamera[]) => void

	/**
	 * Playback configuration for `animations`.
	 * Absent, or `enabled: false`, leaves the model on its rest pose.
	 */
	animationOptions?: AnimationSettings

	/**
	 * The KHR_materials_variants variant `model` shows, by name. Absent, null
	 * or a name the model does not list shows the file's own materials. The
	 * `set_material_variant` command picks another until this changes or a
	 * new model arrives; `material_variant_changed` reports the names.
	 */
	materialVariant?: null | string

	// --- Container & appearance ---

	/**
	 * An optional className to apply to the outermost container of the viewer.
	 */
	className?: string

	/**
	 * What the scene shows, in a sentence: the viewer's accessible name, which
	 * a screen reader announces as a 3D viewer along with the keys it takes.
	 */
	label?: string

	/**
	 * Theme for the viewer.
	 * - 'light': Force light theme
	 * - 'dark': Force dark theme
	 * - 'system': Use system preference (default)
	 */
	theme?: ViewerTheme

	// --- Performance ---

	/**
	 * Whether to render the canvas only when visible in viewport.
	 * Improves performance by not rendering off-screen scenes.
	 * Default: true
	 */
	enableViewportRendering?: boolean

	/**
	 * With viewport rendering, whether the viewer frees its WebGL context while
	 * out of view. On (the default), it unmounts the canvas and shows its last
	 * frame on return until it draws again; off keeps the scene in memory and
	 * only stops drawing, so it is back at once.
	 */
	unloadWhenOffscreen?: boolean

	/**
	 * Whether the viewer renders through its composer: ambient occlusion, and
	 * supersampling that converges while the camera is still, after which a
	 * still viewer draws nothing until something changes. Disable it to render
	 * the scene directly with hardware MSAA, for instance when `children` bring
	 * their own `EffectComposer`. Whether the canvas itself is multisampled is
	 * fixed when it is created, from this prop's value at that time.
	 * Default: true
	 */
	enablePostProcessing?: boolean

	// --- Scene configuration ---

	/**
	 * Options for the scene bounds.
	 */
	boundsOptions?: BoundsProps

	/**
	 * Options for the scene cameras.
	 */
	cameraOptions?: CameraProps

	/**
	 * Options for the OrbitControls.
	 */
	controlsOptions?: ControlsProps

	/**
	 * The controls a visitor gets, for a host whose own `controlsOptions` are
	 * not theirs (an editor that moves freely). Captures, such as thumbnails
	 * and opening views, clamp to these so the image is the view a visitor
	 * opens on. Defaults to `controlsOptions`.
	 */
	captureControlsOptions?: ControlsProps

	/**
	 * The host's own editing view: each camera's own limits do not apply, and
	 * the orbit point is free to leave the model. `controlsOptions` still
	 * applies, so an editor sets its own. Off by default: what a visitor gets.
	 */
	freeCamera?: boolean

	/**
	 * The host's view has moved off the active camera, as an editor's does
	 * when its author orbits away to look at that camera. An edit to the
	 * camera then redraws it (`shownCameraId`) and leaves the view where it
	 * is, instead of putting the view back on it. Off by default.
	 */
	viewMoved?: boolean

	/**
	 * The camera limit a host is setting: the viewer draws what that control
	 * governs around the camera, and a ghost camera at a limit being dragged.
	 * A host's editing aid, never drawn in a capture; leave it unset for
	 * visitors.
	 */
	cameraLimitsFocus?: CameraLimitsFocus | null

	/**
	 * A camera a host shows in the scene: the line to the point it looks at
	 * and that point, as the viewer poses it on this viewport, its field of
	 * view the shape of its small drawing (`cameraGizmos`). A host's editing
	 * aid, never drawn in a capture; leave it unset for visitors.
	 */
	shownCameraId?: string | null

	/**
	 * The shown camera's property the host is changing right now, from a
	 * control of its own: `'fov'` draws the edges of its view whole, out to
	 * the point it looks at, until it is unset again.
	 */
	activeCameraProperty?: 'fov' | null

	/**
	 * The cameras a host draws small in the scene, each where the viewer
	 * would put it on this viewport, and the selected one larger. A host's
	 * editing aid, never drawn in a capture; leave it unset for visitors.
	 */
	cameraGizmos?: CameraGizmos | null

	/** A click on a camera's small drawing that is not the selected one. */
	onCameraSelect?: (cameraId: string) => void

	/**
	 * Gives the shown camera handles (its body, the orbit ring, a distance
	 * dot) and reports each drag move: where the camera now stands around the
	 * point it looks at, in the distance it is stored at, before this
	 * viewport's fit. Only a camera with a target of its own, or its
	 * hotspot's, gets handles. The viewer moves nothing itself: store the
	 * camera back, and the drawing follows.
	 */
	onShownCameraOrbit?: (cameraId: string, anchor: OrbitAnchor) => void

	/**
	 * With `onShownCameraOrbit`, gives the shown camera a handle at the point
	 * it looks at, dragged over the model's surface or, off it, across the
	 * level plane through that point. Reports each move: the new point, in
	 * world space. Store it back with the camera moved along, keeping its
	 * angles and distance, and the drawing follows.
	 */
	onShownCameraAim?: (
		cameraId: string,
		target: [number, number, number]
	) => void

	/**
	 * A local light (`lighting.localLights`) a host has open: a square chip
	 * where it stands, dragged across the floor at its height, a drop line to
	 * the ground, a Height grip under the chip, a Spot's aim point, and a
	 * Reach dot on the ring where its light fades out. A host's editing aid,
	 * never drawn in a capture; leave it unset for visitors. Needs
	 * `onShownLocalLightMove`.
	 */
	shownLocalLightId?: string | null

	/**
	 * Draws every local light's chip and drop line, not only the open one's,
	 * so each can be seen and slid where it is. Needs `onShownLocalLightMove`.
	 */
	sceneLightsShown?: boolean

	/**
	 * Reports each drag move of a local light's handles, in the values the
	 * scene stores. The viewer moves nothing itself: store the light back,
	 * and the drawing follows.
	 */
	onShownLocalLightMove?: (lightId: string, move: LocalLightMove) => void

	/** Told when a local light's chip is pressed, to open that light. */
	onSceneLightOpen?: (lightId: string) => void

	/**
	 * The light balloon a host draws over the model while it edits the
	 * lighting: a half sphere the studio lights sit on, with a knob each and
	 * two Turn grips. A host's editing aid, never drawn in a capture; leave
	 * it unset for visitors. Needs `onBalloonLightTurn`, `onBalloonLightOpen`
	 * and `onBalloonTurn`.
	 */
	lightBalloon?: LightBalloon | null

	/**
	 * Reports each drag move of a studio light's knob: its new angles,
	 * before the environment's turn, as `lighting.lights` stores them.
	 */
	onBalloonLightTurn?: (role: SceneLightRole, turn: LightBalloonTurn) => void

	/** Told when a studio light's knob is pressed, to open that light. */
	onBalloonLightOpen?: (role: SceneLightRole) => void

	/**
	 * Reports each drag move of a Turn grip: the environment's new turn in
	 * degrees (`lighting.environment.rotation`), which turns every light.
	 */
	onBalloonTurn?: (rotation: number) => void

	/**
	 * How the scene is lit: an environment map and up to three studio lights,
	 * from which every shadow follows. Wins over `envOptions` and
	 * `shadowsOptions`; see `LightingSettings` in `@vctrl/core`.
	 */
	lighting?: LightingSettings

	/**
	 * The environment as scenes stored it before `lighting`. Read, with
	 * `shadowsOptions`, through `resolveLighting` when `lighting` is absent.
	 * `files` still names a custom map in either case.
	 *
	 * @deprecated Pass `lighting`; `files` stays supported here.
	 */
	envOptions?: EnvironmentProps

	/**
	 * Shadows as scenes stored them before `lighting`. Their light becomes the
	 * scene's key light, which now lights the model too.
	 *
	 * @deprecated Pass `lighting`.
	 */
	shadowsOptions?: ShadowsProps

	/**
	 * Options for runtime model size normalization.
	 * Clamps the model's bounding-box diagonal to [minSize, maxSize].
	 * Does not modify the underlying model data.
	 */
	normalizationOptions?: NormalizationOptions

	/**
	 * Point-of-interest hotspots to draw over the model, straight from
	 * `SceneSettings.hotspots`.
	 *
	 * Drawn in navigation-sequence order, and a sequenced hotspot carries its
	 * step number. A hotspot the author hid (`visible: false`) is never drawn,
	 * and neither is one marked `internalOnly` unless `showInternalHotspots`
	 * says this is an editing surface. Clicking a hotspot that names a
	 * `linkedCameraId` activates that camera.
	 */
	hotspots?: HotspotDefinition[]

	/**
	 * Overrides the hotspot marker fill. Any CSS colour.
	 *
	 * The default is a neutral white disc with dark ink, deliberately not the
	 * Vectreal accent: a marker sits on top of somebody's product, and a
	 * saturated one competes with the thing the scene exists to show. Pass a
	 * colour where the hotspots are meant to carry a brand rather than get out
	 * of the way.
	 *
	 * The ink stays dark whatever you pass, so a dark or saturated fill needs
	 * `--vctrl-hotspot-ink` overridden on the viewer container to keep the step
	 * numeral readable: white on `#18181b` navy is 1.8:1, against 18:1 for the
	 * default pale fill.
	 */
	hotspotColor?: string
	/**
	 * Whether the hotspot markers are drawn at all. Default true.
	 *
	 * For a host page that navigates the scene itself, from the hotspots the
	 * embed handshake reports. The hotspots stay resolved either way, so
	 * `focus_hotspot` still flies a camera by id with nothing drawn on the
	 * model - which is the combination that host needs, and which suppressing
	 * them by passing no `hotspots` would not give.
	 */
	showHotspotMarkers?: boolean
	/**
	 * Whether a marker opens a card of its own. Default true.
	 *
	 * False still activates: the camera flies and `hotspot_activated` is
	 * emitted, so a host drawing its own panel gets the event without the viewer
	 * drawing a second copy of the same text over the model.
	 */
	revealHotspotContent?: boolean
	/**
	 * Whether the viewer draws its way back from a hotspot's camera. Default true.
	 *
	 * While the view stands at a camera a hotspot flew it to, a "Back to scene
	 * view" control is drawn, and Escape inside the viewer does the same: both
	 * return to the scene camera the visitor was on before, or the scene's
	 * default when there was none. Turn it off only where something else
	 * offers the way back - a host's own control can send
	 * `return_to_scene_view`, which works either way.
	 */
	showSceneViewReturn?: boolean
	/**
	 * Whether the viewer draws a button that shows it full screen. Default
	 * false. Drawn only where the browser allows it, so an iframe needs
	 * `allowfullscreen`. Full screen paints the theme's background behind a
	 * scene that has none of its own, rather than the browser's black.
	 */
	showFullscreenButton?: boolean
	/**
	 * Zoom, turn and reset buttons at the right edge, for visitors who cannot
	 * drag or pinch. Default false.
	 */
	showViewButtons?: boolean
	/**
	 * Whether the viewer shows a short line on how to move the scene once it
	 * is ready, worded for touch, mouse or keys and for the controls that are
	 * on, on the lower edge. Default false. Gone on the first interaction and
	 * not before, and shown once per page view. A host can withdraw it at any time with
	 * `set_interaction_hint`.
	 */
	showInteractionHint?: boolean
	/** `once` (default) as above; `whileEnabled`, for a preview: shown while on, again each time it is turned on. */
	interactionHintMode?: 'once' | 'whileEnabled'
	/**
	 * When visitors can start moving the scene. `immediate` (the default) as
	 * it appears; `tap` once they press a "Tap to rotate" button in its middle.
	 * Until then touches, swipes and the wheel go to the page, so it scrolls
	 * and a gallery swipes past the scene, while auto-rotate keeps turning it.
	 * Started, a "Done" button gives the page its scrolling back.
	 *
	 * A host that sends `set_controls_enabled` takes over from the button.
	 *
	 * @deprecated Still supported, with no removal scheduled. Show a
	 * `ViewerPoster` from `@vctrl/viewer/poster` until the visitor asks for the
	 * scene, then mount the viewer: nothing loads or responds before that.
	 */
	interactionStart?: SceneInteractionStart
	/**
	 * The language of the words the viewer shows and announces, as a BCP 47
	 * tag: `de` or `de-AT` loads the German catalog the first time it is
	 * needed, and English shows meanwhile and for a language with no catalog.
	 * Defaults to the browser's language.
	 */
	locale?: string
	/**
	 * Words to show instead of the catalog's, by key: change one wording, or
	 * pass every key of `ViewerMessages` to show a language the viewer has no
	 * catalog for. Keys left out come from the catalog `locale` picked.
	 */
	messages?: Partial<ViewerMessages>
	/**
	 * Whether the viewer draws its own animation playback controls. Default true.
	 *
	 * They appear only when the scene's `animationOptions.showControls` asks for
	 * them; this lets a host that draws its own controls keep them off anyway.
	 * Such a host drives playback with the `set_animation_playing` and
	 * `restart_animation` commands and follows `animation_state_changed`.
	 * The built-in controls are exported as `AnimationControls` for a host that
	 * wants the same look in its own layout.
	 */
	showAnimationControls?: boolean
	/**
	 * Whether the viewer draws its material variant picker, for a model with
	 * two or more variants. Default false. It switches through
	 * `set_material_variant`, so `material_variant_changed` follows it; the
	 * picker is exported as `MaterialVariantPicker` for a host's own layout.
	 */
	showMaterialVariantPicker?: boolean
	/**
	 * Whether the viewer draws its own switcher between the scene cameras.
	 * Default true.
	 *
	 * It appears only when the scene has two or more scene cameras and its
	 * `cameraOptions.showControls` is not false; hotspot cameras never count.
	 * Turn it off where the host offers its own way between cameras, driven by
	 * `activate_camera` and following `camera_changed`. The built-in control is
	 * exported as `CameraControls` for a host that wants the same look in its
	 * own layout.
	 */
	showCameraControls?: boolean

	// --- Editor affordances ---
	// Editing-surface features (e.g. the publisher). Public/embedded viewers omit
	// these. See the package README for the slim-embed surface.

	/**
	 * When true, renders an in-scene draggable handle for aiming a light.
	 * Intended for editing surfaces (e.g. the publisher), not public viewers.
	 *
	 * @deprecated A light aimed on its own leaves the environment's bright
	 * region it was set against. Turn the environment, and every light with
	 * it, through `lighting.environment.rotation` instead. Still supported, with
	 * no removal scheduled.
	 */
	shadowLightEditable?: boolean

	/**
	 * The light the handle aims, when `lighting` has several: the key when
	 * absent. Its drags arrive through `onShadowLightChange`.
	 *
	 * @deprecated With `shadowLightEditable`.
	 */
	editableLightRole?: SceneLightRole

	/**
	 * When true, hotspots marked `internalOnly` are drawn as well. Intended for
	 * the publisher, where those hotspots are authored.
	 *
	 * Public and embedded surfaces leave this off. `internalOnly` is a
	 * visibility contract, and the published payload is already stripped of
	 * these server-side; this is the viewer's own half of it, which matters
	 * because a consumer of this package can hand it any settings object,
	 * including one that never passed through that redaction.
	 * Default: false.
	 */
	showInternalHotspots?: boolean

	/**
	 * When true, hotspots the author hid (`visible: false`) are drawn greyed, so
	 * they can be found and switched back on. Editing surfaces only.
	 *
	 * Changes no step number: a marker a visitor would not see is never numbered
	 * or counted, whichever of these flags drew it. Default: false.
	 */
	showHiddenHotspots?: boolean

	/**
	 * The hotspot to draw as the current one, with a selection ring. Neutral,
	 * never a brand colour - see `styles.css`.
	 */
	selectedHotspotId?: string | null

	/**
	 * Runs when a marker is clicked on a surface that selects rather than
	 * navigates. Passing it is what makes selection possible at all, and a marker
	 * that could do either selects: selecting is local and reversible, while
	 * activating a linked camera throws away the viewpoint the author was working
	 * from. A surface that wants the camera instead simply does not pass this.
	 */
	onHotspotSelect?: (id: string) => void

	/**
	 * The hotspot whose card the surface holds open, or `null` to hold every
	 * card closed. Undefined (the default) leaves the cards to visitors, who
	 * open one by clicking its marker.
	 *
	 * For an editing surface that shows the card while its content is being
	 * written, and closes it when the author moves on, rather than leaving it to
	 * whichever card was last clicked. Switching between held and undefined
	 * forgets the visitor's last card. While held, a click or Escape does not
	 * open or close a card, and `revealHotspotContent={false}` still draws none.
	 */
	revealedHotspotId?: string | null

	/**
	 * Hands back a setter that moves a marker without moving the hotspot, or
	 * `null` on teardown - the same shape as `onCommandExecutorReady` and the
	 * capture callbacks beside it.
	 *
	 * A setter rather than a viewer command because a drag emits a position every
	 * frame and none of them may reach React: the command bus routes through
	 * state, so a `set_hotspot_position` command would re-render every marker
	 * sixty times a second, which is the whole cost this exists to avoid.
	 */
	onHotspotPositionSetterReady?: (setter: null | HotspotPositionSetter) => void

	/**
	 * When true, the accumulative shadow bakes in a single pass on mount instead of
	 * fading in across frames, so it is present immediately when a scene opens.
	 * Intended for read-only/preview surfaces; the editor leaves this off to keep
	 * the smooth temporal fade-in while tweaking. Default: false.
	 */
	staticShadowBake?: boolean

	/**
	 * A persisted accumulative-shadow bake. When present and still valid for the
	 * current shadow settings + model, the viewer renders the stored texture and
	 * skips re-baking entirely (no recomputation on load).
	 */
	bakedShadow?: BakedShadow

	/**
	 * Who may bake the ground shadow live where no valid stored bake exists:
	 * `always`, or `within-budget`, which draws a contact shadow instead on a
	 * phone or tablet, or when one bake frame would issue more than
	 * `LIVE_BAKE_DRAW_BUDGET` draw calls, and emits `shadow_bake_skipped`. For
	 * surfaces that only show scenes. Default: `always`.
	 */
	liveShadowBake?: LiveShadowBake

	/**
	 * Receives a function that captures the settled shadow bake as a density PNG,
	 * for persistence. Intended for editing surfaces that save scenes.
	 */
	onShadowBakeReady?: (capture: ShadowBakeCapture | null) => void

	/**
	 * Called with a new shadow light position (model-size units) when the in-scene
	 * handle is dragged. Only its direction is meaningful: the handle is drawn
	 * at a fixed distance, while the stored distance sets the light's size.
	 * Store it back with `aimLegacyLight` from `@vctrl/core`, which keeps the
	 * stored distance.
	 *
	 * @deprecated With `shadowLightEditable`.
	 */
	onShadowLightChange?: (position: [number, number, number]) => void

	// --- Slots ---

	/**
	 * Slot for the info popover component.
	 */
	popover?: React.ReactNode

	/**
	 * Drawn while the scene loads. A node, or a function of where the load is
	 * (see `loadProgress`), so a host can draw its own progress. Defaults to
	 * the viewer's progress ring with the phase and its numbers; `null` draws
	 * nothing.
	 */
	loader?:
		React.ReactNode | ((progress: LoadProgress | null) => React.ReactNode)

	/**
	 * Where the host's own load of `model` is, while it has none to pass yet:
	 * the download's bytes and the parse's files, as `useLoadModel` reports
	 * them. The loader and the `load_progress` event show it until the model
	 * arrives, then the viewer's own `preparing`. Ignored for `src`, which the
	 * viewer measures itself.
	 */
	loadProgress?: LoadProgress | null

	/**
	 * Shown in place of `loader` when `src` could not be loaded. Defaults to a
	 * one-line message; `null` shows nothing, for a host reporting the failure
	 * itself through `onLoadError`.
	 */
	errorFallback?: React.ReactNode

	/**
	 * Drawn in place of the canvas when the browser took the WebGL context away
	 * and the viewer gave up waiting for it (see `render_failed`). Receives a
	 * `retry` that mounts a fresh canvas. Defaults to a one-line message with a
	 * "Try again" button.
	 */
	renderFailure?: (retry: () => void) => React.ReactNode

	/**
	 * Optional thumbnail rendered as a blurred backdrop under the loader.
	 */
	loadingThumbnail?: ViewerLoadingThumbnail

	// --- Callbacks & events ---

	/**
	 * Callback function to handle screenshot generation (accept data URL via param).
	 */
	onScreenshot?: (dataUrl: string) => void

	/**
	 * Callback that receives a capture function capable of producing scene screenshots on demand.
	 */
	onScreenshotCaptureReady?: (capture: null | SceneScreenshotCapture) => void

	/**
	 * Callback that receives a function for capturing the current camera pose.
	 */
	onCameraSnapshotCaptureReady?: (
		capture: null | SceneCameraSnapshotCapture
	) => void

	/**
	 * Callback that receives a function for putting the view back on a pose the
	 * snapshot capture read, for a host that steps away from a free view (an
	 * editor's preview) and returns to it.
	 */
	onCameraSnapshotRestoreReady?: (
		restore: null | SceneCameraSnapshotRestore
	) => void

	/**
	 * Callback that receives a function framing the view on a camera, for an
	 * editor's "Show": the camera's body becomes the orbit point, with the
	 * flight a double-click focus makes, and the view keeps its distance,
	 * direction and lens. It names no camera, so the camera in view is
	 * unchanged. Returns whether it framed one: a camera that is not there,
	 * or has no pose of its own, is not.
	 */
	onCameraShowReady?: (show: null | ((cameraId: string) => boolean)) => void

	/**
	 * Receives a tracker that follows a node of the model, or a point in its
	 * coordinates, on screen: where it is in the viewer and whether the model
	 * hides it, each frame, for an overlay a host draws over the scene. `null`
	 * on teardown, the same shape as `onCommandExecutorReady`. Read when the
	 * tracker is handed over and taken back, so an inline function is fine.
	 *
	 * A tracker rather than an event because a position changes every frame of
	 * an orbit, and events go through React state; a listener hears it from
	 * the frame loop, as `onHotspotPositionSetterReady`'s setter writes into it.
	 */
	onScreenAnchorTrackerReady?: (tracker: null | ScreenAnchorTracker) => void

	/**
	 * Callback invoked when the viewer emits runtime interaction events.
	 */
	onInteractionEvent?: (event: ViewerInteractionEvent) => void

	/**
	 * Lets a click or tap on a part of the model emit `node_picked`. Off by
	 * default: the first press then loads the raycast and builds the model's
	 * bounds trees, which a viewer nobody picks in should not pay for.
	 */
	enablePicking?: boolean

	/**
	 * Called as the orbit camera moves, with where it looks from in the lights'
	 * terms: `azimuth` in degrees around the vertical axis (0 from +Z, 90 from
	 * +X) and `elevation` above the horizon. Turns under half a degree are not
	 * reported. Pass a stable function.
	 */
	onViewChange?: (view: ViewerView) => void

	/**
	 * Callback that receives a command executor for imperative viewer actions.
	 */
	onCommandExecutorReady?: (executor: null | ViewerHostExecutor) => void

	/**
	 * Called with the raw (pre-normalization) bounding-box diagonal whenever the loaded model changes.
	 */
	onRawDiagonalComputed?: (diagonal: number) => void
}

/**
 * A React component for rendering 3D models.
 *
 * This component is designed to be easily extensible and customizable. It uses the
 * `@react-three/drei` library to render the 3D scene.
 *
 * The component will render any provided children inside the canvas.
 *
 * See [The official docs]({@link https://vectreal.com/docs}) or the [vctrl/viewer README]({@link https://github.com/vectreal/vectreal-platform/blob/main/packages/viewer/README.md}) for more information.
 *
 * @example
 * import { VectrealViewer } from '@vctrl/viewer';
 *
 * const MyComponent = () => {
 *   return (
 *     <VectrealViewer
 *       model={model}
 *       controlsOptions={{ maxPolarAngle: Math.PI / 2 }}
 *     />
 *   );
 * };
 */
/** The viewer's own loader: where the load is, in the viewer's language. */
/*
  The host's editing aid, in a chunk of its own: only a host that passes
  `cameraLimitsFocus` loads it, so no visitor's page carries it.
*/
const CameraLimitsDrawing = lazy(() =>
	import('./components/scene/camera-limits-drawing').then((module) => ({
		default: module.CameraLimitsDrawing
	}))
)
// A chunk of its own: only a host that passes `cameraGizmos` loads it.
const CameraGizmoDrawing = lazy(() =>
	import('./components/scene/camera-gizmos').then((module) => ({
		default: module.CameraGizmoDrawing
	}))
)
// The same chunk: `shownCameraId` is the same host's aid.
const ShownCameraDrawing = lazy(() =>
	import('./components/scene/camera-limits-drawing').then((module) => ({
		default: module.ShownCameraDrawing
	}))
)
// The same host's aid again, for `lightBalloon`.
const LightBalloonDrawing = lazy(() =>
	import('./components/scene/light-balloon-drawing').then((module) => ({
		default: module.LightBalloonDrawing
	}))
)
// The same host's aid again, for `shownLocalLightId` and `sceneLightsShown`.
const SceneLightsDrawing = lazy(() =>
	import('./components/scene/local-light-drawing').then((module) => ({
		default: module.SceneLightsDrawing
	}))
)

/*
  The first-time hand, in a chunk of its own: the line shows first, and the
  hand only plays a moment later, so the embed's first paint carries neither.
  Mounted once the line is up, which loads the chunk before the hand is due.
*/
const InteractionDemo = lazy(
	() => import('./components/scene/interaction-demo')
)
const InteractionHand = lazy(() =>
	import('./components/scene/interaction-demo').then((module) => ({
		default: module.InteractionHand
	}))
)

/*
  Picking, in a chunk of its own: only a host that passes `enablePicking`
  loads it, and an embed never does.
*/
const ScenePick = lazy(() => import('./components/scene/scene-pick'))
// The same for `onScreenAnchorTrackerReady`.
const SceneScreenAnchors = lazy(
	() => import('./components/scene/scene-screen-anchors')
)

// The view buttons, in a chunk only a scene that shows them loads.
const ViewControls = lazy(() => import('./components/view-controls'))

const defaultLoader = (progress: LoadProgress | null) => (
	<ViewerLoadProgress progress={progress} />
)

const ViewerScene = memo(({ model, ...props }: SceneProps) => {
	const {
		// Content
		children,
		modelKey,
		displayedModel,
		animations,
		animationOptions,
		materialVariant,
		// Container & appearance
		className,
		label,
		theme = 'system',
		// Performance
		enableViewportRendering = true,
		unloadWhenOffscreen = true,
		enablePostProcessing = true,
		// Scene configuration
		boundsOptions,
		cameraOptions,
		controlsOptions,
		captureControlsOptions,
		freeCamera = false,
		viewMoved = false,
		cameraLimitsFocus = null,
		shownCameraId = null,
		activeCameraProperty = null,
		onShownCameraOrbit,
		onShownCameraAim,
		cameraGizmos = null,
		onCameraSelect,
		shownLocalLightId = null,
		sceneLightsShown = false,
		onShownLocalLightMove,
		onSceneLightOpen,
		lightBalloon = null,
		onBalloonLightTurn,
		onBalloonLightOpen,
		onBalloonTurn,
		lighting,
		envOptions,
		shadowsOptions,
		normalizationOptions,
		hotspots,
		hotspotColor,
		showHotspotMarkers,
		revealHotspotContent,
		showSceneViewReturn = true,
		showFullscreenButton = false,
		showViewButtons = false,
		showInteractionHint = false,
		interactionHintMode = 'once',
		interactionStart = 'immediate',
		locale,
		messages: messageOverrides,
		showAnimationControls = true,
		showMaterialVariantPicker = false,
		showCameraControls = true,
		// Editor affordances
		shadowLightEditable,
		editableLightRole,
		showInternalHotspots = false,
		showHiddenHotspots = false,
		selectedHotspotId = null,
		onHotspotSelect,
		revealedHotspotId,
		onHotspotPositionSetterReady,
		staticShadowBake = false,
		bakedShadow,
		liveShadowBake,
		onShadowBakeReady,
		onShadowLightChange,
		// Slots
		popover,
		loadingThumbnail,
		loader: loaderSlot = defaultLoader,
		loadProgress,
		renderFailure,
		// Callbacks & events
		onScreenshot,
		onScreenshotCaptureReady,
		onCameraSnapshotCaptureReady,
		onCameraSnapshotRestoreReady,
		onCameraShowReady,
		onScreenAnchorTrackerReady,
		onInteractionEvent,
		enablePicking = false,
		onCommandExecutorReady,
		onRawDiagonalComputed,
		onModelCameras,
		onViewChange
	} = props

	const hasContent = !!(model || children)

	// One answer to how the scene is lit, for scenes saved either way.
	const resolvedLighting = useMemo(
		() =>
			lighting
				? resolveLighting({ lighting })
				: resolveLighting({ environment: envOptions, shadows: shadowsOptions }),
		[lighting, envOptions, shadowsOptions]
	)
	const { environment, background, occlusion } = resolvedLighting
	const sceneFiles =
		envOptions?.files ??
		resolveEnvironmentFiles({
			preset: environment.map,
			environmentResolution: environment.resolution,
			environmentQuality: environment.quality
		})
	const sceneFilesKey = String(sceneFiles)
	// Prefetched as soon as a surface says which environment it wants, which
	// can be long before there is content to light: the map is otherwise only
	// requested once the model has loaded and the scene mounts. A surface that
	// has not decided yet prefetches nothing rather than the default.
	const environmentFiles = lighting || envOptions ? sceneFiles : null
	const environmentFilesKey = environmentFiles && sceneFilesKey
	// The map the scene is lit by, which waits for the map asked for to load.
	const {
		shown: shownEnvironment,
		settle: settleEnvironment,
		failed: environmentFailed,
		loaded: environmentLoaded
	} = useShownEnvironment(
		{ files: sceneFiles, map: environment.map },
		environmentFiles !== null
	)
	// Painted by the viewer itself, so every surface shows the same stage
	// rather than whatever its own page happens to be behind the canvas.
	const backdrop =
		background.type === 'color' || background.type === 'gradient'
			? background
			: null
	useEffect(() => {
		if (environmentFiles) preloadEnvironmentFiles(environmentFiles)
		// Keyed on the file list's value: the array is rebuilt on every render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [environmentFilesKey])

	// Bounds-based camera framing is the fallback for scenes without saved camera positions.
	// Explicit boundsOptions.enable overrides this inference.
	const boundsEnabled =
		boundsOptions?.enable !== undefined
			? boundsOptions.enable
			: !cameraOptions?.cameras?.some((c) => c.position != null)
	const [isInitialFramingComplete, setIsInitialFramingComplete] =
		useState(false)
	// Latched on the first compile: a later model swap keeps the previous frame
	// up while it compiles, and must not bring the loader back.
	const [areShadersReady, setAreShadersReady] = useState(false)
	// Whether the ground's shadow is drawn in its final look. A stored bake's
	// image, a live bake's frames and the contact shadow's first capture all
	// land after framing, and each was a shadow popping in under a scene
	// already shown. Followed live, so a drawing replaced before the reveal (a
	// stored image that failed, a model swapped mid-load) is waited for too;
	// `useViewerLoading` stops listening once the scene is shown.
	const [isGroundReady, setIsGroundReady] = useState(false)
	const [controlsEnabledOverride, setControlsEnabledOverride] = useState<
		null | boolean
	>(null)
	const [autoRotateOverride, setAutoRotateOverride] = useState<{
		enabled: boolean
		speed?: number
	} | null>(null)
	const [interactionHintOverride, setInteractionHintOverride] = useState<
		null | boolean
	>(null)
	const [tapStarted, setTapStarted] = useState(false)
	const [controlsOptionsOverride, setControlsOptionsOverride] = useState<{
		zoom?: boolean
		pan?: boolean
	} | null>(null)
	/*
	  A host's `set_transition`. A ref, written the moment the command lands:
	  state reaches the camera only on the next render, and an `activate_camera`
	  sent straight after it runs before that render would. Held here rather
	  than in the camera layer because the canvas unmounts while the viewer is
	  out of view, and the override has to outlive it.
	*/
	const transitionOverride = useRef<CameraProps['sceneTransition'] | null>(null)
	/*
	  Where the scene opened. SceneCamera records it once framing completes and
	  stands a camera with no pose of its own there; the capture reads the same
	  ref, so a screenshot from that camera shows what the viewer shows.
	*/
	const openingPose = useRef<OpeningPose | null>(null)
	/*
	  Resets SceneCamera's viewport fit to a bounds fit. SceneCamera fills it;
	  SceneModel calls it before its own refit, which frames the model for this
	  viewport whatever camera was in view.
	*/
	const resetCameraFraming = useRef<(() => void) | null>(null)
	/*
	  Filled by `SceneCamera` with a read of the view on screen as a camera
	  stores it, for `SceneModel`'s viewport capture: the image a "set as
	  opening view" saves then renders the pose it saves with it.
	*/
	const storedView = useRef<(() => SceneCameraSnapshot) | null>(null)
	/* Filled by `SceneCamera` with a move of the orbit point, for double-click. */
	const focusRequest = useRef<((point: Vector3) => void) | null>(null)
	/* Filled by the composer with a restart of its convergence, for `redraw`. */
	const redrawRequest = useRef<(() => void) | null>(null)
	// What a double-click can focus on: the model on screen. Content passed as
	// children is the host's own, and is never focused.
	const shownModel = displayedModel ?? model
	const focusOnPoint = useCallback(
		(point: Vector3) => focusRequest.current?.(point),
		[]
	)
	const cameraLayer = useHeldExecutor()
	const hotspotLayer = useHeldExecutor()
	// The markers this surface draws, by the same rule `SceneHotspots` draws
	// them, so a hidden or internal hotspot's camera is never a hotspot view,
	// and a hidden or internal hotspot's clip never mounts the animation runtime.
	const messages = useResolvedViewerMessages(locale, messageOverrides)
	const hotspotMarkers = useMemo(
		() =>
			resolveHotspotMarkers(hotspots, {
				includeInternal: showInternalHotspots,
				includeHidden: showHiddenHotspots,
				messages
			}),
		[hotspots, showInternalHotspots, showHiddenHotspots, messages]
	)

	const animation = useAnimationRuntime({
		animations,
		options: animationOptions,
		hasContent,
		linksHotspotClips: hotspotMarkers.some(
			(marker) => marker.linkedAnimationClipId !== null
		),
		allowControls: showAnimationControls,
		onInteractionEvent
	})

	useEffect(() => {
		if (!hasContent) {
			setIsInitialFramingComplete(false)
			setAreShadersReady(false)
			setIsGroundReady(false)
			setControlsEnabledOverride(null)
			setAutoRotateOverride(null)
			setControlsOptionsOverride(null)
			setTapStarted(false)
			transitionOverride.current = null
		}
	}, [hasContent])

	const handleInitialFramingComplete = useCallback(() => {
		setIsInitialFramingComplete(true)
	}, [])

	const handleShadersReady = useCallback(() => {
		setAreShadersReady(true)
	}, [])

	const handleGroundReadyChange = useCallback((ready: boolean) => {
		setIsGroundReady(ready)
	}, [])

	const { forwardCommand: forwardAnimationCommand } = animation

	const redrawScene = useCallback(() => redrawRequest.current?.(), [])
	// Set by the canvas's `VariantFadeCapture`, which lays its copies in `variantFadeHolder`.
	const variantFade = useRef<VariantFade | null>(null)
	const variantFadeHolder = useRef<HTMLDivElement>(null)
	const fadeVariant = useCallback<VariantFade>(
		(show) => (variantFade.current ?? ((now) => now()))(show),
		[]
	)
	const materialVariants = useMaterialVariants({
		model,
		displayedModel,
		variant: materialVariant,
		onInteractionEvent,
		redraw: redrawScene,
		fade: fadeVariant
	})
	const { execute: executeMaterialVariant } = materialVariants
	// Two variants at least: a picker with one segment chooses nothing.
	const showVariantPicker =
		showMaterialVariantPicker && materialVariants.variants.length > 1
	const variantSwatches = useVariantSwatches(
		displayedModel ?? model,
		showVariantPicker
	)
	const selectMaterialVariant = useCallback(
		(variant: string) =>
			executeMaterialVariant({ type: 'set_material_variant', variant }),
		[executeMaterialVariant]
	)

	// Filled in below, once the camera state it reads exists. A ref keeps the
	// command executor's identity independent of every camera change.
	const returnToSceneViewRef = useRef<() => boolean>(() => false)

	const executeViewerCommand = useCallback(
		(command: ViewerCommand) => {
			switch (command.type) {
				case 'activate_camera':
					cameraLayer.execute(command)
					break
				case 'focus_hotspot':
					hotspotLayer.execute(command)
					break
				case 'return_to_scene_view':
					returnToSceneViewRef.current()
					break
				case 'set_controls_enabled':
					setControlsEnabledOverride(command.enabled)
					break
				case 'set_auto_rotate':
					setAutoRotateOverride({
						enabled: command.enabled,
						speed: command.speed
					})
					break
				case 'set_controls_options':
					setControlsOptionsOverride((prev) => ({ ...prev, ...command }))
					break
				case 'set_interaction_hint':
					setInteractionHintOverride(command.enabled)
					break
				case 'set_transition':
					transitionOverride.current = {
						type: command.transitionType,
						duration: command.duration,
						easing: command.easing
					}
					break
				case 'restart_animation':
				case 'seek_animation_clip':
				case 'set_animation_playing':
					forwardAnimationCommand(command)
					break
				case 'set_material_variant':
					executeMaterialVariant(command)
					break
				default:
					// A command added to the union without a case here fails to compile.
					command satisfies never
			}
		},
		[cameraLayer, executeMaterialVariant, forwardAnimationCommand, hotspotLayer]
	)

	// A hotspot's linked camera goes through the same command path an external
	// `activate_camera` takes, so a hotspot click and a host calling the embed
	// API land on one implementation of "fly to this viewpoint".
	/*
	  A hotspot camera aims at its hotspot unless the author framed it by hand.

	  Applied here rather than baked into the saved settings, so it follows a
	  marker that moves, needs no migration for scenes already saved, and holds on
	  every surface rather than only where the publisher wrote it.
	*/
	/*
	  The model's pre-normalization diagonal, held here so `Center` can be told
	  when to measure again.

	  drei's `Center` reads its children's bounding box in a layout effect whose
	  dependencies do not include `children`, and `cacheKey` defaults to a
	  constant - so without a key it measures once on mount and never again. The
	  normalization scale lives on a group *inside* it, so toggling normalization
	  rescaled the model while the centering offset kept the pre-scale value, and
	  the model was left off-centre.

	  It also silently broke the publisher's hotspot re-anchor, which corrects a
	  marker by the ratio of the two scales. That correction is exact only while
	  the centering offset scales with the model (`c = S . c0`), which is to say
	  only while `Center` re-measures. Keying it here is what makes that true.

	  Measured here rather than taken from `SceneModel`'s callback, which reports
	  from an effect: routing it through state would leave the key one render
	  behind the scale `SceneModel` had already applied, and `bounds.fit()` - a
	  passive effect - would frame the model against the previous centering offset
	  on a model swap.

	  Measured once per model through `useModelFrame`, the same rule `SceneModel`
	  uses with the same key, and that is load-bearing rather than incidental.
	  `Box3.setFromObject` does not walk up to refresh ancestors, so it reads
	  whatever scale the model is already mounted under. Re-measuring when the
	  normalization *options* change would therefore measure an already-scaled
	  model and derive a different scale from the one `SceneModel` holds; so would
	  re-measuring a new rendition of the same model, whose bounds an optimization
	  pass can nudge. One measurement per model removes both.
	*/
	const rawDiagonal = useModelFrame(model, modelKey)?.rawDiagonal ?? 0

	const centerCacheKey = useMemo(
		() => resolveNormalizedScale(rawDiagonal, normalizationOptions),
		[rawDiagonal, normalizationOptions]
	)

	// Primitives as dependencies, so an inline `controlsOptions` does not
	// re-sync the camera layer's limits on every render.
	const orbitDistanceLimits = useMemo(
		() => ({
			minDistance: controlsOptions?.minDistance,
			maxDistance: controlsOptions?.maxDistance
		}),
		[controlsOptions?.minDistance, controlsOptions?.maxDistance]
	)

	const aimedCameras = useMemo(
		() => resolveHotspotCameraTargets(cameraOptions?.cameras, hotspots),
		[cameraOptions?.cameras, hotspots]
	)
	const orbitShownCamera = useMemo(
		() =>
			shownCameraId && onShownCameraOrbit
				? (anchor: OrbitAnchor) => onShownCameraOrbit(shownCameraId, anchor)
				: undefined,
		[onShownCameraOrbit, shownCameraId]
	)
	const aimShownCamera = useMemo(
		() =>
			shownCameraId && onShownCameraAim
				? (target: [number, number, number]) =>
						onShownCameraAim(shownCameraId, target)
				: undefined,
		[onShownCameraAim, shownCameraId]
	)
	// Every local light while the host shows them all, else the open one.
	const drawnLocalLights = useMemo(
		() =>
			sceneLightsShown
				? resolvedLighting.localLights
				: resolvedLighting.localLights.filter(
						(light) => light.id === shownLocalLightId
					),
		[resolvedLighting.localLights, sceneLightsShown, shownLocalLightId]
	)
	/*
	  The limits a camera holds a visitor to: its own, or the scene-wide
	  controls for a camera saved before cameras had limits, with the viewer's
	  default vertical limit under them. Primitives as dependencies, as above.
	*/
	const sceneLimits = useMemo(
		() => ({
			enableZoom: controlsOptions?.enableZoom,
			enablePan: controlsOptions?.enablePan,
			enableRotate: controlsOptions?.enableRotate,
			minDistance: controlsOptions?.minDistance,
			maxDistance: controlsOptions?.maxDistance,
			minPolarAngle: controlsOptions?.minPolarAngle,
			maxPolarAngle:
				controlsOptions?.maxPolarAngle ?? defaultControlsOptions.maxPolarAngle,
			minAzimuthAngle: controlsOptions?.minAzimuthAngle,
			maxAzimuthAngle: controlsOptions?.maxAzimuthAngle
		}),
		[
			controlsOptions?.enableZoom,
			controlsOptions?.enablePan,
			controlsOptions?.enableRotate,
			controlsOptions?.minDistance,
			controlsOptions?.maxDistance,
			controlsOptions?.minPolarAngle,
			controlsOptions?.maxPolarAngle,
			controlsOptions?.minAzimuthAngle,
			controlsOptions?.maxAzimuthAngle
		]
	)
	/*
	  The same for the drawing of a camera's limits, which shows what a
	  visitor gets: the capture's controls, which a host sets to the visitor's
	  while its own editing controls are free.
	*/
	const visitorControls = captureControlsOptions ?? controlsOptions
	const visitorLimits = useMemo(
		() => ({
			enableZoom: visitorControls?.enableZoom,
			enablePan: visitorControls?.enablePan,
			enableRotate: visitorControls?.enableRotate,
			minDistance: visitorControls?.minDistance,
			maxDistance: visitorControls?.maxDistance,
			minPolarAngle: visitorControls?.minPolarAngle,
			maxPolarAngle:
				visitorControls?.maxPolarAngle ?? defaultControlsOptions.maxPolarAngle,
			minAzimuthAngle: visitorControls?.minAzimuthAngle,
			maxAzimuthAngle: visitorControls?.maxAzimuthAngle
		}),
		[visitorControls]
	)
	const constraintsFor = useCallback(
		(cameraId: string) =>
			resolveCameraConstraints(
				freeCamera
					? undefined
					: aimedCameras?.find((camera) => camera.cameraId === cameraId)
							?.constraints,
				sceneLimits
			),
		[aimedCameras, freeCamera, sceneLimits]
	)

	// The capture resolves the same cameras the camera layer flies to, so a
	// hotspot camera with no target of its own is aimed at its hotspot there too.
	const captureCameraOptions = useMemo(
		() => ({ ...cameraOptions, cameras: aimedCameras }),
		[cameraOptions, aimedCameras]
	)

	/**
	 * Which camera the viewer is looking through, so the hotspot that owns it
	 * can draw itself as the one you are standing at.
	 *
	 * Taken from the event the camera layer already emits rather than from
	 * `cameraOptions.activeCameraId`, because that prop is the opening request,
	 * not the running state - a marker click, a host command and an interaction
	 * all move the camera without touching it.
	 */
	const [activeCameraId, setActiveCameraId] = useState<null | string>(null)
	/**
	 * What the camera in view lets a visitor do. The camera layer writes its
	 * angle and distance limits; zoom, pan and rotation are switches the
	 * controls and the keyboard read from here. A camera limited in orbit does
	 * not turn by itself: it would stall against the limit. A host that turns
	 * auto rotate on itself (`set_auto_rotate`) still wins.
	 *
	 * Before the first view is framed, the camera the camera layer opens on
	 * (`selectCamera`), which it holds from the start.
	 */
	const cameraInViewId =
		activeCameraId ??
		// The id the camera layer reads, its default filled in as it fills it.
		selectCamera(
			aimedCameras,
			{ ...defaultCameraOptions, ...cameraOptions }.activeCameraId
		)?.cameraId ??
		''
	const activeConstraints = useMemo(
		() => constraintsFor(cameraInViewId),
		[cameraInViewId, constraintsFor]
	)
	/*
	  Whether the camera in view turns by itself and focuses on a double-click:
	  its own choice, or the scene's. A free camera (the editor) takes only the
	  controls it was given, as it does for limits.
	*/
	const activeMotion = useMemo(
		() =>
			resolveCameraMotion(
				freeCamera
					? undefined
					: aimedCameras?.find((camera) => camera.cameraId === cameraInViewId),
				controlsOptions
			),
		[aimedCameras, controlsOptions, freeCamera, cameraInViewId]
	)

	const activateCamera = useCallback(
		(cameraId: string) =>
			cameraLayer.execute({ type: 'activate_camera', cameraId }),
		[cameraLayer]
	)

	const sceneViewReturn = useSceneViewReturn({
		cameras: cameraOptions?.cameras,
		hotspots,
		markers: hotspotMarkers,
		activeCameraId,
		activateCamera
	})
	const { noteCamera, returnToSceneView } = sceneViewReturn
	returnToSceneViewRef.current = returnToSceneView

	// The views the switcher steps through: scene cameras, never a hotspot's
	// close-up, read by the same rule the way back uses.
	const sceneViewCameras = useMemo(
		() => resolveSceneViewCameras(cameraOptions?.cameras, hotspots ?? []),
		[cameraOptions?.cameras, hotspots]
	)
	const showCameraSwitcher = shouldShowCameraControls({
		sceneViewCount: sceneViewCameras.length,
		authorAllows: cameraOptions?.showControls,
		hostAllows: showCameraControls
	})

	const handleInteractionEvent = useCallback(
		(event: ViewerInteractionEvent) => {
			if (event.type === 'camera_changed') {
				setActiveCameraId(event.cameraId)
				noteCamera(event.cameraId)
			} else if (event.type === 'initial_framing_completed') {
				setActiveCameraId(event.cameraId)
				noteCamera(event.cameraId)
			}
			onInteractionEvent?.(event)
		},
		[noteCamera, onInteractionEvent]
	)

	const handleLiveBakeSkipped = useCallback(
		({
			reason,
			estimatedDraws
		}: {
			reason: LiveBakeSkipReason
			estimatedDraws: number
		}) =>
			handleInteractionEvent({
				type: 'shadow_bake_skipped',
				reason,
				estimatedDraws
			}),
		[handleInteractionEvent]
	)
	const handleEnvironmentLoadFailed = useCallback(
		(files: string[]) => {
			environmentFailed(files)
			handleInteractionEvent({ type: 'environment_load_failed', files })
		},
		[environmentFailed, handleInteractionEvent]
	)
	const handleEnvironmentLoaded = useCallback(
		(files: string[]) => {
			environmentLoaded()
			handleInteractionEvent({ type: 'environment_loaded', files })
		},
		[environmentLoaded, handleInteractionEvent]
	)

	/**
	 * Escape inside the viewer leaves a hotspot's camera, like the control.
	 *
	 * A native listener on the container, so it hears only keys pressed while
	 * focus is inside this viewer and a host page keeps its own Escape. An open
	 * hotspot card claims the key first: its handler stops propagation inside
	 * drei's own React root, below this container, so the first Escape closes
	 * the card and the second leaves the view.
	 */
	const [container, setContainer] = useState<HTMLDivElement | null>(null)

	// What the viewer draws besides the model registers here, and the model's
	// clip planes are fitted to it as well.
	const [clipExtents] = useState<ClipExtentRegistry>(() => new Set())

	useEffect(() => {
		if (!container || !showSceneViewReturn) return

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || event.defaultPrevented) return
			// An open dialog inside the viewer (the info popover) or the open
			// camera list, from its options or its expanded trigger, owns Escape.
			// Their handlers run after this native listener, so they cannot claim
			// the key first.
			if (
				event.target instanceof Element &&
				event.target.closest(
					'[role="dialog"], [role="listbox"], [aria-expanded="true"]'
				)
			) {
				return
			}
			if (returnToSceneViewRef.current()) event.preventDefault()
		}

		container.addEventListener('keydown', handleKeyDown)
		return () => container.removeEventListener('keydown', handleKeyDown)
	}, [container, showSceneViewReturn])

	const switches = useMemo(
		() => controlsSwitches(activeConstraints, controlsOptionsOverride),
		[activeConstraints, controlsOptionsOverride]
	)

	const viewerKeys = useMemo(
		() =>
			resolveViewerKeys(
				{
					// SceneControls spreads the scene's own `enabled` over the
					// override, so it wins there and here alike.
					enabled:
						controlsOptions?.enabled ?? controlsEnabledOverride ?? undefined,
					enableRotate: activeConstraints.rotate,
					enableZoom: switches.zoom,
					enablePan: switches.pan
				},
				{ canReturnHome: activeCameraId !== null }
			),
		[
			controlsEnabledOverride,
			controlsOptions?.enabled,
			activeConstraints,
			switches,
			activeCameraId
		]
	)
	// The key press the view buttons send, filled from inside the canvas.
	const pressViewerKey = useRef<ViewerKeyPress | null>(null)
	const pressViewButton = useCallback(
		(key: string) => pressViewerKey.current?.(key),
		[]
	)
	const returnHome = useCallback(() => {
		if (activeCameraId !== null) activateCamera(activeCameraId)
	}, [activeCameraId, activateCamera])

	/*
	  A scene that waits for a tap holds its controls until the button is
	  pressed. Not where nothing would move anyway, and not once a host sets
	  the controls itself: the scroll tour hands over control on its own.
	*/
	const waitsForTap =
		interactionStart === 'tap' &&
		controlsEnabledOverride === null &&
		(viewerKeys.rotate || viewerKeys.zoom || viewerKeys.pan)
	const inputLocked = waitsForTap && !tapStarted
	const liveKeys = useMemo(
		() =>
			inputLocked
				? { rotate: false, zoom: false, pan: false, home: false }
				: viewerKeys,
		[inputLocked, viewerKeys]
	)
	/*
	  The view buttons offer what a visitor gets at the camera in view: its own
	  limits under the visitor's controls, even on a free editing camera, and
	  turning only where the camera has room to turn.
	*/
	const viewButtonKeys = useMemo(() => {
		const visitor = resolveCameraConstraints(
			aimedCameras?.find((camera) => camera.cameraId === cameraInViewId)
				?.constraints,
			visitorLimits
		)
		return {
			zoom: liveKeys.zoom && visitor.zoom,
			rotate: liveKeys.rotate && canTurn(visitor),
			home: liveKeys.home
		}
	}, [aimedCameras, cameraInViewId, visitorLimits, liveKeys])
	const setTapStartedAndFocus = useCallback(
		(started: boolean) => {
			setTapStarted(started)
			// The button pressed leaves; focus stays in the viewer, where the
			// keys now work, rather than falling to the page.
			container?.focus({ preventScroll: true })
		},
		[container]
	)

	const handleActivateHotspotCamera = useCallback(
		(cameraId: string) => {
			executeViewerCommand({ type: 'activate_camera', cameraId })
		},
		[executeViewerCommand]
	)

	const handlePlayHotspotClip = useCallback(
		(clipId: string) => {
			// Read at the click, like the camera flight reads it: the visitor's
			// setting can change while the page is open.
			forwardAnimationCommand({
				type: 'play_hotspot_clip',
				clipId,
				jumpToEnd: prefersReducedMotion()
			})
		},
		[forwardAnimationCommand]
	)

	const handleHotspotActivated = useCallback(
		(hotspotId: string, cameraId: string | null) => {
			// Through the funnel, not straight out to the prop. Everything the
			// viewer needs to notice about an interaction is noticed in one place -
			// `activeCameraId` is tracked there today - and a second path out
			// would be the shape that reintroduces the split this replaced.
			// Harmless for this event, which carries no camera state; the next
			// event added is the one that would pick the wrong path.
			handleInteractionEvent({
				type: 'hotspot_activated',
				hotspotId,
				cameraId
			})
		},
		[handleInteractionEvent]
	)

	useEffect(() => {
		onCommandExecutorReady?.({
			execute: executeViewerCommand,
			redraw: redrawScene
		})

		return () => {
			onCommandExecutorReady?.(null)
		}
	}, [executeViewerCommand, onCommandExecutorReady, redrawScene])

	// The first frame shown is the scene's final look: framed, its shaders
	// compiled and its ground shadow drawn. Without the composer nothing
	// compiles ahead of the first frame, so there is nothing to wait for there.
	const { loadingState, completeLoadingTransition } = useViewerLoading(
		hasContent,
		isInitialFramingComplete && (areShadersReady || !enablePostProcessing),
		typeof loaderSlot === 'function' || Boolean(loaderSlot),
		!isGroundReady
	)
	/*
	  When the loader last came up, for its delay; see `ViewerLoadClockContext`.
	  Set during render, as derived state, so the loader that mounts in the
	  same render as a new load already reads that load's start.
	*/
	const [loadClock, setLoadClock] = useState(() => ({
		state: loadingState,
		startedAt: Date.now()
	}))
	if (loadClock.state !== loadingState) {
		setLoadClock({
			state: loadingState,
			startedAt: loadingState === 'loading' ? Date.now() : loadClock.startedAt
		})
	}
	const loadStartedAt = loadClock.startedAt

	const loadProgressNow = useViewerLoadProgress({
		hasContent,
		isLoading: loadingState !== 'ready',
		hostProgress: loadProgress
	})
	useLoadEvents({
		progress: loadProgressNow,
		modelIdentity: model ? (modelKey ?? model) : null,
		shown: loadingState === 'ready',
		emit: handleInteractionEvent
	})
	const loader =
		typeof loaderSlot === 'function' ? (
			<ProgressLoader render={loaderSlot} progress={loadProgressNow} />
		) : (
			loaderSlot
		)
	/*
	  The viewer's own box, standing in while the canvas suspends: sized,
	  scoped and colored like the root it replaces, with the loader in its
	  middle. Left bare, the loader took whatever layout the host page gave
	  it, and a flex row put it against the left edge.
	*/
	const fallbackColorScheme = useViewerColorScheme(theme)
	const suspendedLoader = (
		<div
			className={withHostClasses(
				cn(
					'viewer vctrl-viewer vv:flex vv:h-full vv:w-full vv:flex-col vv:items-center vv:justify-center',
					fallbackColorScheme
				),
				className
			)}
			style={backdrop ? { background: sceneBackdropCss(backdrop) } : undefined}
		>
			{loader}
		</div>
	)

	// A model turning by itself already says it is 3D; the line alone shows.
	const autoRotating =
		(autoRotateOverride !== null
			? autoRotateOverride.enabled
			: activeMotion.autoRotate && !activeConstraints.azimuth.relative) &&
		!prefersReducedMotion()
	const interactionHint = useInteractionHint({
		enabled: interactionHintOverride ?? showInteractionHint,
		// After the tap, when the drag it describes works.
		ready: loadingState === 'ready' && !inputLocked,
		container,
		demo: viewerKeys.rotate && !autoRotating,
		mode: interactionHintMode
	})
	const interactionHand = useRef<HTMLDivElement>(null)
	const interactionHintText = describeInteraction(
		viewerKeys,
		interactionHint.input,
		messages
	)
	const tapWords = waitsForTap
		? tapToActivateWords(messages, pointerInput())
		: null
	// Giving up replaces the overlay, loader and all, with the failure state, so
	// a loader caught mid-fade never reports the end of its fade. Without this
	// the state stays `loaded` through "Try again" and every piece of chrome
	// stays hidden on the scene that then draws.
	const handleContextLossEvent = useCallback(
		(event: ContextLossEvent) => {
			if (event.type === 'render_failed') completeLoadingTransition()
			handleInteractionEvent(event)
		},
		[completeLoadingTransition, handleInteractionEvent]
	)
	// Shadow maps are drawn for the lights, and the ground's bake needs the
	// model to cast into it.
	const shadowsEnabled =
		litLights(resolvedLighting).length > 0 || resolvedLighting.ground.enabled
	const aoEnabled = occlusion.mode === 'live'
	return (
		<ViewerKeysContext.Provider value={viewerKeys}>
			<ViewerMessagesContext.Provider value={messages}>
				<ViewerLoadClockContext.Provider value={loadStartedAt}>
					<Suspense fallback={suspendedLoader}>
						<Canvas
							frameloop="always"
							// `relative`: the viewer anchors its own layers (the controls, the loader, the last frame, a render failure), as the poster it replaces does. Left static, they were laid out against whatever box the host had positioned, the whole page in a host that positions none.
							// `isolate` keeps the chrome's `z-[100]` inside the viewer, so it orders the viewer's own layers and never the host page's: without it the camera switcher drew over a dashboard sheet.
							// Size containment: the viewer fills the box its host gives it and never takes its size from its own canvas. The canvas is drawn at the size it last measured, so a host that grows to fit its content kept every size the viewer had been, full screen included, and the controls sat outside the box once it left. The intrinsic size is the canvas's own default, which a host that gives no height has always got.
							containerClassName={withHostClasses(
								'viewer vctrl-viewer vv:relative vv:isolate vv:[contain:size] vv:[contain-intrinsic-size:300px_150px] vv:h-full vv:w-full vv:overflow-clip vv:text-base vv:[&_a]:text-inherit vv:[&_a]:no-underline vv:[&_button]:border-0 vv:[&_p]:m-0 vv:[&:fullscreen]:bg-background vv:[&:fullscreen]:[--vctrl-viewer-chrome-inset-right:0px]',
								className
							)}
							containerBackground={
								backdrop ? sceneBackdropCss(backdrop) : undefined
							}
							theme={theme}
							loadingState={loadingState}
							onContainerChange={setContainer}
							label={label}
							// Nothing to announce until the tap: the start button is what to reach.
							keyHelp={describeViewerKeys(liveKeys, messages)}
							onContextLossEvent={handleContextLossEvent}
							renderFailure={renderFailure}
							overlay={
								<>
									<div
										ref={variantFadeHolder}
										aria-hidden
										className="vv:pointer-events-none vv:absolute vv:inset-0 vv:[&>canvas]:absolute vv:[&>canvas]:size-full"
									/>
									<Overlay
										loadingState={loadingState}
										onLoaderFadeOutComplete={completeLoadingTransition}
										popover={popover}
										animationControls={
											animation.showControls ? (
												<AnimationControls
													playing={animation.status.playing}
													complete={animation.status.complete}
													onToggle={animation.toggle}
													onRestart={animation.restart}
												/>
											) : null
										}
										materialVariantPicker={
											showVariantPicker ? (
												<MaterialVariantPicker
													variants={materialVariants.variants}
													shown={materialVariants.shown}
													swatches={variantSwatches}
													onSelect={selectMaterialVariant}
												/>
											) : null
										}
										cameraControls={
											showCameraSwitcher ? (
												<CameraControls
													className={CHROME_PLACEMENT.cameraControls}
													cameras={sceneViewCameras}
													activeCameraId={activeCameraId}
													offListLabel={resolveHotspotViewName(
														activeCameraId,
														hotspots ?? []
													)}
													onSelect={activateCamera}
												/>
											) : null
										}
										sceneViewReturn={
											showSceneViewReturn ? (
												<SceneViewReturn
													hotspotName={sceneViewReturn.hotspot?.name ?? null}
													onReturn={returnToSceneView}
													focusOnLeave={container}
												/>
											) : null
										}
										viewControls={
											showViewButtons &&
											(viewButtonKeys.zoom || viewButtonKeys.rotate) ? (
												<Suspense fallback={null}>
													<ViewControls
														keys={viewButtonKeys}
														onPress={pressViewButton}
														stage={container}
													/>
												</Suspense>
											) : null
										}
										fullscreenControl={
											showFullscreenButton ? (
												<FullscreenControl target={container} />
											) : null
										}
										interactionHand={
											interactionHint.demo.playing ? (
												<Suspense fallback={null}>
													<InteractionHand ref={interactionHand} />
												</Suspense>
											) : null
										}
										interactionHint={
											interactionHint.visible && interactionHintText ? (
												<InteractionHint
													text={interactionHintText}
													rowsBelow={
														((showVariantPicker ? 1 : 0) +
															(showCameraSwitcher ? 1 : 0)) as 0 | 1 | 2
													}
												/>
											) : null
										}
										tapToActivate={
											tapWords && inputLocked ? (
												<TapToActivateButton
													text={tapWords.start}
													onActivate={() => setTapStartedAndFocus(true)}
												/>
											) : null
										}
										tapToDeactivate={
											tapWords && !inputLocked ? (
												<TapToDeactivateButton
													text={tapWords.done}
													label={tapWords.doneLabel}
													onDeactivate={() => setTapStartedAndFocus(false)}
												/>
											) : null
										}
										loader={loader}
										loadingThumbnail={loadingThumbnail}
									/>
								</>
							}
							enableViewportRendering={enableViewportRendering}
							offscreen={unloadWhenOffscreen ? 'unload' : 'pause'}
							// 'percentage' = PCFShadowMap, which three 0.185 softens by each
							// light's `shadow.radius`; the ground bake softens its own shadow by
							// jittering its lights. (A bare `shadows` would ask for the deprecated
							// PCFSoftShadowMap.)
							shadows={shadowsEnabled ? 'percentage' : false}
							// The composer antialiases inside its own buffers and presents a
							// full-screen quad, so a multisampled canvas would only cost memory
							// (four samples of color and depth at full size). Without the composer
							// the renderer draws the scene straight to the canvas and needs it.
							// Read once, when the context is created.
							gl={{
								antialias: !enablePostProcessing,
								powerPreference: 'low-power'
							}}
						>
							<EnvironmentPrewarm
								files={environmentFiles}
								onSettled={settleEnvironment}
							/>
							<Suspense fallback={null}>
								{hasContent && (
									<>
										<SceneEnvironment
											// Remounts when a map that failed settles again, so it is
											// tried again when it is picked again.
											key={shownEnvironment.retries}
											files={shownEnvironment.files}
											environmentIntensity={environment.intensity}
											rotation={environment.rotation}
											background={background.type === 'environment'}
											backgroundIntensity={
												background.type === 'environment'
													? background.intensity
													: undefined
											}
											backgroundBlurriness={
												background.type === 'environment'
													? background.blur
													: undefined
											}
											scene={envOptions?.scene}
											onLoadFailed={handleEnvironmentLoadFailed}
											onLoaded={handleEnvironmentLoaded}
										/>
										{/* <Perf /> */}
										<VariantFadeCapture
											fade={variantFade}
											holder={variantFadeHolder}
										/>
										<ScenePostProcessing
											enabled={enablePostProcessing}
											ao={aoEnabled}
											aoIntensity={occlusion.live.intensity}
											aoAtRest={occlusion.live.atRest}
											model={model}
											active={animation.status.active}
											onShadersReady={handleShadersReady}
											redrawRequest={redrawRequest}
										/>
										<SceneControls
											{...controlsOptions}
											enableZoom={switches.zoom}
											enablePan={switches.pan}
											enableRotate={activeConstraints.rotate}
											autoRotate={
												activeMotion.autoRotate &&
												!activeConstraints.azimuth.relative
											}
											enabledOverride={controlsEnabledOverride}
											inputLocked={inputLocked}
											onViewChange={onViewChange}
											{...(autoRotateOverride !== null
												? {
														autoRotate: autoRotateOverride.enabled,
														autoRotateSpeed: autoRotateOverride.speed
													}
												: {})}
										/>
										<SceneKeyboardControls
											container={container}
											keys={liveKeys}
											onHome={returnHome}
											pressRef={pressViewerKey}
										/>
										{interactionHint.visible && (
											<Suspense fallback={null}>
												<InteractionDemo
													playing={interactionHint.demo.playing}
													live={interactionHint.demo.live}
													visitorActed={interactionHint.demo.visitorActed}
													hand={interactionHand}
													onEnd={interactionHint.demo.end}
												/>
											</Suspense>
										)}
										{activeMotion.focusOnDoubleClick &&
											shownModel &&
											!inputLocked && (
												<SceneDoubleClickFocus
													model={shownModel}
													onFocus={focusOnPoint}
													onBackground={returnHome}
												/>
											)}
										{enablePicking && shownModel && !inputLocked && (
											<Suspense fallback={null}>
												<ScenePick
													model={shownModel}
													onPick={handleInteractionEvent}
													doubleClickFocuses={activeMotion.focusOnDoubleClick}
												/>
											</Suspense>
										)}
										{onScreenAnchorTrackerReady && (
											<Suspense fallback={null}>
												<SceneScreenAnchors
													model={shownModel}
													onTrackerReady={onScreenAnchorTrackerReady}
												/>
											</Suspense>
										)}
										<SceneBounds {...boundsOptions} enable={boundsEnabled}>
											<SceneCamera
												{...cameraOptions}
												cameras={aimedCameras}
												constraintsFor={constraintsFor}
												freeCamera={freeCamera}
												viewMoved={viewMoved}
												transitionOverride={transitionOverride}
												openingPose={openingPose}
												framingReset={resetCameraFraming}
												storedView={storedView}
												focusRequest={focusRequest}
												boundsEnabled={boundsEnabled}
												hasContent={hasContent}
												model={model}
												onCameraSnapshotCaptureReady={
													onCameraSnapshotCaptureReady
												}
												onCameraSnapshotRestoreReady={
													onCameraSnapshotRestoreReady
												}
												onCameraShowReady={onCameraShowReady}
												onCommandExecutorReady={cameraLayer.register}
												onInitialFramingComplete={handleInitialFramingComplete}
												onInteractionEvent={handleInteractionEvent}
											/>
											{cameraLimitsFocus && (
												<Suspense fallback={null}>
													<CameraLimitsDrawing
														focus={cameraLimitsFocus}
														cameras={aimedCameras}
														visitorLimits={visitorLimits}
														model={model}
														openingPose={openingPose}
														clipExtents={clipExtents}
													/>
												</Suspense>
											)}
											{cameraGizmos && onCameraSelect && (
												<Suspense fallback={null}>
													<CameraGizmoDrawing
														gizmos={cameraGizmos}
														cameras={aimedCameras}
														model={model}
														openingPose={openingPose}
														clipExtents={clipExtents}
														onSelect={onCameraSelect}
													/>
												</Suspense>
											)}
											{shownCameraId && (
												<Suspense fallback={null}>
													<ShownCameraDrawing
														cameraId={shownCameraId}
														cameras={aimedCameras}
														model={model}
														openingPose={openingPose}
														clipExtents={clipExtents}
														onOrbit={orbitShownCamera}
														onAim={aimShownCamera}
														hotspots={hotspots}
														fovActive={activeCameraProperty === 'fov'}
													/>
												</Suspense>
											)}
											{lightBalloon &&
												model &&
												onBalloonLightTurn &&
												onBalloonLightOpen &&
												onBalloonTurn && (
													<Suspense fallback={null}>
														<LightBalloonDrawing
															balloon={lightBalloon}
															model={model}
															clipExtents={clipExtents}
															onLightTurn={onBalloonLightTurn}
															onLightOpen={onBalloonLightOpen}
															onTurn={onBalloonTurn}
														/>
													</Suspense>
												)}
											{drawnLocalLights.length > 0 && onShownLocalLightMove && (
												<Suspense fallback={null}>
													<SceneLightsDrawing
														lights={drawnLocalLights}
														openId={shownLocalLightId}
														model={model}
														clipExtents={clipExtents}
														onMove={onShownLocalLightMove}
														onOpen={onSceneLightOpen}
													/>
												</Suspense>
											)}
											{model && animations && animation.shouldMount && (
												<SceneAnimation
													model={model}
													animations={animations}
													options={animationOptions}
													onCommandExecutorReady={animation.registerExecutor}
													onInteractionEvent={handleInteractionEvent}
													onPlaybackStatusChange={animation.setStatus}
												/>
											)}
											{/*
								  Only around a model: content passed as children is not
								  centered, and an empty Center measures an empty box and
								  writes a NaN offset into the scene graph.
								*/}
											{model && (
												<Center top cacheKey={centerCacheKey}>
													<SceneModel
														cameraOptions={captureCameraOptions}
														onScreenshot={onScreenshot}
														onScreenshotCaptureReady={onScreenshotCaptureReady}
														backdrop={backdrop}
														object={model}
														displayedObject={displayedModel}
														modelKey={modelKey}
														enableShadows={shadowsEnabled}
														materialVariant={materialVariants.shown}
														normalizationOptions={normalizationOptions}
														onRawDiagonalComputed={onRawDiagonalComputed}
														animations={animations}
														onModelCameras={onModelCameras}
														clipExtents={clipExtents}
														distanceLimits={orbitDistanceLimits}
														captureControls={captureControlsOptions}
														framingReset={resetCameraFraming}
														openingPose={openingPose}
														storedView={storedView}
													/>
												</Center>
											)}
											<SceneLights
												lighting={resolvedLighting}
												environmentFiles={shownEnvironment.files}
												environmentMap={shownEnvironment.map}
												model={model}
												displayedModel={displayedModel}
												materialVariant={materialVariants.shown}
												normalizationOptions={normalizationOptions}
												// A host that moves local lights edits the lights.
												reserveLights={onShownLocalLightMove !== undefined}
											/>
											<SceneShadows
												lighting={resolvedLighting}
												model={model}
												displayedModel={displayedModel}
												normalizationOptions={normalizationOptions}
												isModelAnimating={animation.status.active}
												lightEditable={shadowLightEditable}
												editableLightRole={editableLightRole}
												onLightChange={onShadowLightChange}
												staticBake={staticShadowBake}
												bakedShadow={bakedShadow}
												onShadowBakeReady={onShadowBakeReady}
												liveBake={liveShadowBake}
												onLiveBakeSkipped={handleLiveBakeSkipped}
												onGroundReadyChange={handleGroundReadyChange}
												clipExtents={clipExtents}
											/>
											<SceneHotspots
												hotspots={hotspots}
												model={model}
												includeInternal={showInternalHotspots}
												includeHidden={showHiddenHotspots}
												color={hotspotColor}
												showMarkers={showHotspotMarkers}
												revealContent={revealHotspotContent}
												selectedId={selectedHotspotId}
												revealedId={revealedHotspotId}
												activeCameraId={activeCameraId}
												onActivateCamera={handleActivateHotspotCamera}
												onPlayClip={handlePlayHotspotClip}
												onSelect={onHotspotSelect}
												onHotspotActivated={handleHotspotActivated}
												onCommandExecutorReady={hotspotLayer.register}
												onPositionSetterReady={onHotspotPositionSetterReady}
											/>
											{children}
										</SceneBounds>
									</>
								)}
							</Suspense>
						</Canvas>
					</Suspense>
				</ViewerLoadClockContext.Provider>
			</ViewerMessagesContext.Provider>
		</ViewerKeysContext.Provider>
	)
})

ViewerScene.displayName = 'ViewerScene'

type SceneProps = Omit<
	VectrealViewerProps,
	'src' | 'srcOptions' | 'onLoad' | 'onLoadError' | 'errorFallback'
>

/**
 * Resolves `src` into the model the scene draws, and draws it.
 *
 * Apart from the scene so the scene never knows where its model came from:
 * while `src` loads it simply has no content and shows `loader`, and when it
 * fails it shows `errorFallback` there instead.
 */
const VectrealViewer = memo(
	({
		src,
		srcOptions,
		onLoad,
		onLoadError,
		errorFallback,
		...props
	}: VectrealViewerProps) => {
		const loaded = useSrcModel(props.model ? null : src, srcOptions, {
			onLoad,
			onLoadError
		})

		if (props.model || !src) return <ViewerScene {...props} />

		return (
			<ViewerScene
				{...props}
				loadProgress={loaded.status === 'loading' ? loaded.progress : null}
				model={loaded.model ?? undefined}
				// Withheld until the model is there: children alone count as
				// content, and would end the loader before `src` had loaded.
				children={loaded.status === 'ready' ? props.children : undefined}
				animations={
					props.animations ??
					(loaded.status === 'ready' ? loaded.animations : undefined)
				}
				loader={
					loaded.status !== 'error' ? (
						props.loader
					) : errorFallback !== undefined ? (
						errorFallback
					) : (
						<p role="alert" className="vv:text-sm vv:opacity-70">
							This model could not be loaded.
						</p>
					)
				}
			/>
		)
	}
)

VectrealViewer.displayName = 'VectrealViewer'

export default VectrealViewer
