import { atom } from 'jotai'
import { atomWithLazy } from 'jotai/utils'

import {
	amendSceneHistory,
	describeSceneStep,
	emptySceneHistory,
	recordSceneChange,
	redoSceneStep,
	undoSceneStep
} from '../domain/scene/client/scene-history'
import { resolveDefaultSceneCameraId } from '../domain/scene/scene-camera'
import {
	capturedThumbnailFrameAtom,
	sceneMetaAtom
} from './publisher-config-store'
import {
	activeHotspotIdAtom,
	animationAtom,
	boundsAtom,
	cameraAtom,
	controlsAtom,
	environmentAtom,
	heldHotspotCardIdAtom,
	hotspotCameraModeAtom,
	hotspotsAtom,
	interactionsAtom,
	lightingAtom,
	normalizationAtom,
	presentationAtom,
	sceneViewerSettingsAtom,
	selectedCameraIdAtom,
	shadowsAtom,
	viewCameraIdAtom
} from './scene-settings-store'

import type {
	SceneEditContext,
	SceneEditSettings,
	SceneHistory,
	SceneSnapshot
} from '../domain/scene/client/scene-history'
import type { Getter, PrimitiveAtom, Setter } from 'jotai'

/**
 * The Publisher's undo history: steps of the saved scene settings, recorded
 * by one observer (`useSceneHistoryRecorder`) rather than by each writer, so
 * every edit that reaches the saved settings can be taken back. In memory
 * only; opening a scene starts a new one.
 */
const sceneHistoryAtom = atom<SceneHistory>(emptySceneHistory)

const readSceneSnapshot = (get: Getter): SceneSnapshot => ({
	settings: get(sceneViewerSettingsAtom),
	thumbnail: {
		url: get(sceneMetaAtom).thumbnailUrl,
		frame: get(capturedThumbnailFrameAtom)
	}
})

/** Writes settings into the atoms, skipping every value that is unchanged. */
function writeSceneSettings(
	get: Getter,
	set: Setter,
	settings: SceneEditSettings
) {
	const put = <Value>(target: PrimitiveAtom<Value>, value: Value) => {
		if (!Object.is(get(target), value)) set(target, value)
	}
	put(animationAtom, settings.animation)
	put(boundsAtom, settings.bounds)
	put(cameraAtom, settings.camera)
	put(controlsAtom, settings.controls)
	put(environmentAtom, settings.environment)
	put(lightingAtom, settings.lighting)
	put(interactionsAtom, settings.interactions)
	put(shadowsAtom, settings.shadows)
	put(normalizationAtom, settings.normalization)
	put(presentationAtom, settings.presentation)
	put(hotspotsAtom, settings.hotspots)
}

/**
 * Puts a step's scene on screen. The selection is not part of a step, so a
 * camera or hotspot an undo removed gives way to the default camera or to
 * none, the way deleting it does.
 */
function restoreSceneSnapshot(
	get: Getter,
	set: Setter,
	snapshot: SceneSnapshot
) {
	writeSceneSettings(get, set, snapshot.settings)

	const { url, frame } = snapshot.thumbnail
	if (get(sceneMetaAtom).thumbnailUrl !== url) {
		set(sceneMetaAtom, (previous) => ({ ...previous, thumbnailUrl: url }))
	}
	if (get(capturedThumbnailFrameAtom) !== frame) {
		set(capturedThumbnailFrameAtom, frame)
	}

	const cameras = snapshot.settings.camera.cameras
	const hasCamera = (cameraId: string) =>
		!cameras || cameras.some((entry) => entry.cameraId === cameraId)
	const fallbackCameraId = resolveDefaultSceneCameraId(cameras)
	if (fallbackCameraId) {
		if (!hasCamera(get(selectedCameraIdAtom))) {
			set(hotspotCameraModeAtom, null)
			set(selectedCameraIdAtom, fallbackCameraId)
		}
		if (!hasCamera(get(viewCameraIdAtom))) {
			set(viewCameraIdAtom, fallbackCameraId)
		}
	}
	const hasHotspot = (hotspotId: null | string) =>
		hotspotId === null ||
		snapshot.settings.hotspots.some((hotspot) => hotspot.id === hotspotId)
	if (!hasHotspot(get(activeHotspotIdAtom))) set(activeHotspotIdAtom, null)
	if (!hasHotspot(get(heldHotspotCardIdAtom))) set(heldHotspotCardIdAtom, null)
}

