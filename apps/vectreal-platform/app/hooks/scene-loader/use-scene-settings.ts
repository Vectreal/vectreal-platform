import { resolveLighting } from '@vctrl/core'
import { useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import {
	defaultCameraOptions,
	withSceneSettingsDefaults
} from '../../constants/viewer-defaults'
import { resolveDefaultSceneCameraId } from '../../lib/domain/scene/scene-camera'
import {
	lastSavedAtAtom,
	lastSavedSceneIdAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
	materialHighlightAtom,
	materialHoverAtom,
	materialPickAtom,
	materialPreviewAtom,
	materialVariantPreviewAtom,
	modelCamerasAtom,
	sceneMetaAtom,
	sceneMetaInitialState,
	cameraToolPathAtom
} from '../../lib/stores/publisher-config-store'
import {
	rebaseSceneHistoryAtom,
	resetSceneHistoryAtom
} from '../../lib/stores/scene-history-store'
import {
	keptOriginalAtom,
	keptOriginalInitialState,
	optimizationAtom,
	optimizationInitialState,
	optimizationRuntimeAtom,
	optimizationRuntimeInitialState
} from '../../lib/stores/scene-optimization-store'
import {
	animationDriftAtom,
	bakedShadowSourceAtom,
	newSceneSettings,
	rawModelDiagonalAtom,
	resetHotspotEditingAtom,
	lookThroughAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom,
	writeSceneSettingsAtom
} from '../../lib/stores/scene-settings-store'

import type { SceneEditSettings } from '../../lib/domain/scene/client/scene-history'
import type { SceneSettings } from '@vctrl/core'

/**
 * Writes a scene's saved settings into the atoms the viewer renders from, and
 * records them as the save baseline.
 *
 * Covers the same atoms `useResetSceneState` does, deliberately: a scene that
 * opens without resetting first (scene to scene, base route to scene) would
 * otherwise keep the previous scene's selected camera and open hotspot.
 */
export function useApplySceneSettings() {
	const writeSceneSettings = useSetAtom(writeSceneSettingsAtom)
	const setModelCameras = useSetAtom(modelCamerasAtom)
	const setAnimationDrift = useSetAtom(animationDriftAtom)
	const setSelectedCameraId = useSetAtom(selectedCameraIdAtom)
	const setViewCameraId = useSetAtom(viewCameraIdAtom)
	const setLookThrough = useSetAtom(lookThroughAtom)
	// The Camera tool's open view belongs to the scene it was opened in.
	const setCameraToolPath = useSetAtom(cameraToolPathAtom)
	const setMaterialVariantPreview = useSetAtom(materialVariantPreviewAtom)
	// Clears the hotspot camera mode with the selection, without restoring:
	// its return camera belongs to the scene that came before.
	const resetHotspotEditing = useSetAtom(resetHotspotEditingAtom)
	const setLastSavedSettings = useSetAtom(lastSavedSettingsAtom)
	const resetSceneHistory = useSetAtom(resetSceneHistoryAtom)
	const rebaseSceneHistory = useSetAtom(rebaseSceneHistoryAtom)

	/**
	 * Puts a scene's settings into the atoms, and starts its undo history.
	 *
	 * `isSavedBaseline` is explicit at both call sites rather than defaulted,
	 * because the two callers disagree and getting it wrong is invisible. A scene
	 * loaded from its route manifest *is* the saved state, so it becomes the
	 * baseline the unsaved-changes check diffs against. A draft restored from
	 * this browser has never been saved at all: adopting it as a baseline makes
	 * `hasUnsavedChanges` false for a scene with no server row, and the Save
	 * button goes dead on the one flow the draft feature exists for.
	 */
	return useCallback(
		(
			settings: SceneSettings,
			{
				isSavedBaseline,
				history
			}: {
				isSavedBaseline: boolean
				/**
				 * `start` for a scene put on screen; `keep` for the scene a first
				 * save just created, which is the one already on screen, edits
				 * and their undo steps included.
				 */
				history: 'keep' | 'start'
			}
		) => {
			// A scene saved before `lighting` opens with the lighting it meant, so
			// the Lighting tool edits it from there and a save writes `lighting`.
			// Only here, in the editor: a server read that filled it would store
			// a frozen copy of the old settings on the next write, and an edit to
			// `environment` or `shadows` would stop showing.
			const edit: SceneEditSettings = {
				...withSceneSettingsDefaults(settings),
				lighting: settings.lighting ?? resolveLighting(settings),
				hotspots: settings.hotspots ?? []
			}
			const { camera } = edit

			writeSceneSettings(edit)
			setAnimationDrift(null)
			// Another scene's settings hold its own cameras: the model's are not
			// imported. A first save keeps the scene on stage, and with it the
			// import's note.
			if (history === 'start') {
				setModelCameras((previous) => ({ ...previous, import: 'none' }))
			}
			// The scene opens on its default camera, which is also the one selected.
			const openingCameraId =
				resolveDefaultSceneCameraId(camera.cameras) ??
				defaultCameraOptions.activeCameraId ??
				'default'
			setSelectedCameraId(openingCameraId)
			setViewCameraId(openingCameraId)
			// Looking through a camera of the scene before ends with it, unwritten.
			setLookThrough(null)
			setCameraToolPath([])
			// The scene opens on the variant it saved, not one looked at before.
			setMaterialVariantPreview(null)
			resetHotspotEditing()
			setLastSavedSettings(
				isSavedBaseline ? { ...edit, hotspots: settings.hotspots } : null
			)
			if (history === 'start') resetSceneHistory()
			else rebaseSceneHistory()
		},
		[
			rebaseSceneHistory,
			resetHotspotEditing,
			resetSceneHistory,
			setAnimationDrift,
			setLastSavedSettings,
			setLookThrough,
			setModelCameras,
			setCameraToolPath,
			setMaterialVariantPreview,
			setSelectedCameraId,
			setViewCameraId,
			writeSceneSettings
		]
	)
}

/**
 * Returns the scene to its defaults.
 *
 * The publisher's stores are created per mount, so this is not about cleaning
 * up after a previous visit. It is for the two transitions inside one visit
 * that leave a scene behind without unmounting anything: an upload, which
 * always starts a new unsaved scene, and going from /publisher/:sceneId back
 * to /publisher, which is the same route.
 */
export function useResetSceneState() {
	const writeSceneSettings = useSetAtom(writeSceneSettingsAtom)
	const setMaterialPreview = useSetAtom(materialPreviewAtom)
	const setMaterialHighlight = useSetAtom(materialHighlightAtom)
	const setMaterialHover = useSetAtom(materialHoverAtom)
	const setMaterialPick = useSetAtom(materialPickAtom)
	const setModelCameras = useSetAtom(modelCamerasAtom)
	const setAnimationDrift = useSetAtom(animationDriftAtom)
	const setSelectedCameraId = useSetAtom(selectedCameraIdAtom)
	const setViewCameraId = useSetAtom(viewCameraIdAtom)
	const setLookThrough = useSetAtom(lookThroughAtom)
	// The Camera tool's open view belongs to the scene it was opened in.
	const setCameraToolPath = useSetAtom(cameraToolPathAtom)
	const setMaterialVariantPreview = useSetAtom(materialVariantPreviewAtom)
	// Clears the hotspot camera mode with the selection, without restoring:
	// its return camera belongs to the scene that came before.
	const resetHotspotEditing = useSetAtom(resetHotspotEditingAtom)
	const setBakedShadowSource = useSetAtom(bakedShadowSourceAtom)
	const setRawModelDiagonal = useSetAtom(rawModelDiagonalAtom)
	const setOptimizationState = useSetAtom(optimizationAtom)
	const setOptimizationRuntime = useSetAtom(optimizationRuntimeAtom)
	const setKeptOriginal = useSetAtom(keptOriginalAtom)
	const setSceneMetaState = useSetAtom(sceneMetaAtom)
	const setLastSavedSettings = useSetAtom(lastSavedSettingsAtom)
	const setLastSavedSceneMeta = useSetAtom(lastSavedSceneMetaAtom)
	const setLastSavedAt = useSetAtom(lastSavedAtAtom)
	const setLastSavedSceneId = useSetAtom(lastSavedSceneIdAtom)
	const resetSceneHistory = useSetAtom(resetSceneHistoryAtom)

	return useCallback(() => {
		writeSceneSettings(newSceneSettings)
		setAnimationDrift(null)
		// An upload sets its import going again after this; anything else does not.
		setModelCameras((previous) => ({ ...previous, import: 'none' }))
		setMaterialPreview(null)
		setMaterialHighlight(null)
		setMaterialHover(null)
		setMaterialPick(null)
		const openingCameraId =
			defaultCameraOptions.activeCameraId ??
			defaultCameraOptions.cameras?.[0]?.cameraId ??
			'default'
		setSelectedCameraId(openingCameraId)
		setViewCameraId(openingCameraId)
		setLookThrough(null)
		setCameraToolPath([])
		setMaterialVariantPreview(null)
		resetHotspotEditing()
		setBakedShadowSource(null)
		setRawModelDiagonal(0)
		setOptimizationState(optimizationInitialState)
		setOptimizationRuntime(optimizationRuntimeInitialState)
		setKeptOriginal(keptOriginalInitialState)
		setSceneMetaState(sceneMetaInitialState)
		setLastSavedSettings(null)
		setLastSavedSceneMeta(null)
		setLastSavedAt(null)
		setLastSavedSceneId(null)
		resetSceneHistory()
	}, [
		resetHotspotEditing,
		resetSceneHistory,
		setAnimationDrift,
		setBakedShadowSource,
		setCameraToolPath,
		setMaterialVariantPreview,
		setKeptOriginal,
		setLastSavedAt,
		setLastSavedSceneId,
		setLastSavedSceneMeta,
		setLastSavedSettings,
		setMaterialPreview,
		setMaterialHighlight,
		setMaterialHover,
		setMaterialPick,
		setLookThrough,
		setModelCameras,
		setOptimizationRuntime,
		setOptimizationState,
		setRawModelDiagonal,
		setSceneMetaState,
		setSelectedCameraId,
		setViewCameraId,
		writeSceneSettings
	])
}
