import { deriveUniqueSlug } from '@shared/utils'
import { resolveCameraMotion } from '@vctrl/core/scene-camera'
import { useAtom, useAtomValue, useSetAtom } from 'jotai/react'
import { useCallback, useEffect, useMemo } from 'react'
import { toast } from 'sonner'

import { EDITOR_VIEW_FOV } from '../../../../../constants/viewer-defaults'
import {
	cameraElevation,
	cameraLimits,
	cameraOrbit,
	withElevationInTilt
} from '../../../../../lib/domain/scene/camera-limits'
import {
	applySceneCameraMove,
	isLastSceneCamera,
	partitionSceneCameras,
	resolveDefaultSceneCameraId,
	type SceneCameraMove
} from '../../../../../lib/domain/scene/scene-camera'
import {
	interactionSwitchesTo,
	removeCamera
} from '../../../../../lib/domain/scene/scene-hotspot-camera-links'
import {
	viewHasOwnLensAtom,
	viewMovedAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	controlsAtom,
	exitHotspotCameraAtom,
	hotspotCameraModeAtom,
	hotspotsAtom,
	interactionsAtom,
	selectCameraAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom
} from '../../../../../lib/stores/scene-settings-store'
import { usePublisherViewerCapture } from '../../../publisher-viewer-capture-context'
import { usePhoneFrameFraming } from '../../../shell/phone-frame'
import { useCaptureViewIntoCamera } from '../../../shell/use-opening-view'
import { hotspotDisplayName } from '../hotspot-settings/use-hotspot-edits'
import { describeCameraRemoval } from './camera-removal-notice'
import {
	applyAimToCamera,
	applyOrbitToCamera,
	applySnapshotToCamera,
	normalizeCameraState,
	resolveEditorTargetCameraId,
	withDefaultCameraFlag,
	type CameraEntry
} from './camera-state'
import { defaultCameraOptions } from './constants'
import { publishedSceneViewCameras } from './use-camera-switcher-setting'

import type { CameraConstraints, CameraNarrowScreens } from '@vctrl/core'
import type { CameraMotion, OrbitAnchor } from '@vctrl/core/scene-camera'

/**
 * The scene's cameras, the one being edited, and every edit to them.
 *
 * Mounted once, by the panel: it also keeps the selection pointing at a camera
 * that exists, which more than one instance would do more than once.
 */