/**
 * What has to reach the history before an undo or redo: edits panels hold
 * back for a moment (the Lighting panel's slider commit), and the recorder's
 * change waiting for its microtask. Per store, created when first read.
 */
const pendingSceneEditsAtom = atomWithLazy(() => ({
	drafts: new Set<() => void>(),
	record: null as (() => void) | null
}))

/** Takes in the scene as it is now; see `recordSceneChange`. */
const recordSceneChangeAtom = atom(
	null,
	(get, set, context: SceneEditContext) => {
		set(
			sceneHistoryAtom,
			recordSceneChange(get(sceneHistoryAtom), readSceneSnapshot(get), context)
		)
	}
)

/**
 * Starts a new history from the scene on screen. Called wherever a scene is
 * put on screen whole (opened, restored from a draft, reset for an upload)
 * and after an upload's own opening view, which is where its scene begins.
 */
const resetSceneHistoryAtom = atom(null, (get, set) => {
	set(sceneHistoryAtom, {
		...emptySceneHistory,
		present: readSceneSnapshot(get)
	})
})

/**
 * Takes the scene on screen as the present without starting over: for the
 * same scene put back on screen as the server stored it, whose values match
 * what is there, so nothing it rewrote is a step.
 */
const rebaseSceneHistoryAtom = atom(null, (get, set) => {
	set(sceneHistoryAtom, {
		...get(sceneHistoryAtom),
		present: readSceneSnapshot(get)
	})
})

/**
 * A write to the saved settings that is not the author's edit, applied to the
 * scene and to every step alike, so it is neither a step nor undone by one.
 * The transform runs on each snapshot, so it must describe the change, not
 * carry a finished value: "point renamed clips at their new names", not
 * "these are the clips".
 */
const amendSceneHistoryAtom = atom(
	null,
	(get, set, transform: (settings: SceneEditSettings) => SceneEditSettings) => {
		writeSceneSettings(get, set, transform(get(sceneViewerSettingsAtom)))
		set(sceneHistoryAtom, amendSceneHistory(get(sceneHistoryAtom), transform))
	}
)

/** Takes back the last step. Returns what it took back, or null. */
const undoSceneEditAtom = atom(null, (get, set): null | string => {
	const result = undoSceneStep(get(sceneHistoryAtom))
	if (!result) return null
	set(sceneHistoryAtom, result.history)
	restoreSceneSnapshot(get, set, result.step.before)
	return describeSceneStep(result.step)
})

/** Puts back the last step taken back. Returns what it put back, or null. */
const redoSceneEditAtom = atom(null, (get, set): null | string => {
	const result = redoSceneStep(get(sceneHistoryAtom))
	if (!result) return null
	set(sceneHistoryAtom, result.history)
	restoreSceneSnapshot(get, set, result.step.after)
	return describeSceneStep(result.step)
})

/** What Undo would take back, or null when there is nothing. */
const nextUndoLabelAtom = atom((get) => {
	const step = get(sceneHistoryAtom).past.at(-1)
	return step ? describeSceneStep(step) : null
})

/** What Redo would put back, or null when there is nothing. */
const nextRedoLabelAtom = atom((get) => {
	const step = get(sceneHistoryAtom).future[0]
	return step ? describeSceneStep(step) : null
})

export {
	amendSceneHistoryAtom,
	nextRedoLabelAtom,
	nextUndoLabelAtom,
	pendingSceneEditsAtom,
	rebaseSceneHistoryAtom,
	recordSceneChangeAtom,
	redoSceneEditAtom,
	resetSceneHistoryAtom,
	sceneHistoryAtom,
	undoSceneEditAtom
}
