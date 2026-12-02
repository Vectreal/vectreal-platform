export {
	default as SceneAnimation,
	defaultAnimationOptions,
	type AnimationPlaybackStatus
} from './scene-animation'
export { default as SceneBounds, defaultBoundsOptions } from './scene-bounds'
export { default as SceneCamera, defaultCameraOptions } from './scene-camera'
export {
	easeFlightProgress,
	resolveHotspotCameraTargets,
	sampleCameraFlight,
	SMART_FLIGHT_CLEARANCE,
	type CameraFlight,
	type CameraFlightFrame,
	type CameraFlightPose
} from '../../camera-core-aliases'
export {
	default as SceneControls,
	defaultControlsOptions,
	type ViewerView
} from './scene-controls'
export {
	default as SceneEnvironment,
	defaultEnvOptions
} from './scene-environment'
export { default as SceneHotspots } from './scene-hotspots'
export type { HotspotPositionSetter } from './scene-hotspots'
export {
	resolveHotspotMarkers,
	type HotspotMarker,
	type ResolveHotspotMarkersOptions
} from './resolve-hotspot-markers'
export { default as SceneModel } from './scene-model'
export { default as ScenePostProcessing } from './scene-postprocessing'
export { default as SceneLights } from './scene-lights'
export { default as SceneShadows, defaultShadowsOptions } from './scene-shadows'
export type { ModelKey } from './model-frame'
export type { CameraLimitsFocus } from './camera-limits-geometry'
export type { CameraGizmos } from './camera-gizmos'
export type {
	LightBalloon,
	LightBalloonLight,
	LightBalloonPlace,
	LightBalloonTurn
} from './light-balloon-drawing'
export type { LocalLightMove } from './local-light-drawing'
