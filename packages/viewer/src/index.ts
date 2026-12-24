import './styles.css'
import './utilities.css'

export {
	default as VectrealViewer,
	type BakedShadow,
	type ModelCamera,
	type SceneScreenshotCapture,
	type SceneCameraSnapshot,
	type SceneCameraSnapshotCapture,
	type SceneCameraSnapshotRestore,
	type SceneScreenshotOptions,
	type ScreenAnchor,
	type ScreenAnchorTarget,
	type ScreenAnchorTracker,
	type ShadowBakeCapture,
	type ShadowBakeResult,
	type ViewerCommandExecutor,
	type ViewerCommand,
	type ViewerHostExecutor,
	type ViewerImageSizes,
	type ViewerInteractionEvent,
	type ViewerLoadingThumbnail,
	type VectrealViewerProps
} from './vectreal-viewer'
export type { SrcLoadOptions, SrcModel } from './load-src'
export type { ViewerMessages } from './locales/en'
export {
	default as AnimationControls,
	type AnimationControlsProps
} from './components/animation-controls'
export {
	default as CameraControls,
	type CameraControlsOption,
	type CameraControlsProps
} from './components/camera-controls'
export {
	default as MaterialVariantPicker,
	type MaterialVariantPickerProps
} from './components/material-variant-picker'
export * from './components/scene'
export { useCanvasCursor } from './hooks/use-canvas-cursor'
export * from './components/info-popover'
export { InfoPopoverHowToMove } from './components/info-popover-how-to-move'
