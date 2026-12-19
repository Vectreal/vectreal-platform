import { atom } from 'jotai'

import {
	defaultBoundsOptions,
	defaultCameraOptions,
	newSceneCameraOptions,
	defaultControlsOptions,
	defaultEnvOptions,
	defaultLighting,
	defaultNormalizationOptions,
	defaultPresentationOptions,
	defaultShadowsOptions
} from '../../constants/viewer-defaults'
import {
	isPairedHotspotCamera,
	resolveDefaultSceneCameraId
} from '../domain/scene/scene-camera'

import type { SceneEditSettings } from '../domain/scene/client/scene-history'
import type { SceneSettingsKey } from '../domain/scene/scene-settings-sections'
import type {
	AnimationReconciliation,
	AnimationSettings,
	BoundsProps,
	CameraConfig,
	CameraProps,
	ControlsProps,
	EnvironmentProps,
	HotspotDefinition,
	LightingSettings,
	MaterialOverride,
	NormalizationOptions,
	ScenePresentationSettings,
	SceneSettings,
	ShadowsProps
} from '@vctrl/core'
import type { BakedShadow, SceneCameraSnapshot } from '@vctrl/viewer'
import type { Getter, PrimitiveAtom, Setter } from 'jotai'

/**
 * Absent until the author turns animation on, and absent means off: a model
 * that carries clips stays still until then. The Animation tool resolves this
 * against the loaded model's clips (`resolveAnimationDraft`) rather than
 * seeding it, so a scene nobody animated never reports itself as edited.
 */
const animationAtom = atom<AnimationSettings | undefined>(undefined)
/**
 * What reconciling a saved animation config against the loaded model changed,
 * so the Animation tool can say so rather than quietly re-pointing the
 * author's tuning. Cleared whenever a scene is opened or reset.
 */
const animationDriftAtom = atom<Pick<
	AnimationReconciliation,
	'added' | 'dropped' | 'remapped'
> | null>(null)
const boundsAtom = atom<BoundsProps>(defaultBoundsOptions)
const cameraAtom = atom<CameraProps>(newSceneCameraOptions)
const selectedCameraIdAtom = atom<string>(
	defaultCameraOptions.activeCameraId ??
		defaultCameraOptions.cameras?.[0]?.cameraId ??
		'default'
)
/**
 * The camera your view last went to, which the editor's viewer stands on
 * (its `activeCameraId`). Held apart from the selection, which only picks the
 * camera the Camera tool edits and draws: selecting a camera does not move
 * your view. In memory only, never saved.
 */
const viewCameraIdAtom = atom<string>(
	defaultCameraOptions.activeCameraId ??
		defaultCameraOptions.cameras?.[0]?.cameraId ??
		'default'
)
/**
 * Looking through a camera: your view is on it, and moving the view moves the
 * camera until Done (or leaving another way) writes it, or Cancel puts it
 * back. Holds what both need: the camera as it was, and where your view was,
 * which it returns to either way. In memory only; null outside the mode.
 */
interface LookThrough {
	cameraId: string
	/** The camera as it was, for Cancel and for Revert after an implicit exit. */
	before: CameraConfig
	/** Your view before, put back on leaving. */
	returnView: null | SceneCameraSnapshot
	returnViewCameraId: string
	returnViewMoved: boolean
}

const lookThroughAtom = atom<LookThrough | null>(null)

const controlsAtom = atom<ControlsProps>(defaultControlsOptions)
const environmentAtom = atom<EnvironmentProps>(defaultEnvOptions)
/**
 * How the scene is lit: what the Lighting tool edits and a save writes. The
 * legacy `environment` and `shadows` stay readable for what only they carry
 * (`shadows.baked`, the persisted ground bake); the viewer draws from this.
 */
const lightingAtom = atom<LightingSettings>(defaultLighting)
const interactionsAtom = atom<SceneSettings['interactions']>(undefined)
const shadowsAtom = atom<ShadowsProps>(defaultShadowsOptions)
const normalizationAtom = atom<NormalizationOptions>(
	defaultNormalizationOptions
)
const presentationAtom = atom<ScenePresentationSettings>(
	defaultPresentationOptions
)
const rawModelDiagonalAtom = atom<number>(0)
const hotspotsAtom = atom<HotspotDefinition[]>([])