export function useSceneCameras() {
	const [camera, setCamera] = useAtom(cameraAtom)
	const [selectedCameraId, setSelectedCameraId] = useAtom(selectedCameraIdAtom)
	const selectCamera = useSetAtom(selectCameraAtom)
	const exitHotspotCamera = useSetAtom(exitHotspotCameraAtom)
	const hotspotCameraMode = useAtomValue(hotspotCameraModeAtom)
	const [hotspots, setHotspots] = useAtom(hotspotsAtom)
	const [interactions, setInteractions] = useAtom(interactionsAtom)
	const { requestSceneCameraSnapshot, showCamera } = usePublisherViewerCapture()
	const [isViewMoved, setViewMoved] = useAtom(viewMovedAtom)
	const viewHasOwnLens = useAtomValue(viewHasOwnLensAtom)
	const [viewCameraId, setViewCameraId] = useAtom(viewCameraIdAtom)
	const captureViewInto = useCaptureViewIntoCamera()
	const keptFraming = usePhoneFrameFraming()

	const normalizedCamera = useMemo(() => normalizeCameraState(camera), [camera])
	const cameras = useMemo(
		() => normalizedCamera.cameras ?? [],
		[normalizedCamera.cameras]
	)
	const selectedCamera =
		cameras.find((entry) => entry.cameraId === selectedCameraId) ??
		cameras.find(
			(entry) => entry.cameraId === normalizedCamera.activeCameraId
		) ??
		cameras[0]
	const defaultCameraId = resolveDefaultSceneCameraId(cameras)
	/** The cameras the published switcher steps through; the list orders only these. */
	const viewIds = useMemo(
		() =>
			new Set(
				publishedSceneViewCameras(normalizedCamera, hotspots).map(
					(entry) => entry.cameraId
				)
			),
		[normalizedCamera, hotspots]
	)
	const { sceneCameras, otherCameras } = useMemo(
		() => partitionSceneCameras(cameras, viewIds),
		[cameras, viewIds]
	)
	const editorTargetCameraId = resolveEditorTargetCameraId(
		normalizedCamera,
		selectedCameraId
	)
	const isEditingDefaultCamera = defaultCameraId === editorTargetCameraId
	/** Whether your view is anywhere but on the selected camera. */
	const isViewOffCamera = isViewMoved || viewCameraId !== editorTargetCameraId
	// Greying the button out is courtesy; `removeCamera` is what enforces both
	// floors, since the panel is not the only thing that can reach the atom.
	const canDeleteSelected =
		cameras.length > 1 && !isLastSceneCamera(cameras, editorTargetCameraId)

	/** Which hotspot owns each camera, for the camera list. */
	const hotspotNameByCameraId = useMemo(
		() =>
			Object.fromEntries(
				hotspots
					.filter((hotspot) => hotspot.linkedCameraId)
					.map((hotspot) => [hotspot.linkedCameraId, hotspot.name])
			) as Record<string, string | undefined>,
		[hotspots]
	)

	useEffect(() => {
		const nextSelectedId = selectedCamera?.cameraId
		if (nextSelectedId && selectedCameraId !== nextSelectedId) {
			setSelectedCameraId(nextSelectedId)
		}
	}, [selectedCamera?.cameraId, selectedCameraId, setSelectedCameraId])

	const updateSelected = useCallback(
		(update: (cameraEntry: CameraEntry) => CameraEntry) => {
			setCamera((prev) => {
				const normalized = normalizeCameraState(prev)
				// The editor's camera, not the viewport's active one.
				const targetCameraId = resolveEditorTargetCameraId(
					normalized,
					selectedCameraId
				)
				if (!targetCameraId) {
					return normalized
				}

				return withDefaultCameraFlag({
					...normalized,
					cameras: (normalized.cameras ?? []).map((cameraEntry) =>
						cameraEntry.cameraId === targetCameraId
							? update(cameraEntry)
							: cameraEntry
					)
				})
			})
		},
		[selectedCameraId, setCamera]
	)

	const sceneControls = useAtomValue(controlsAtom)
	/** What the selected camera holds a visitor to now (`cameraLimits`). */
	const limits = selectedCamera
		? cameraLimits(selectedCamera, sceneControls)
		: undefined

	/**
	 * Writes the selected camera's own limits. Its tilt range always takes in
	 * the view it is saved at, so a visitor arriving there is not moved.
	 */
	const setLimits = useCallback(
		(next: CameraConstraints) =>
			updateSelected((entry) => ({
				...entry,
				constraints: withElevationInTilt(next, cameraElevation(entry, hotspots))
			})),
		[hotspots, updateSelected]
	)

	/**
	 * Whether the selected camera turns by itself and focuses on a
	 * double-click: its own choice, or the scene's (`resolveCameraMotion`).
	 */
	const motion = selectedCamera
		? resolveCameraMotion(selectedCamera, sceneControls)
		: undefined

	/** Writes the selected camera's own choice, so the scene's stops applying. */
	const setMotion = useCallback(
		(next: Partial<CameraMotion>) =>
			updateSelected((entry) => ({ ...entry, ...next })),
		[updateSelected]
	)

	/**
	 * Writes how the selected camera fits a screen narrower than it was
	 * framed for; undefined goes back to automatic (`narrowScreensOf`).
	 */
	const setNarrowScreens = useCallback(
		(next: CameraNarrowScreens | undefined) =>
			updateSelected(({ narrowScreens: _previous, ...entry }) =>
				next ? { ...entry, narrowScreens: next } : entry
			),
		[updateSelected]
	)

	/**
	 * Writes whether visitors' moves stop at the model's outer box while the
	 * selected camera is in view; undefined goes back to automatic
	 * (`keepsOutside`).
	 */
	const setKeepOutside = useCallback(
		(next: boolean | undefined) =>
			updateSelected(({ keepOutside: _previous, ...entry }) =>
				next === undefined ? entry : { ...entry, keepOutside: next }
			),
		[updateSelected]
	)

	/** Gives every camera, hotspot cameras too, the selected camera's limits. */
	const applyLimitsToAll = useCallback(() => {
		if (!limits) return
		setCamera((prev) => {
			const normalized = normalizeCameraState(prev)
			return {
				...normalized,
				cameras: (normalized.cameras ?? []).map((entry) => ({
					...entry,
					constraints: withElevationInTilt(
						limits,
						cameraElevation(entry, hotspots)
					)
				}))
			}
		})
	}, [hotspots, limits, setCamera])

	/**
	 * Where the selected camera stands around the point it looks at
	 * (`cameraOrbit`); null for a camera with no position of its own.
	 */
	const orbit = selectedCamera ? cameraOrbit(selectedCamera, hotspots) : null

	/**
	 * Moves the selected camera around the point it looks at, keeping the
	 * parts of `anchor` not given. Like any camera edit, a view standing on
	 * the camera moves with it.
	 */
	const setOrbit = useCallback(
		(next: Partial<OrbitAnchor>) =>
			updateSelected((entry) => {
				const current = cameraOrbit(entry, hotspots)
				return current
					? applyOrbitToCamera(entry, { ...current.anchor, ...next }, hotspots)
					: entry
			}),
		[hotspots, updateSelected]
	)

	/**
	 * Aims the selected camera at `target`, moving it with the point so it
	 * keeps its angles and distance (`applyAimToCamera`).
	 */
	const setLooksAt = useCallback(
		(target: [number, number, number]) =>
			updateSelected((entry) => applyAimToCamera(entry, target, hotspots)),
		[hotspots, updateSelected]
	)

	/**
	 * Field of view is always the selected camera's lens. On the camera the
	 * view takes it where it is; off it, your view keeps its own lens
	 * (`EDITOR_VIEW_FOV`) and the camera shows the new one when the view
	 * goes back to it.
	 */
	const setFov = useCallback(
		(fov: number) => updateSelected((entry) => ({ ...entry, fov })),
		[updateSelected]
	)

	/**
	 * Frames your view on the selected camera where it stands, with your
	 * view's own lens: the view has left the camera it was on.
	 */
	const show = useCallback(() => {
		if (showCamera(editorTargetCameraId)) setViewMoved(true)
	}, [editorTargetCameraId, setViewMoved, showCamera])

	/**
	 * Selecting only changes the selection: the camera is drawn in the scene,
	 * and your view stays where it is. Writing the view into a saved camera is
	 * reserved for "Update to this view", so reviewing cameras never
	 * overwrites one.
	 *
	 * A hotspot's camera is picked into the hotspot camera mode, so closing the
	 * tool puts the author back where they were; a scene camera stays picked.
	 */
	const select = selectCamera

	/**
	 * A new camera starts at the current view. Off a camera that view has your
	 * view's lens, `EDITOR_VIEW_FOV`, read as the target rather than off the
	 * screen, where it may still be easing in.
	 */
	const add = useCallback(async () => {
		const captured = await requestSceneCameraSnapshot()
		const snapshot =
			captured && viewHasOwnLens
				? { ...captured, fov: EDITOR_VIEW_FOV }
				: captured
		const kept = keptFraming()
		let newCameraId = ''
		setCamera((prev) => {
			const normalized = normalizeCameraState(prev)
			const currentCameraId = resolveEditorTargetCameraId(
				normalized,
				selectedCameraId
			)
			const sourceCamera =
				normalized.cameras?.find(
					(entry) => entry.cameraId === currentCameraId
				) ?? normalized.cameras?.[0]

			const newName = `Camera ${(normalized.cameras?.length ?? 0) + 1}`
			newCameraId = deriveUniqueSlug(
				newName,
				(normalized.cameras ?? []).map((entry) => entry.cameraId),
				{ fallback: 'camera' }
			)

			const newCamera: CameraEntry = {
				...applySnapshotToCamera(
					(sourceCamera ??
						defaultCameraOptions.cameras?.[0] ?? {
							cameraId: newCameraId,
							name: newName
						}) as CameraEntry,
					snapshot,
					kept
				),
				cameraId: newCameraId,
				name: newName,
				// The source camera is whichever one the editor was on, which can be a
				// hotspot's. Inheriting that kind would leave the new camera unable to
				// ever become the default, with the pin button silently doing nothing.
				kind: 'scene'
			}

			// The new camera starts at the current view; existing cameras are left
			// as they were saved.
			return withDefaultCameraFlag({
				...normalized,
				activeCameraId: newCameraId,
				cameras: [...(normalized.cameras ?? []), newCamera]
			})
		})
		if (newCameraId) {
			selectCamera(newCameraId)
			// It holds the view on screen: the view is on it.
			setViewCameraId(newCameraId)
		}
	}, [
		keptFraming,
		requestSceneCameraSnapshot,
		selectCamera,
		selectedCameraId,
		setCamera,
		setViewCameraId,
		viewHasOwnLens
	])

	const removeSelected = useCallback(() => {
		const next = removeCamera(
			{ camera: normalizedCamera, hotspots, interactions },
			editorTargetCameraId
		)
		if (!next) return

		const notice = describeCameraRemoval(
			hotspots
				.filter((hotspot) => hotspot.linkedCameraId === editorTargetCameraId)
				.map(hotspotDisplayName),
			(interactions ?? []).filter((interaction) =>
				interactionSwitchesTo(interaction, editorTargetCameraId)
			).length
		)

		// Landing on the first survivor would select a hotspot's camera whenever
		// one sits ahead of the remaining scene cameras, and the editor treats
		// whatever is selected as the camera "Set camera to current view" writes.
		const nextCamera = {
			...next.camera,
			activeCameraId: resolveDefaultSceneCameraId(next.camera.cameras)
		}

		setCamera(nextCamera)
		setHotspots(next.hotspots)
		setInteractions(next.interactions)
		if (notice) toast.info(notice)
		// Your view, if it was on the camera, goes to the one the scene opens on.
		if (viewCameraId === editorTargetCameraId && nextCamera.activeCameraId) {
			setViewCameraId(nextCamera.activeCameraId)
		}
		// Deleting the hotspot camera the mode stands on ends the mode the way
		// closing the tool would, back where the author started.
		if (hotspotCameraMode) exitHotspotCamera()
		else selectCamera(nextCamera.activeCameraId ?? '')
	}, [
		editorTargetCameraId,
		exitHotspotCamera,
		hotspotCameraMode,
		hotspots,
		interactions,
		normalizedCamera,
		selectCamera,
		setCamera,
		setHotspots,
		setInteractions,
		setViewCameraId,
		viewCameraId
	])

	/**
	 * Renaming changes the name and nothing else. The id stays the one the
	 * camera was created with: hotspot links, interactions and embed hosts
	 * calling `activate_camera` all name it, and a selection that moved with
	 * the id flew the view back to the camera's saved pose.
	 */
	const renameSelected = useCallback(
		(nextName: string) => {
			const id = selectedCamera?.cameraId
			if (!id) return

			setCamera((prev) => {
				const normalized = normalizeCameraState(prev)
				return withDefaultCameraFlag({
					...normalized,
					cameras: (normalized.cameras ?? []).map((entry) =>
						entry.cameraId === id ? { ...entry, name: nextName } : entry
					)
				})
			})
		},
		[selectedCamera?.cameraId, setCamera]
	)

	/**
	 * Puts the scene cameras in a new order, which is the order the switcher
	 * steps through; the first is where the scene opens. Resolves to where the
	 * moved camera landed, or null when the order is not a move.
	 *
	 * The capture out of the updater is safe because `cameraAtom` is a jotai
	 * primitive, whose write runs the updater once and synchronously. The
	 * annotated type keeps TypeScript from narrowing `applied` to `never`
	 * after its null guard, since it cannot see the updater run.
	 */
	const reorder = useCallback(
		(order: string[], movedId: string): SceneCameraMove<CameraEntry> | null => {
			let applied: SceneCameraMove<CameraEntry> | null = null
			setCamera((prev) => {
				const normalized = normalizeCameraState(prev)
				applied = applySceneCameraMove(
					normalized.cameras ?? [],
					order,
					movedId,
					viewIds
				)
				return applied
					? withDefaultCameraFlag({ ...normalized, cameras: applied.cameras })
					: prev
			})
			return applied
		},
		[setCamera, viewIds]
	)

	/** "Move to top": the selected camera becomes the one the scene opens on. */
	const moveSelectedToTop = useCallback(() => {
		const targetId = selectedCamera?.cameraId
		if (!targetId) return null
		return reorder([targetId], targetId)
	}, [reorder, selectedCamera?.cameraId])

	/**
	 * "Move camera to this view": the selected camera takes your view, keeping
	 * its lens, and your view is then on it (`useCaptureViewIntoCamera`, which
	 * also captures the opening thumbnail for the opening camera). Resolves to
	 * whether a view was captured.
	 */
	const captureCurrentView = useCallback(async (): Promise<boolean> => {
		const captured = await captureViewInto(editorTargetCameraId)
		// The camera now holds the view: your view is on it.
		if (captured) {
			setViewCameraId(editorTargetCameraId)
			setViewMoved(false)
		}
		return captured
	}, [captureViewInto, editorTargetCameraId, setViewCameraId, setViewMoved])

	return {
		cameras,
		sceneCameras,
		otherCameras,
		selectedCamera,
		defaultCameraId,
		isEditingDefaultCamera,
		canDeleteSelected,
		hotspotNameByCameraId,
		select,
		add,
		removeSelected,
		renameSelected,
		reorder,
		moveSelectedToTop,
		setFov,
		orbit,
		setOrbit,
		setLooksAt,
		captureCurrentView,
		limits,
		setLimits,
		applyLimitsToAll,
		motion,
		setMotion,
		setNarrowScreens,
		setKeepOutside,
		isViewOffCamera,
		show
	}
}

export type SceneCameras = ReturnType<typeof useSceneCameras>
