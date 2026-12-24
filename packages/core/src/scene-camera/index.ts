/**
 * The scene camera model and its math, without a renderer.
 *
 * Which camera a scene opens on, what a stored camera resolves to, how the view
 * flies between two cameras and where orbit limits hold it. The viewer applies
 * these to its live camera; anything without a canvas (a capture, a server-side
 * thumbnail, a CLI) asks the same questions and gets the same answers.
 *
 * Published at `@vctrl/core/scene-camera` as well as the package root, so a
 * consumer that only needs the camera math loads `three` and nothing else.
 */
export {
	DEFAULT_CAMERA,
	DEFAULT_CAMERA_FOV,
	DEFAULT_SCENE_TRANSITION,
	isSceneCamera,
	normalizeCameraSettings
} from './camera-settings'
export {
	cameraSelectionSignature,
	isLensOnlyEdit,
	type CameraSelectionSignature
} from './camera-selection-signature'
export { withOpeningPose, type OpeningPose } from './opening-pose'
export { resolveHotspotCameraTargets } from './resolve-hotspot-camera-targets'
export {
	narrowScreensOf,
	reframedView,
	keepsOutside,
	resolveCameraPose,
	selectCamera,
	type LiveCameraState,
	type ResolvedCameraPose
} from './camera-pose'
export {
	easeFlightProgress,
	sampleCameraFlight,
	SMART_FLIGHT_CLEARANCE,
	type CameraFlight,
	type CameraFlightFrame,
	type CameraFlightPose
} from './camera-flight'
export { clampToOrbitLimits, type OrbitLimits } from './orbit-limits'
export { resolveCameraMotion, type CameraMotion } from './camera-motion'
export { formatDistance, formatHeight, formatTurn } from './orbit-format'
export {
	DEFAULT_HIGHEST_TILT,
	DEFAULT_ZOOM_FACTOR,
	canTurn,
	defaultCameraConstraints,
	orbitAnchor,
	orbitLimitsFor,
	poseAtOrbitAnchor,
	resolveCameraConstraints,
	type LegacyCameraControls,
	type OrbitAnchor,
	type ResolvedCameraConstraints
} from './camera-constraints'
export {
	CameraFraming,
	fittedFov,
	framingScale,
	isFramingAspect,
	isInteriorPosition,
	LEGACY_FRAMING_ASPECT,
	MAX_FRAMING_SCALE,
	MAX_WIDENED_FOV,
	refitToViewport,
	resolveFramingAspect,
	scaleOrbitDistanceLimits,
	scaleOrbitOffset,
	widenedFov,
	type OrbitDistanceLimits,
	type OrbitPose,
	type ViewportFraming
} from './viewport-framing'

/** Whether a value is a choice `narrowScreens` can hold. */
export { isCameraNarrowScreens } from '../camera-schema/camera-rules'
