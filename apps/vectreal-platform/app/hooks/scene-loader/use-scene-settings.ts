import { resolveLighting } from '@vctrl/core'
import { useSetAtom } from 'jotai/react'
import { useCallback } from 'react'

import {
	defaultBoundsOptions,
	defaultCameraOptions,
	newSceneCameraOptions,
	defaultControlsOptions,
	defaultEnvOptions,
	defaultLighting,
	defaultNormalizationOptions,
	defaultPresentationOptions,
	defaultShadowsOptions,
	withSceneSettingsDefaults
} from '../../constants/viewer-defaults'
import { resolveDefaultSceneCameraId } from '../../lib/domain/scene/scene-camera'
import {
	lastSavedSceneIdAtom,
	lastSavedSceneMetaAtom,
	lastSavedSettingsAtom,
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
	animationAtom,
	animationDriftAtom,
	bakedShadowSourceAtom,
	boundsAtom,
	cameraAtom,
	controlsAtom,
	environmentAtom,
	hotspotsAtom,
	interactionsAtom,
	lightingAtom,
	normalizationAtom,
	presentationAtom,
	rawModelDiagonalAtom,
	resetHotspotEditingAtom,
	lookThroughAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom,
	shadowsAtom
} from '../../lib/stores/scene-settings-store'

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
	const setAnimation = useSetAtom(animationAtom)
	const setAnimationDrift = useSetAtom(animationDriftAtom)
	const setBounds = useSetAtom(boundsAtom)
	const setEnv = useSetAtom(environmentAtom)
	const setLighting = useSetAtom(lightingAtom)
	const setInteractions = useSetAtom(interactionsAtom)
	const setCamera = useSetAtom(cameraAtom)
	const setControls = useSetAtom(controlsAtom)
	const setShadows = useSetAtom(shadowsAtom)
	const setNormalization = useSetAtom(normalizationAtom)
	const setPresentation = useSetAtom(presentationAtom)
	const setHotspots = useSetAtom(hotspotsAtom)
	const setSelectedCameraId = useSetAtom(selectedCameraIdAtom)
	const setViewCameraId = useSetAtom(viewCameraIdAtom)
	const setLookThrough = useSetAtom(lookThroughAtom)
	// The Camera tool's open view belongs to the scene it was opened in.
	const setCameraToolPath = useSetAtom(cameraToolPathAtom)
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
			const {
				bounds,
				environment,
				camera,
				controls,
				shadows,
				normalization,
				presentation
			} = withSceneSettingsDefaults(settings)
			// A scene saved before `lighting` opens with the lighting it meant, so
			// the Lighting tool edits it from there and a save writes `lighting`.
			// Only here, in the editor: a server read that filled it would store
			// a frozen copy of the old settings on the next write, and an edit to
			// `environment` or `shadows` would stop showing.
			const lighting = settings.lighting ?? resolveLighting(settings)

			setAnimation(settings.animation)
			setAnimationDrift(null)
			setBounds(bounds)
			setEnv(environment)
			setLighting(lighting)
			setInteractions(settings.interactions)
			setCamera(camera)
			setControls(controls)
			setShadows(shadows)
			setNormalization(normalization)
			setPresentation(presentation)
			setHotspots(settings.hotspots ?? [])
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
			resetHotspotEditing()
			setLastSavedSettings(
				isSavedBaseline
					? {
							animation: settings.animation,
							bounds,
							environment,
							lighting,
							interactions: settings.interactions,
							camera,
							controls,
							shadows,
							normalization,
							presentation,
							hotspots: settings.hotspots
						}
					: null
			)
			if (history === 'start') resetSceneHistory()
			else rebaseSceneHistory()
		},
		[
			rebaseSceneHistory,
			resetHotspotEditing,
			resetSceneHistory,
			setAnimation,
			setAnimationDrift,
			setBounds,
			setCamera,
			setControls,
			setEnv,
			setHotspots,
			setInteractions,
			setLastSavedSettings,
			setLighting,
			setNormalization,
			setPresentation,
			setLookThrough,
			setCameraToolPath,
			setSelectedCameraId,
			setShadows,
			setViewCameraId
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
	const setAnimation = useSetAtom(animationAtom)
	const setAnimationDrift = useSetAtom(animationDriftAtom)
	const setBounds = useSetAtom(boundsAtom)
	const setEnv = useSetAtom(environmentAtom)
	const setLighting = useSetAtom(lightingAtom)
	const setInteractions = useSetAtom(interactionsAtom)
	const setCamera = useSetAtom(cameraAtom)
	const setControls = useSetAtom(controlsAtom)
	const setShadows = useSetAtom(shadowsAtom)
	const setNormalization = useSetAtom(normalizationAtom)
	const setPresentation = useSetAtom(presentationAtom)
	const setHotspots = useSetAtom(hotspotsAtom)
	const setSelectedCameraId = useSetAtom(selectedCameraIdAtom)
	const setViewCameraId = useSetAtom(viewCameraIdAtom)
	const setLookThrough = useSetAtom(lookThroughAtom)
	// The Camera tool's open view belongs to the scene it was opened in.
	const setCameraToolPath = useSetAtom(cameraToolPathAtom)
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
	const setLastSavedSceneId = useSetAtom(lastSavedSceneIdAtom)
	const resetSceneHistory = useSetAtom(resetSceneHistoryAtom)

	return useCallback(() => {
		setAnimation(undefined)
		setAnimationDrift(null)
		setBounds(defaultBoundsOptions)
		setEnv(defaultEnvOptions)
		setLighting(defaultLighting)
		setInteractions(undefined)
		setCamera(newSceneCameraOptions)
		setControls(defaultControlsOptions)
		setShadows(defaultShadowsOptions)
		setNormalization(defaultNormalizationOptions)
		setPresentation(defaultPresentationOptions)
		setHotspots([])
		const openingCameraId =
			defaultCameraOptions.activeCameraId ??
			defaultCameraOptions.cameras?.[0]?.cameraId ??
			'default'
		setSelectedCameraId(openingCameraId)
		setViewCameraId(openingCameraId)
		setLookThrough(null)
		setCameraToolPath([])
		resetHotspotEditing()
		setBakedShadowSource(null)
		setRawModelDiagonal(0)
		setOptimizationState(optimizationInitialState)
		setOptimizationRuntime(optimizationRuntimeInitialState)
		setKeptOriginal(keptOriginalInitialState)
		setSceneMetaState(sceneMetaInitialState)
		setLastSavedSettings(null)
		setLastSavedSceneMeta(null)
		setLastSavedSceneId(null)
		resetSceneHistory()
	}, [
		resetHotspotEditing,
		resetSceneHistory,
		setAnimation,
		setAnimationDrift,
		setBakedShadowSource,
		setBounds,
		setCamera,
		setControls,
		setEnv,
		setLighting,
		setHotspots,
		setInteractions,
		setKeptOriginal,
		setLastSavedSceneId,
		setLastSavedSceneMeta,
		setLastSavedSettings,
		setNormalization,
		setOptimizationRuntime,
		setOptimizationState,
		setPresentation,
		setRawModelDiagonal,
		setSceneMetaState,
		setLookThrough,
		setCameraToolPath,
		setSelectedCameraId,
		setViewCameraId,
		setShadows
	])
}