/** The author's edits to the model's own materials; none until one is made. */
const materialsAtom = atom<MaterialOverride[]>([])

const activeHotspotIdAtom = atom<string | null>(null)

/**
 * The hotspot whose card the editor holds open on the canvas: the one whose
 * Content view is on screen, written by that view. Null holds every card
 * closed. See `revealedHotspotId` on the viewer.
 */
const heldHotspotCardIdAtom = atom<string | null>(null)

/**
 * Looking through a hotspot's camera in the Camera tool is a mode the author
 * steps into and out of: closing the tool puts back the camera from before.
 *
 * Editing a hotspot never enters it. Placing a marker writes its camera's
 * target, and the viewer applies an edit to the camera it is looking through
 * at once, so standing on that camera while placing jerked the view on every
 * click and drag.
 */
interface HotspotCameraMode {
	returnToCameraId: string
}

const hotspotCameraModeAtom = atom<HotspotCameraMode | null>(null)

/**
 * Leaves the mode, putting back the camera it was entered from. A camera
 * deleted in the meantime gives way to the scene's default.
 */
const exitHotspotCameraAtom = atom(null, (get, set) => {
	const mode = get(hotspotCameraModeAtom)
	if (!mode) return

	const cameras = get(cameraAtom).cameras
	const stillThere = cameras?.some(
		(entry) => entry.cameraId === mode.returnToCameraId
	)
	const returnToCameraId = stillThere
		? mode.returnToCameraId
		: (resolveDefaultSceneCameraId(cameras) ?? mode.returnToCameraId)
	set(hotspotCameraModeAtom, null)
	set(selectedCameraIdAtom, returnToCameraId)
})

/**
 * Outside the Camera tool your view is never on a hotspot's camera: placing a
 * marker writes its camera, and the viewer applies an edit to the camera in
 * view at once, so standing on it jerked the view with every placement. Your
 * view goes to the selected camera instead, which leaving the tool has put
 * back to a scene camera.
 */
const leaveHotspotCameraViewAtom = atom(null, (get, set) => {
	// Looking through it, the view belongs to the mode, which puts it back.
	if (get(lookThroughAtom)) return
	const inView = get(cameraAtom).cameras?.find(
		(entry) => entry.cameraId === get(viewCameraIdAtom)
	)
	if (inView && isPairedHotspotCamera(inView)) {
		set(viewCameraIdAtom, get(selectedCameraIdAtom))
	}
})

/**
 * Picking a camera in the Camera tool. A hotspot's camera enters the mode,
 * keeping the first return camera across hops, so closing the tool puts the
 * author back; a scene camera is a choice that stays, and ends the mode where
 * it is.
 */
const selectCameraAtom = atom(null, (get, set, cameraId: string) => {
	const camera = get(cameraAtom).cameras?.find(
		(entry) => entry.cameraId === cameraId
	)
	// The minted id identifies a hotspot camera saved before the tag existed,
	// and keeps an untagged scene camera a hotspot happens to link a scene
	// camera.
	if (camera && isPairedHotspotCamera(camera)) {
		set(hotspotCameraModeAtom, {
			returnToCameraId:
				get(hotspotCameraModeAtom)?.returnToCameraId ??
				get(selectedCameraIdAtom)
		})
	} else {
		set(hotspotCameraModeAtom, null)
	}
	set(selectedCameraIdAtom, cameraId)
})

/**
 * Starts a scene with nothing selected and no mode, without putting back a
 * camera from the scene that came before.
 */
const resetHotspotEditingAtom = atom(null, (_get, set) => {
	set(hotspotCameraModeAtom, null)
	set(activeHotspotIdAtom, null)
})
// Persisted shadow bake resolved from the loaded scene manifest (a data URL +
// signature), or null when the scene has none. Set during hydration so the viewer
// can render the stored shadow instead of recomputing the bake.
const bakedShadowSourceAtom = atom<BakedShadow | null>(null)

/** Each section's value as its atom holds it, every key required. */
type SceneSettingsValues = {
	[K in SceneSettingsKey]: SceneEditSettings[K]
}

