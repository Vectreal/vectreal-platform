import type { ViewerCommandExecutor } from './viewer-interactions'
import type { BakeBasis, CameraConfig, CameraNarrowScreens } from '@vctrl/core'

export interface SceneScreenshotOptions {
	width?: number
	height?: number
	mimeType?: 'image/jpeg' | 'image/webp'
	quality?: number
	mode?: 'auto-fit' | 'viewport'
	/**
	 * Optional camera ID to capture from. If provided, the viewer will transition to
	 * that camera before capturing the screenshot, then return to the original camera.
	 * This is useful for capturing thumbnails from the default camera perspective.
	 */
	targetCameraId?: string
	/** A camera to shoot through instead, such as one about to be stored. */
	camera?: CameraConfig
}

export interface SceneCameraSnapshot {
	position: [number, number, number]
	rotation: [number, number, number]
	target: [number, number, number]
	fov: number
	/**
	 * The viewport's width over its height at capture. Store it as the
	 * camera's `framingAspect` so the pose keeps its framing on other viewports.
	 */
	framingAspect: number
	/** The viewport's width over its height at capture. */
	viewportAspect: number
	/**
	 * Whether the pose stands inside the model, an interior shot: on a
	 * narrower viewport it widens its lens rather than backing off, so its
	 * position is stored as it stood, about any target.
	 */
	insideModel?: boolean
	/**
	 * The `narrowScreens` choice of the camera the view was on, if it made one.
	 * Put back (after Look through, or leaving Preview), the view then fits a
	 * narrower viewport as that camera does, not by the automatic rule.
	 */
	narrowScreens?: CameraNarrowScreens
}

export type SceneCameraSnapshotCapture =
	() => Promise<null | SceneCameraSnapshot>

/**
 * Puts the view back on a pose a `SceneCameraSnapshotCapture` read, ending any
 * flight. Applied on the next frame, so whatever the host changed in the same
 * update (the camera it selects, the controls' limits) has landed first and
 * cannot fly or clamp the view off it; `onApplied` runs once it is on screen.
 * It names no camera, so the camera in view is unchanged.
 */
export type SceneCameraSnapshotRestore = (
	view: SceneCameraSnapshot,
	onApplied?: () => void
) => void

/**
 * What a screen anchor follows: a node of the model, by name (the first of
 * that name), or a point in the model's own coordinates. A node is followed
 * at the center of its bounds.
 */
export type ScreenAnchorTarget =
	{ node: string } | { point: [number, number, number] }

/** Where a screen anchor is in the viewer, and whether the model hides it. */
export interface ScreenAnchor {
	/** CSS pixels from the viewer's left edge. */
	x: number
	/** CSS pixels from the viewer's top edge. */
	y: number
	/** In front of the camera and inside the viewer. */
	onScreen: boolean
	/**
	 * Another part of the model stands between the camera and the anchor:
	 * for a node, something that is not the node; for a point, anything.
	 * Parts that are not drawn hide nothing. Tested up to 15 times a second,
	 * and false until the model's bounds trees are built.
	 */
	occluded: boolean
}

/**
 * Follows anchors from the frame loop, without a React render: `track`
 * calls `listener` on each frame the anchor moved or its `occluded` changed,
 * with `null` while the model has no node of that name. Returns a function
 * that stops it. Tracking ends with the tracker.
 */
export interface ScreenAnchorTracker {
	track: (
		target: ScreenAnchorTarget,
		listener: (anchor: null | ScreenAnchor) => void
	) => () => void
}

export type SceneScreenshotCapture = (
	options?: SceneScreenshotOptions
) => Promise<null | string>

/**
 * The state of the accumulative-shadow bake at save time, for persistence.
 * `signature` is always the current bake inputs' signature. `dataUrl` is a fresh
 * density PNG when a live bake settled and needs (re)persisting, or `null` when
 * the already-persisted bake is still valid for these inputs (no re-upload). A
 * `null` result from the capture function means there is nothing worth persisting
 * (no accumulative shadow, or the bake has not settled).
 */
