import { useModelContext } from '@vctrl/hooks/use-load-model'
import { useAtomValue, useSetAtom, useStore } from 'jotai/react'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'

import { buildThumbnailFrameSignature } from '../../../lib/domain/scene/client/scene-change-detection'
import { resolveDefaultSceneCameraId } from '../../../lib/domain/scene/scene-camera'
import { THUMBNAIL_CAPTURE_WIDTH } from '../../../lib/domain/scene/scene-thumbnail-sizes'
import {
	capturedThumbnailFrameAtom,
	sceneMetaAtom,
	viewArrivalsAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import { amendSceneHistoryAtom } from '../../../lib/stores/scene-history-store'
import {
	cameraAtom,
	environmentAtom,
	lightingAtom,
	normalizationAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import { usePublisherViewerCapture } from '../publisher-viewer-capture-context'
import { applySnapshotToCamera } from '../sidebars/compose-sidebar/camera-controls-settings/camera-state'

import type { CameraProps } from '@vctrl/core'
import type { ModelFile } from '@vctrl/hooks/use-load-model'
import type { ViewerInteractionEvent } from '@vctrl/viewer'

/**
 * Capture settings for the opening view.
 *
 * `mode: 'viewport'` is required, for two reasons. It is what makes the
 * thumbnail the view on screen, as the camera snapshot stores it and framed
 * for 16:9 as the viewer frames it there, rather than a bounds fit; and it
 * avoids the default `auto-fit` path, which animates the camera with damping while the
 * capture waits only two frames — shooting mid-transition and returning the
 * environment with the model still out of frame.
 */
export const OPENING_VIEW_CAPTURE_OPTIONS = {
	// A scene that loads on click shows this as its poster, full screen too;
	// the viewer renders it at this size, or 1920x1080 where the GPU or
	// device cannot hold it.
	width: THUMBNAIL_CAPTURE_WIDTH,
	height: (THUMBNAIL_CAPTURE_WIDTH * 9) / 16,
	mimeType: 'image/webp' as const,
	quality: 0.86,
	mode: 'viewport' as const
}

/**
 * Puts a camera's own lens on the view, where it stands, before the view is
 * captured into that camera: the lens on screen is your view's
 * (`EDITOR_VIEW_FOV`) or another camera's, neither one the author set on this
 * camera, so a capture keeps the camera's, and an image captured with it is
 * shot through it.
 *
 * Resolves to an undo that makes the view moved again, for a capture that then
 * fails or a camera the view is not on, unless the view has since gone to a
 * camera; or null when the view could not be read. A view already on the
 * camera, or a camera with no lens of its own, is left as it is.
 */
export function useCameraLensOnView() {
	const { requestSceneCameraSnapshot, restoreSceneCameraSnapshot } =
		usePublisherViewerCapture()
	const store = useStore()

	return useCallback(
		async (cameraId: string | undefined): Promise<null | (() => void)> => {
			const lens = store
				.get(cameraAtom)
				.cameras?.find((entry) => entry.cameraId === cameraId)?.fov
			const isOnCamera =
				!store.get(viewMovedAtom) && store.get(viewCameraIdAtom) === cameraId
			if (isOnCamera || typeof lens !== 'number') {
				return () => undefined
			}
			const view = await requestSceneCameraSnapshot()
			if (!view) return null
			// Before the restore, so your view's lens lets go of the view.
			store.set(viewMovedAtom, false)
			await new Promise<void>((resolve) =>
				restoreSceneCameraSnapshot({ ...view, fov: lens }, resolve)
			)
			const arrivals = store.get(viewArrivalsAtom)
			return () => {
				if (store.get(viewArrivalsAtom) === arrivals) {
					store.set(viewMovedAtom, true)
				}
			}
		},
		[requestSceneCameraSnapshot, restoreSceneCameraSnapshot, store]
	)
}

/**
 * Sets the current viewport as the scene's opening view, resolving to whether
 * it did. The opening camera keeps its own lens (`useCameraLensOnView`).
 *
 * Thumbnail and default camera are one concept, not two. The thumbnail is the
 * placeholder rendered while a scene loads, and the default camera is the frame
 * it resolves into, so capturing them independently guarantees a visible jump
 * at the end of every load. This writes both from the same live view, which
 * makes them consistent by construction rather than by convention.
 */
export function useOpeningViewCapture() {
	const { requestSceneScreenshot, requestSceneCameraSnapshot } =
		usePublisherViewerCapture()
	const store = useStore()
	const setSceneMeta = useSetAtom(sceneMetaAtom)
	const setCapturedFrame = useSetAtom(capturedThumbnailFrameAtom)
	const setCamera = useSetAtom(cameraAtom)
	const amendSceneHistory = useSetAtom(amendSceneHistoryAtom)
	const [isCapturing, setIsCapturing] = useState(false)
	const showCameraLens = useCameraLensOnView()

	const setOpeningView = useCallback(
		async ({
			announce = true,
			isEdit = true
		}: {
			announce?: boolean
			/**
			 * False for the opening view an upload gets on its own: where its
			 * scene begins, not an edit undo could take back.
			 */
			isEdit?: boolean
		} = {}): Promise<boolean> => {
			if (isCapturing) return false
			setIsCapturing(true)
			let undoLens: null | (() => void) = null

			try {
				const openingCameraId = resolveDefaultSceneCameraId(
					store.get(cameraAtom).cameras
				)
				undoLens = await showCameraLens(openingCameraId)
				// Both reads come from the same frame, before anything is written back,
				// so the pose and the image cannot describe different views.
				const [snapshot, dataUrl] = undoLens
					? await Promise.all([
							requestSceneCameraSnapshot(),
							requestSceneScreenshot(OPENING_VIEW_CAPTURE_OPTIONS)
						])
					: [null, null]

				// Writing one without the other would leave the thumbnail and the
				// default camera describing different views.
				if (!dataUrl || !snapshot) {
					undoLens?.()
					if (announce) {
						toast.error(
							'Could not capture the viewport. Try again once the scene has finished loading.'
						)
					}
					return false
				}

				const toOpeningView = (previous: CameraProps): CameraProps => {
					const defaultCameraId = resolveDefaultSceneCameraId(previous.cameras)
					if (!defaultCameraId) return previous

					return {
						...previous,
						cameras: previous.cameras?.map((entry) =>
							entry.cameraId === defaultCameraId
								? applySnapshotToCamera(entry, snapshot)
								: entry
						)
					}
				}
				if (isEdit) {
					setCamera(toOpeningView)
				} else {
					// The thumbnail written below, alone, is then not an edit either.
					amendSceneHistory((settings) => ({
						...settings,
						camera: toOpeningView(settings.camera)
					}))
				}

				// Writing the meta is enough to mark the scene dirty: a `data:` URL only
				// ever comes from a capture in this session, which the change detection
				// treats as an unsaved edit.
				setSceneMeta((previous) => ({ ...previous, thumbnailUrl: dataUrl }))
				// The image is the frame the default camera now opens on, so a save
				// can upload it as it is rather than render that frame again.
				setCapturedFrame({
					thumbnailUrl: dataUrl,
					frame: buildThumbnailFrameSignature({
						camera: store.get(cameraAtom),
						environment: store.get(environmentAtom),
						lighting: store.get(lightingAtom),
						normalization: store.get(normalizationAtom)
					})
				})
				// The view now holds the opening camera's pose and lens. It is on
				// that camera only if that is the camera it last went to.
				if (store.get(viewCameraIdAtom) !== openingCameraId) undoLens?.()
				if (announce) {
					toast.success('Opening view updated. Save to keep it.')
				}
				return true
			} catch (error) {
				undoLens?.()
				console.error('Opening view capture failed:', error)
				if (announce) {
					toast.error('Could not capture the viewport.')
				}
				return false
			} finally {
				setIsCapturing(false)
			}
		},
		[
			amendSceneHistory,
			isCapturing,
			requestSceneCameraSnapshot,
			requestSceneScreenshot,
			setCamera,
			setCapturedFrame,
			setSceneMeta,
			showCameraLens,
			store
		]
	)

	return { setOpeningView, isCapturing }
}

/**
 * Writes the view on screen into a camera, keeping the camera's own lens
 * (`useCameraLensOnView`), resolving to whether it did. The opening camera
 * takes the opening thumbnail with it (`setOpeningView`), so the two cannot
 * describe different views.
 *
 * The one write of the view into a camera: "Move camera to this view" and
 * Look through's Done both go through it. `announce: false` keeps the opening
 * camera's toasts quiet, for a caller that says what happened itself.
 */
export function useCaptureViewIntoCamera() {
	const { requestSceneCameraSnapshot } = usePublisherViewerCapture()
	const { setOpeningView } = useOpeningViewCapture()
	const showCameraLens = useCameraLensOnView()
	const store = useStore()

	return useCallback(
		async (
			cameraId: string,
			{ announce = true }: { announce?: boolean } = {}
		): Promise<boolean> => {
			const cameras = store.get(cameraAtom).cameras
			if (!cameras?.some((entry) => entry.cameraId === cameraId)) return false
			if (resolveDefaultSceneCameraId(cameras) === cameraId) {
				return setOpeningView({ announce })
			}
			const undoLens = await showCameraLens(cameraId)
			const snapshot = undoLens ? await requestSceneCameraSnapshot() : null
			if (!snapshot) {
				undoLens?.()
				return false
			}
			store.set(cameraAtom, (previous) => ({
				...previous,
				cameras: previous.cameras?.map((entry) =>
					entry.cameraId === cameraId
						? applySnapshotToCamera(entry, snapshot)
						: entry
				)
			}))
			return true
		},
		[requestSceneCameraSnapshot, setOpeningView, showCameraLens, store]
	)
}

/**
 * Gives a freshly uploaded model its opening view without being asked.
 *
 * An upload has no thumbnail and no saved camera, so the frame the viewer
 * settles on is the only opening view it has. Capturing it here means the same
 * code path produces it as when the user sets one deliberately, and it happens
 * at the one moment the frame is meaningful: the viewer reports that its
 * initial framing has stabilized.
 *
 * Returns the viewer's `onInteractionEvent` handler. Saved scenes keep the
 * opening view they were saved with.
 */
export function useAutomaticOpeningView() {
	const { file, source } = useModelContext()
	const { thumbnailUrl } = useAtomValue(sceneMetaAtom)
	const { setOpeningView } = useOpeningViewCapture()
	const capturedForRef = useRef<ModelFile | null>(null)

	return useCallback(
		(event: ViewerInteractionEvent) => {
			if (event.type !== 'initial_framing_completed') return
			if (!file || source !== 'files' || thumbnailUrl) return
			if (capturedForRef.current === file) return

			capturedForRef.current = file
			void setOpeningView({ announce: false, isEdit: false })
		},
		[file, setOpeningView, source, thumbnailUrl]
	)
}
