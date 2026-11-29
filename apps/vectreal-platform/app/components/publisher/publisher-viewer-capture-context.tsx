import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useRef,
	type MutableRefObject,
	type PropsWithChildren
} from 'react'

import type {
	HotspotPositionSetter,
	SceneCameraSnapshot,
	SceneCameraSnapshotCapture,
	SceneCameraSnapshotRestore,
	SceneScreenshotCapture,
	SceneScreenshotOptions,
	ShadowBakeCapture,
	ShadowBakeResult,
	ViewerCommandExecutor
} from '@vctrl/viewer'

interface PublisherViewerCaptureContextValue {
	registerSceneScreenshotCapture: (
		capture: null | SceneScreenshotCapture
	) => void
	requestSceneScreenshot: (
		options?: SceneScreenshotOptions
	) => Promise<null | string>
	registerSceneCameraSnapshotCapture: (
		capture: null | SceneCameraSnapshotCapture
	) => void
	requestSceneCameraSnapshot: () => Promise<null | SceneCameraSnapshot>
	registerSceneCameraSnapshotRestore: (
		restore: null | SceneCameraSnapshotRestore
	) => void
	/** Puts a snapshot back on screen; see `SceneCameraSnapshotRestore`. */
	restoreSceneCameraSnapshot: SceneCameraSnapshotRestore
	registerCameraShow: (show: null | ((cameraId: string) => boolean)) => void
	/**
	 * Frames your view on a camera, resolving to whether it did; see
	 * `onCameraShowReady` on the viewer.
	 */
	showCamera: (cameraId: string) => boolean
	registerShadowBakeCapture: (capture: null | ShadowBakeCapture) => void
	requestShadowBake: () => Promise<null | ShadowBakeResult>
	registerCommandExecutor: (executor: null | ViewerCommandExecutor) => void
	commandExecutor: MutableRefObject<null | ViewerCommandExecutor>
	/**
	 * The viewer's handle for moving a hotspot marker during a drag.
	 *
	 * Here for the same reason `commandExecutor` is: the prop lives on the route,
	 * and the only consumer is the transform gizmo, which mounts inside the
	 * Canvas. A ref rather than state because a drag publishes a position every
	 * frame and none of them may re-render anything.
	 */
	registerHotspotPositionSetter: (setter: null | HotspotPositionSetter) => void
	hotspotPositionSetter: MutableRefObject<null | HotspotPositionSetter>
}

const PublisherViewerCaptureContext =
	createContext<null | PublisherViewerCaptureContextValue>(null)

export function PublisherViewerCaptureProvider({
	children
}: PropsWithChildren) {
	const screenshotCaptureRef = useRef<null | SceneScreenshotCapture>(null)
	const cameraSnapshotCaptureRef = useRef<null | SceneCameraSnapshotCapture>(
		null
	)
	const commandExecutorRef = useRef<null | ViewerCommandExecutor>(null)
	const cameraSnapshotRestoreRef = useRef<null | SceneCameraSnapshotRestore>(
		null
	)
	const hotspotPositionSetterRef = useRef<null | HotspotPositionSetter>(null)

	const registerSceneScreenshotCapture = useCallback(
		(capture: null | SceneScreenshotCapture) => {
			screenshotCaptureRef.current = capture
		},
		[]
	)

	const requestSceneScreenshot = useCallback(
		async (options?: SceneScreenshotOptions): Promise<null | string> => {
			return screenshotCaptureRef.current
				? screenshotCaptureRef.current(options)
				: null
		},
		[]
	)

	const registerSceneCameraSnapshotCapture = useCallback(
		(capture: null | SceneCameraSnapshotCapture) => {
			cameraSnapshotCaptureRef.current = capture
		},
		[]
	)

	const requestSceneCameraSnapshot = useCallback(async () => {
		return cameraSnapshotCaptureRef.current
			? cameraSnapshotCaptureRef.current()
			: null
	}, [])

	const registerSceneCameraSnapshotRestore = useCallback(
		(restore: null | SceneCameraSnapshotRestore) => {
			cameraSnapshotRestoreRef.current = restore
		},
		[]
	)

	const restoreSceneCameraSnapshot = useCallback<SceneCameraSnapshotRestore>(
		(view, onApplied) => {
			cameraSnapshotRestoreRef.current?.(view, onApplied)
		},
		[]
	)

	const cameraShowRef = useRef<null | ((cameraId: string) => boolean)>(null)

	const registerCameraShow = useCallback(
		(show: null | ((cameraId: string) => boolean)) => {
			cameraShowRef.current = show
		},
		[]
	)

	const showCamera = useCallback(
		(cameraId: string) => cameraShowRef.current?.(cameraId) ?? false,
		[]
	)

	const shadowBakeCaptureRef = useRef<null | ShadowBakeCapture>(null)

	const registerShadowBakeCapture = useCallback(
		(capture: null | ShadowBakeCapture) => {
			shadowBakeCaptureRef.current = capture
		},
		[]
	)

	const requestShadowBake = useCallback(async () => {
		return shadowBakeCaptureRef.current ? shadowBakeCaptureRef.current() : null
	}, [])

	const registerCommandExecutor = useCallback(
		(executor: null | ViewerCommandExecutor) => {
			commandExecutorRef.current = executor
		},
		[]
	)

	const registerHotspotPositionSetter = useCallback(
		(setter: null | HotspotPositionSetter) => {
			hotspotPositionSetterRef.current = setter
		},
		[]
	)

	const value = useMemo<PublisherViewerCaptureContextValue>(
		() => ({
			registerSceneScreenshotCapture,
			requestSceneScreenshot,
			registerSceneCameraSnapshotCapture,
			requestSceneCameraSnapshot,
			registerSceneCameraSnapshotRestore,
			restoreSceneCameraSnapshot,
			registerCameraShow,
			showCamera,
			registerShadowBakeCapture,
			requestShadowBake,
			registerCommandExecutor,
			commandExecutor: commandExecutorRef,
			registerHotspotPositionSetter,
			hotspotPositionSetter: hotspotPositionSetterRef
		}),
		[
			registerSceneScreenshotCapture,
			requestSceneScreenshot,
			registerSceneCameraSnapshotCapture,
			requestSceneCameraSnapshot,
			registerSceneCameraSnapshotRestore,
			restoreSceneCameraSnapshot,
			registerCameraShow,
			showCamera,
			registerShadowBakeCapture,
			requestShadowBake,
			registerCommandExecutor,
			registerHotspotPositionSetter
		]
	)

	return (
		<PublisherViewerCaptureContext.Provider value={value}>
			{children}
		</PublisherViewerCaptureContext.Provider>
	)
}

export function usePublisherViewerCapture() {
	const context = useContext(PublisherViewerCaptureContext)

	if (!context) {
		throw new Error(
			'usePublisherViewerCapture must be used within PublisherViewerCaptureProvider'
		)
	}

	return context
}