export interface ShadowBakeResult {
	dataUrl: string | null
	signature: string
	/** The model measurements {@link signature} was computed from. */
	basis: BakeBasis
}

/**
 * A persisted accumulative-shadow bake. When present and its signature still
 * matches the current bake inputs, the viewer renders the stored texture and
 * skips re-baking entirely.
 */
export interface BakedShadow {
	/** URL of the stored shadow-density PNG (alpha channel = shadow density). */
	url: string
	/** Bake signature the texture was captured with. */
	signature: string
	/**
	 * The model measurements the signature was computed from. When given, the
	 * bake is validated against these instead of the loaded model, for a
	 * surface whose model is a compressed copy of the one it was baked on (see
	 * {@link BakeBasis}). Leave it out where the loaded model may genuinely
	 * have changed since the bake, as in an editor.
	 */
	basis?: BakeBasis
}

/**
 * Captures the settled accumulative-shadow bake for persistence. Resolves null if
 * the bake has not settled yet (nothing worth storing).
 */
export type ShadowBakeCapture = () => Promise<null | ShadowBakeResult>

/**
 * Smaller prepared copies of an image and a tiny placeholder, so a viewer
 * drawn small never downloads the full image and one drawn large has
 * something to show while it does. The image is drawn at the viewport's width
 * (`sizes="100vw"`), which a viewer filling an embed's frame is.
 */
export interface ViewerImageSizes {
	/** Smaller copies of the image, smallest first, each with its width in pixels. */
	versions?: readonly { src: string; width: number }[]
	/**
	 * The full image's width in pixels, so the browser can pick it over the
	 * versions when the viewer is drawn larger than they are. Without it the
	 * largest version is the most the browser downloads.
	 */
	width?: number
	/** A tiny copy, usually a data URL, drawn blurred until a real one has loaded. */
	placeholder?: string
}

/**
 * The still image shown behind the canvas until the model is ready.
 *
 * Only `src` is required. Everything else describes how it is presented, and
 * every default reproduces the viewer's built-in look, so a consuming app opts
 * into changes rather than having to restate the defaults.
 */
export interface ViewerLoadingThumbnail extends ViewerImageSizes {
	src: string
	alt?: string
	/**
	 * `false` renders the image sharp. A string replaces the default blur with
	 * your own class, e.g. `'blur-xl'`.
	 * @default true
	 */
	blur?: boolean | string
	/**
	 * The two scrims that tint the image towards the background color. `false`
	 * shows the thumbnail unmodified, which suits a shot that already matches
	 * the surrounding page.
	 * @default true
	 */
	scrim?: boolean
	/**
	 * `'contain'` fits the whole thumbnail into the canvas instead of filling it,
	 * so nothing is cropped. The bands it leaves are filled with the image's own
	 * edges stretched across them, unless `className` is set: a host that styles
	 * the image itself gets plain contain.
	 * @default 'cover'
	 */
	objectFit?: 'contain' | 'cover'
	/**
	 * Applied to the image. Class conflicts resolve in favor of this value, so it
	 * can override any of the options above.
	 */
	className?: string
}

/**
 * What `VectrealViewer` hands its host through `onCommandExecutorReady`: the
 * commands an embed can send too, and what only a host holding the scene
 * graph can ask for.
 */
export interface ViewerHostExecutor extends ViewerCommandExecutor {
	/**
	 * Draws the next frame and converges again. A still viewer draws nothing
	 * until something moves, so a host that changes the model it passed in
	 * without re-rendering the viewer, a material swapped or a mesh hidden,
	 * calls this to see the change.
	 */
	redraw: () => void
}

export type {
	ViewerCommand,
	ViewerCommandExecutor,
	ViewerInteractionEvent
} from './viewer-interactions'