/*
  Mapped over `SceneSettingsValues`, whose keys are all required, rather than
  over `SceneSettings` with `-?`: only then does TypeScript keep a generic key
  tied to its own atom (`SceneSettingsAtoms[K]`) instead of widening to the
  union of every section's atom, which is what lets `writeSection` go without
  a cast.
*/
type SceneSettingsAtoms = {
	[K in keyof SceneSettingsValues]: PrimitiveAtom<SceneSettingsValues[K]>
}

/**
 * Every settings section's atom: the one place the Publisher's store names
 * the sections. Typed as a total record over `SceneSettings`, so a section
 * added to core fails to compile here until it has an atom, and everything
 * that reads or writes "all the settings" (the aggregate below, undo and
 * redo, opening a scene, a new scene) goes through this list instead of
 * naming the sections again.
 */
const sceneSettingsAtoms: SceneSettingsAtoms = {
	animation: animationAtom,
	bounds: boundsAtom,
	camera: cameraAtom,
	controls: controlsAtom,
	environment: environmentAtom,
	lighting: lightingAtom,
	interactions: interactionsAtom,
	shadows: shadowsAtom,
	normalization: normalizationAtom,
	presentation: presentationAtom,
	hotspots: hotspotsAtom,
	materials: materialsAtom
}

// `Object.keys` is typed `string[]`; on this total record the keys are
// exactly `keyof SceneSettings`, so the narrowing is sound.
const sceneSettingsKeys = Object.keys(sceneSettingsAtoms) as Array<
	keyof SceneSettings
>

/** The settings of a new scene, before anything is chosen. */
const newSceneSettings: SceneEditSettings = {
	animation: undefined,
	bounds: defaultBoundsOptions,
	camera: newSceneCameraOptions,
	controls: defaultControlsOptions,
	environment: defaultEnvOptions,
	lighting: defaultLighting,
	interactions: undefined,
	shadows: defaultShadowsOptions,
	normalization: defaultNormalizationOptions,
	presentation: defaultPresentationOptions,
	hotspots: [],
	materials: []
}

/**
 * The scene's settings as the atoms hold them. Annotated rather than built
 * from `sceneSettingsAtoms`, so the compiler checks it: `SceneEditSettings`
 * requires every section, and each value must be its atom's type.
 */
const sceneViewerSettingsAtom = atom((get): SceneEditSettings => ({
	animation: get(animationAtom),
	bounds: get(boundsAtom),
	camera: get(cameraAtom),
	controls: get(controlsAtom),
	environment: get(environmentAtom),
	lighting: get(lightingAtom),
	interactions: get(interactionsAtom),
	shadows: get(shadowsAtom),
	normalization: get(normalizationAtom),
	presentation: get(presentationAtom),
	hotspots: get(hotspotsAtom),
	materials: get(materialsAtom)
}))

/** Writes one section, keeping the key and its value's type together. */
function writeSection<K extends keyof SceneSettingsValues>(
	get: Getter,
	set: Setter,
	key: K,
	value: SceneSettingsValues[K]
) {
	const target = sceneSettingsAtoms[key]
	if (!Object.is(get(target), value)) set(target, value)
}

/** Writes settings into the atoms, skipping every value that is unchanged. */
const writeSceneSettingsAtom = atom(
	null,
	(get, set, settings: SceneEditSettings) => {
		for (const key of sceneSettingsKeys) {
			writeSection(get, set, key, settings[key])
		}
	}
)

export {
	newSceneSettings,
	sceneSettingsAtoms,
	writeSceneSettingsAtom,
	// Vectreal viewer settings atoms
	activeHotspotIdAtom,
	heldHotspotCardIdAtom,
	exitHotspotCameraAtom,
	hotspotCameraModeAtom,
	leaveHotspotCameraViewAtom,
	lookThroughAtom,
	resetHotspotEditingAtom,
	selectCameraAtom,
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
	materialsAtom,
	normalizationAtom,
	presentationAtom,
	rawModelDiagonalAtom,
	selectedCameraIdAtom,
	sceneViewerSettingsAtom,
	shadowsAtom,
	viewCameraIdAtom
}

export type { LookThrough }
