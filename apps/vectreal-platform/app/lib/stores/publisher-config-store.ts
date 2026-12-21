import {
	loadedEnvironmentQuality,
	resolveEnvironmentFiles,
	resolveLighting
} from '@vctrl/core'
import { atom } from 'jotai'
import { selectAtom } from 'jotai/utils'

import { EDITOR_CONTROLS } from '../../constants/viewer-defaults'
import { resolveDefaultSceneCameraId } from '../domain/scene/scene-camera'
import {
	activeHotspotIdAtom,
	cameraAtom,
	controlsAtom,
	environmentAtom,
	exitHotspotCameraAtom,
	lightingAtom,
	lookThroughAtom,
	selectCameraAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom
} from './scene-settings-store'

import type { SceneCurrentLocation } from '../../types/api'
import type {
	CapturedThumbnailFrame,
	ProcessState,
	SceneMetaState,
	VisitorControl
} from '../../types/publisher-config'
import type { SaveLocationTarget } from '../../types/publisher-scene'
import type {
	PublishExportOutcome,
	PublishExportProgress,
	StudioFinishPlan
} from '../../workers/publish-export.worker.types'
import type { StudioFinishFailure } from '../domain/scene/client/studio-finish-reasons'
import type { MaterialPatch } from '../domain/scene/material-edit'
import type { MaterialDrag } from '../domain/scene/material-preview'
import type {
	LocalLightPick,
	LocalLightPlacementRequest
} from '../domain/scene/scene-local-light-placement'
import type { UvCheckMode } from '../domain/scene/uv-checker'
import type {
	EnvironmentQuality,
	LightingSettings,
	SceneLightRole,
	SceneSettings
} from '@vctrl/core'
import type { ModelFile } from '@vctrl/hooks/use-load-model'
import type { ModelCamera } from '@vctrl/viewer'
import type { LightBalloonTurn, LocalLightMove } from '@vctrl/viewer'
import type { CameraLimitsFocus, SceneCameraSnapshot } from '@vctrl/viewer'
import type { Getter } from 'jotai'
import type { Object3D } from 'three'

/**
 * Publisher UI preferences. Deliberately holds no load lifecycle: whether a
 * model is on screen, arriving, or failed is the loader's `status`, and keeping
 * a second copy here is what used to let the chrome and the canvas disagree.
 */
const processInitialState: ProcessState = {
	mode: 'optimize',
	activeComposeTool: 'lighting',
	showSidebar: false,
	showPublishPanel: false,
	isSaving: false,
	hasUnsavedChanges: false
}
const sceneMetaInitialState: SceneMetaState = {
	name: '',
	description: '',
	thumbnailUrl: ''
}
const processAtom = atom<ProcessState>(processInitialState)
// Deliberately not persisted. A second publisher tab writing the same storage
// key would blank this tab's name and thumbnail mid-edit.
const sceneMetaAtom = atom<SceneMetaState>(sceneMetaInitialState)
// Which frame the capture in `sceneMetaAtom` painted. Kept beside the meta
// rather than in it, because the meta is what a save sends to the server.
const capturedThumbnailFrameAtom = atom<CapturedThumbnailFrame | null>(null)

/**
 * A material field being dragged in the Materials tool, shown on the model
 * before it becomes an edit. Cleared when the drag ends, whether or not it
 * became one.
 */
const materialPreviewAtom = atom<MaterialDrag | null>(null)

/**
 * The source material (its place in the source's list) pointed out on the
 * model: the row under the pointer or focus in the Materials tool, or the
 * material a click on the model just picked.
 */
const materialHighlightAtom = atom<number | null>(null)

/**
 * The source material under the pointer on the model while the Materials tool
 * is open: what a click there would pick. Lit more softly than the highlight,
 * which outranks it.
 */
const materialHoverAtom = atom<number | null>(null)

/**
 * The source material a click on the model picked, for the Materials tool to
 * open. An object, so a second pick of the same material is a change too.
 */
const materialPickAtom = atom<{ place: number } | null>(null)

/**
 * The material variant the Variants tool shows on the stage in place of the
 * one the scene opens on, while the author looks at it. Null shows the saved
 * one; `{ variant: null }` shows the model's own materials. Never saved.
 */
const materialVariantPreviewAtom = atom<{ variant: string | null } | null>(null)

/**
 * The material variants of the model on the stage and the one it shows now,
 * as the viewer last reported them (`material_variant_changed`): the names a
 * visitor's viewer offers, and the preview, the saved one or one a visitor's
 * picker on the stage chose. `variant` is null while it shows the model's own
 * materials.
 */
const NO_STAGE_MATERIAL_VARIANTS = {
	variant: null,
	variants: []
} as const satisfies StageMaterialVariants

interface StageMaterialVariants {
	variant: string | null
	variants: readonly string[]
}

const stageMaterialVariantsAtom = atom<StageMaterialVariants>(
	NO_STAGE_MATERIAL_VARIANTS
)

/**
 * What the Materials tool's Check UVs shows on the model in place of its
 * materials, or null while it is off. The editor scene turns it off as the
 * tool closes.
 */
const uvCheckAtom = atom<UvCheckMode | null>(null)

/**
 * Whether the viewer draws a studio finish in place of the model now, which
 * is what Check UVs' Finish checker measures. Set by the publisher route,
 * the one place that knows: a finish the author shows is held back while a
 * clip poses the model, and a held compare draws over it.
 */
const isFinishDisplayedAtom = atom(false)

/**
 * A material's edits copied in the Materials tool, to paste onto others. Kept
 * for the session, so edits can be carried from one scene to the next.
 */
const materialClipboardAtom = atom<MaterialPatch | null>(null)

// Last-saved baselines. Atoms rather than component state so they survive a
// route transition between /publisher and /publisher/:sceneId, which does not
// remount the page.
const lastSavedSettingsAtom = atom<SceneSettings | null>(null)
const lastSavedSceneMetaAtom = atom<SceneMetaState | null>(null)

// The scene ID most recently committed to the DB. The publish panel reads it so
// its actions target the just-saved scene during the window before the route
// param catches up, rather than triggering a second save.
const lastSavedSceneIdAtom = atom<string | null>(null)

// The scene and model whose opening frame the viewer has settled on, as it
// reports with `initial_framing_completed`. The first-open fill waits for it:
// before then a thumbnail capture would paint a frame the scene never opens
// into. The model is kept because a previous scene's model can still frame
// after the route has moved on.
const openingFramedAtom = atom<{
	sceneId: string | null
	file: ModelFile | null
} | null>(null)

// The scene the publisher is editing. Seeded from the route and cleared when a
// dropped file starts a new unsaved scene, which is what keeps first-save
// gating deterministic after a previous upload was saved.
const currentSceneIdAtom = atom<string | null>(null)

// Save location atoms - not persisted to storage, initialized from loader data each session
const saveLocationAtom = atom<SaveLocationTarget>({
	targetProjectId: undefined,
	targetFolderId: null
})

const currentLocationAtom = atom<SceneCurrentLocation>({
	projectId: null,
	projectName: null,
	folderId: null,
	folderName: null
})

/**
 * The organization's per-scene byte limit (storage_bytes_per_scene), seeded from
 * the publisher loader. `null` means unlimited (or an unauthenticated guest).
 */
const maxSceneBytesAtom = atom<number | null>(null)

const showSidebarAtom = selectAtom(processAtom, (state) => state.showSidebar)

const toolSidebarStateAtom = selectAtom(
	processAtom,
	(state) => ({
		activeComposeTool: state.activeComposeTool,
		mode: state.mode,
		showSidebar: state.showSidebar
	}),
	(a, b) =>
		a.activeComposeTool === b.activeComposeTool &&
		a.mode === b.mode &&
		a.showSidebar === b.showSidebar
)

/**
 * The compose tool whose panel is actually open, or null when none is.
 *
 * `activeComposeTool` on its own answers a different question: which tool is
 * *selected*. It is never null, it defaults to `lighting` before the author
 * has opened anything, and closing a drawer flips `showSidebar` while leaving it
 * exactly where it was. So a scene affordance that reads it directly stays live
 * after the tool that owns it has closed - the tool bar stops highlighting the
 * button while the canvas goes on offering the tool's gizmo.
 *
 * That predicate already existed twice, written by hand: the rail's own
 * `value === activeComposeTool && showSidebar`, and a scene affordance's
 * copy of it. The hotspot editor wrote a third version that omitted
 * `showSidebar`, which is exactly the drift a shared derivation prevents. Scene
 * affordances read this; nothing reads `activeComposeTool` to mean "active".
 *
 * `mode` is in the test because these are *compose* tools: leaving optimize mode
 * showing a compose tool's in-scene handles is the same category of leak.
 */
const openComposeToolAtom = selectAtom(processAtom, (state) =>
	state.mode === 'compose' && state.showSidebar ? state.activeComposeTool : null
)

const showPublishPanelAtom = selectAtom(
	processAtom,
	(state) => state.showPublishPanel
)

const isSavingAtom = selectAtom(processAtom, (state) => state.isSaving)
const hasUnsavedChangesAtom = selectAtom(
	processAtom,
	(state) => state.hasUnsavedChanges
)

// Editor mode atoms - not persisted, reset on each session

/**
 * Preview mode, read-only from outside: `enterPreviewModeAtom` and
 * `exitPreviewModeAtom` are its only writers.
 *
 * Entering closes every panel and remembers what was open; exiting puts it
 * back. Both halves live here, beside the state they change, which is what
 * lets the tool bar enter preview from any tool.
 *
 * The camera is part of that. Preview shows the scene as a visitor first sees
 * it, so your view goes to the default camera, and the camera it was on (often
 * a hotspot's, which the preview picker does not list) comes back on exit.
 */
const previewModeStateAtom = atom<{
	active: boolean
	returnTo: null | Pick<
		ProcessState,
		'mode' | 'activeComposeTool' | 'showSidebar' | 'showPublishPanel'
	>
	/** The camera your view was on (`viewCameraIdAtom`), put back on exit. */
	returnViewCameraId: null | string
	/** Where the author was looking, put back on exit. */
	returnView: null | SceneCameraSnapshot
	/** Whether that view had moved away from the camera it was on. */
	returnViewMoved: boolean
}>({
	active: false,
	returnTo: null,
	returnViewCameraId: null,
	returnView: null,
	returnViewMoved: false
})

/**
 * Whether the author has moved the editor view away from the camera it last
 * went to (orbit, zoom, pan, double-click, the view cube). Arriving at a
 * camera ends it; until then the Camera tool offers to save the view, and the
 * view has its own lens (`EDITOR_VIEW_FOV`, eased in by `EditorViewTracker`).
 */
const viewMovedAtom = atom(false)

/** How many times the viewer has arrived at a camera (`viewArrivedAtom`). */
const viewArrivalsAtom = atom(0)

/**
 * The viewer arrived at a camera (`camera_changed`): the view is on it, with
 * its lens, and any input under way when it set off is no longer moving it.
 */
const viewArrivedAtom = atom(null, (_get, set, cameraId: string) => {
	set(viewCameraIdAtom, cameraId)
	set(viewMovedAtom, false)
	set(viewArrivalsAtom, (count) => count + 1)
})

const isPreviewModeAtom = atom((get) => get(previewModeStateAtom).active)

/**
 * Whether the Publish view (Publish settings) is the publish panel's open
 * view. Written by that panel, which owns the view's path.
 */
const publishViewOpenAtom = atom(false)

/**
 * The visitor control whose row in Publish › What visitors see is pointed at
 * or focused, which the stage outlines on the canvas.
 */
const litVisitorControlAtom = atom<VisitorControl | null>(null)

/**
 * Whether the Publish view is on screen: its panel open on that view. The
 * stage then narrows to the canvas beside the panel and the editor's own
 * chrome there steps aside, so the visitor controls sit where visitors see
 * them.
 */
const publishViewShowingAtom = atom(
	(get) => get(processAtom).showPublishPanel && get(publishViewOpenAtom)
)

/**
 * Whether the stage shows the scene at a phone's shape (`PHONE_FRAME_ASPECT`),
 * so an author setting up cameras sees what a phone held upright gets. The
 * viewer really renders at that shape, so each camera fits it as on a phone.
 * The author's own view of the editor, so it is not saved with the scene and
 * not part of its history.
 */
const phoneFrameAtom = atom(false)

/**
 * Whether the canvas draws the published viewer's visitor controls: in
 * Preview, and while the Publish view shows, where What visitors see points
 * at them. One answer, so the props that draw each control cannot disagree on
 * when the author is looking as a visitor.
 */
const showsVisitorChromeAtom = atom(
	(get) => get(isPreviewModeAtom) || get(publishViewShowingAtom)
)

const enterPreviewModeAtom = atom(
	null,
	(get, set, returnView: null | SceneCameraSnapshot = null) => {
		if (get(previewModeStateAtom).active) return
		// Out of the hotspot camera mode first, as closing the Camera tool does.
		set(exitHotspotCameraAtom)
		const { mode, activeComposeTool, showSidebar, showPublishPanel } =
			get(processAtom)
		set(previewModeStateAtom, {
			active: true,
			returnTo: { mode, activeComposeTool, showSidebar, showPublishPanel },
			returnViewCameraId: get(viewCameraIdAtom),
			returnView,
			returnViewMoved: get(viewMovedAtom)
		})
		set(processAtom, (prev) => ({
			...prev,
			showSidebar: false,
			showPublishPanel: false
		}))
		const defaultCameraId = resolveDefaultSceneCameraId(get(cameraAtom).cameras)
		if (defaultCameraId) set(viewCameraIdAtom, defaultCameraId)
	}
)

/**
 * Leaves preview, putting your view's camera back and handing back the view
 * entering it recorded, if any, and whether it had moved off that camera, for
 * `usePreviewToggle` to put back.
 */
const exitPreviewModeAtom = atom(
	null,
	(get, set): null | { view: SceneCameraSnapshot; viewMoved: boolean } => {
		const {
			active,
			returnTo,
			returnViewCameraId,
			returnView,
			returnViewMoved
		} = get(previewModeStateAtom)
		if (!active) return null
		set(previewModeStateAtom, {
			active: false,
			returnTo: null,
			returnViewCameraId: null,
			returnView: null,
			returnViewMoved: false
		})
		if (returnTo) {
			set(processAtom, (prev) => ({ ...prev, ...returnTo }))
		}
		if (returnViewCameraId) set(viewCameraIdAtom, returnViewCameraId)
		return returnView ? { view: returnView, viewMoved: returnViewMoved } : null
	}
)

/**
 * How the Publisher's viewport moves. The scene's interaction settings shape
 * the published experience, so they apply in preview; the editor always moves
 * freely (`EDITOR_CONTROLS`).
 */
const viewportControlsAtom = atom((get) =>
	get(isPreviewModeAtom) ? get(controlsAtom) : EDITOR_CONTROLS
)

/**
 * The camera limit the author is setting in the selected camera's Limits:
 * the control under the pointer or keyboard focus, and the limit a slider is
 * being moved to. The editor's viewport draws it (`cameraLimitsFocus` on the
 * viewer); null while no Limits control is in use.
 */
const cameraLimitsFocusAtom = atom<Omit<CameraLimitsFocus, 'cameraId'> | null>(
	null
)

/**
 * Which of the Camera tool's views is open: `[]` the camera list, then
 * `'camera'` for the selected camera's detail and `'limits'` for its Limits.
 * The panel holds it while it is mounted, and the editor draws the selected
 * camera only while one of those two is open (`cameraDrawingCameraId`).
 */
const cameraToolPathAtom = atom<string[]>([])
/**
 * The cameras the model on stage carries, as the viewer last reported them,
 * and how far the open that may import them has come. Only an upload's open
 * imports them, once: `loading` while it loads (an upload reports them
 * during its ingest, then resets the scene), `ready` once the new scene
 * stands, `done` once they are in it. Any other load (a saved scene, a draft,
 * a failed open that puts the previous model back) never reaches `ready`, and
 * putting a scene's settings on stage or resetting it sets `none`.
 */
const modelCamerasAtom = atom<{
	cameras: ModelCamera[]
	/** Whether the model on stage has reported since the open began. */
	reported: boolean
	import: 'none' | 'loading' | 'ready' | 'done'
}>({ cameras: [], reported: false, import: 'none' })

/**
 * The camera the editor may draw: the selected one, while its detail or
 * Limits view is open in the Camera tool, outside Preview and Look through
 * (from inside the camera there is nothing to see). Null otherwise, so no
 * drawing outlives the view it belongs to.
 */
const cameraDrawingCameraId = (get: Getter) => {
	const view = get(cameraToolPathAtom).at(-1)
	if (view !== 'camera' && view !== 'limits') return null
	if (get(openComposeToolAtom) !== 'camera-controls') return null
	if (get(isPreviewModeAtom) || get(lookThroughAtom)) return null
	return get(selectedCameraIdAtom) || null
}

/**
 * What the Limits view draws (`cameraLimitsFocus` on the viewer): the limit
 * in use, on the selected camera, while that view is open.
 */
const cameraLimitsDrawingAtom = atom((get) => {
	const cameraId = cameraDrawingCameraId(get)
	const focus = get(cameraLimitsFocusAtom)
	return cameraId && focus && get(cameraToolPathAtom).at(-1) === 'limits'
		? { ...focus, cameraId }
		: null
})

/**
 * The camera drawn as a body and cone (`shownCameraId` on the viewer): the
 * selected one while its detail or Limits view is open and your view is off
 * it. One drawing at a time: while a limit is being drawn, it owns the camera.
 */
const shownCameraIdAtom = atom((get) => {
	const cameraId = cameraDrawingCameraId(get)
	if (!cameraId || get(cameraLimitsDrawingAtom)) return null
	const isViewOff = get(viewMovedAtom) || get(viewCameraIdAtom) !== cameraId
	return isViewOff ? cameraId : null
})

/**
 * The shown camera's property a sidebar control is being dragged on right
 * now (`'fov'` for Field of view), so the scene draws its guide whole until
 * the drag lets go. Null otherwise.
 */
const activeCameraPropertyAtom = atom<'fov' | null>(null)

/**
 * Every camera the editor draws small while the Camera tool is open
 * (`cameraGizmos` on the viewer), outside Preview and Look through, with the
 * selected one, hotspot cameras among them. Not the camera your view is on,
 * which you look through until you move off it. The highlighted one is the
 * camera drawn with its handles. None while Pick a point is armed.
 */
const cameraGizmosAtom = atom((get) => {
	if (get(openComposeToolAtom) !== 'camera-controls') return null
	if (get(isPreviewModeAtom) || get(lookThroughAtom)) return null
	// Pick a point takes the next click in the scene.
	if (get(cameraAimArmedAtom)) return null
	const viewId = get(viewMovedAtom) ? null : get(viewCameraIdAtom)
	// The Limits view draws its camera itself; a click there would leave it.
	const limitsId = get(cameraLimitsDrawingAtom)?.cameraId
	const cameraIds = (get(cameraAtom).cameras ?? [])
		.filter((entry) => entry.cameraId !== viewId && entry.cameraId !== limitsId)
		.map((entry) => entry.cameraId)
	// Orange only while its handles are drawn: a camera merely selected in
	// the list is grey and takes a click like the others.
	return { cameraIds, selectedId: get(shownCameraIdAtom) }
})

/**
 * A click on a camera's small drawing: selects it as the Camera tool's list
 * does, and opens its detail, leaving your view where it is so the camera
 * stays drawn to move.
 */
const selectCameraInSceneAtom = atom(null, (_get, set, cameraId: string) => {
	set(selectCameraAtom, cameraId)
	set(cameraToolPathAtom, ['camera'])
})

/**
 * A camera the Camera tool should open on, left by a link from another tool
 * and taken by the Camera tool's panel as it mounts.
 */
const cameraToolOpenRequestAtom = atom<null | string>(null)

/**
 * Switches to the Camera tool drilled into one camera, so a camera another
 * tool points at is edited where cameras are edited. Your view stays where it
 * is; the camera is drawn in the scene.
 *
 * Selected the way the Camera tool selects, so a hotspot's camera enters the
 * hotspot camera mode and closing the Camera tool puts back the camera the
 * author was on.
 */
const openCameraInCameraToolAtom = atom(null, (_get, set, cameraId: string) => {
	set(selectCameraAtom, cameraId)
	set(cameraToolOpenRequestAtom, cameraId)
	set(processAtom, (prev) => ({
		...prev,
		mode: 'compose',
		activeComposeTool: 'camera-controls',
		showSidebar: true,
		showPublishPanel: false
	}))
})

/**
 * A marker clicked in the editor opens the Hotspot tool on that hotspot. The
 * view stays where it is: the editor never gives a marker the visitor's
 * behavior; preview does.
 */
const openHotspotInHotspotToolAtom = atom(
	null,
	(_get, set, hotspotId: string) => {
		set(processAtom, (prev) => ({
			...prev,
			mode: 'compose',
			activeComposeTool: 'hotspots',
			showSidebar: true,
			showPublishPanel: false
		}))
		set(activeHotspotIdAtom, hotspotId)
	}
)

const isClickToPlaceActiveAtom = atom(false)

/**
 * What the next click on the model does for the local lights while the
 * Lighting tool is open: place a new light of a type, move a light there, or
 * aim a Spot at it. Null when a click on the model only orbits.
 */
const localLightPlacementAtom = atom<LocalLightPlacementRequest | null>(null)
/**
 * A click on the model the armed placement caught, waiting for the Lighting
 * panel to apply it through its draft: written straight to the lighting, it
 * would race a slider edit still waiting to settle and one would be lost.
 */
const localLightPickAtom = atom<LocalLightPick | null>(null)
/**
 * The local light whose view is open in the Lighting panel, set by the panel,
 * which also clears it when it goes.
 */
const openLocalLightIdAtom = atom<string | null>(null)
/**
 * The local light whose handles the viewer draws (`shownLocalLightId`): the
 * open one, while the Lighting tool is the open tool, so a drawer closing or
 * a switch to another tool takes the handles away at once.
 */
const shownLocalLightIdAtom = atom((get) =>
	get(openComposeToolAtom) === 'lighting' ? get(openLocalLightIdAtom) : null
)
/**
 * A drag of the shown light's handles, waiting for the Lighting panel to
 * apply it through its draft, as a click on the model is
 * (`localLightPickAtom`). Each move holds where the light now is, so a move
 * that replaces one not yet applied loses nothing.
 */
const localLightMoveAtom = atom<{ id: string; move: LocalLightMove } | null>(
	null
)
/**
 * What the Lighting panel shows, for the light balloon to draw: its draft of
 * the lighting (`useLightingDraft`), which runs ahead of the scene while a
 * drag waits to settle, so the knobs follow the pointer, and the studio
 * light whose view is open. Set by the panel, null while it is closed.
 */
const lightingPanelStateAtom = atom<{
	lighting: LightingSettings
	openRole: SceneLightRole | null
} | null>(null)
/**
 * Whether the editor draws the light balloon (`lightBalloon` on the viewer):
 * while the Lighting tool is open, outside Preview and Look through.
 */
const isLightBalloonShownAtom = atom(
	(get) =>
		get(openComposeToolAtom) === 'lighting' &&
		!get(isPreviewModeAtom) &&
		!get(lookThroughAtom)
)
/**
 * A drag of a studio light's knob on the balloon, or of a Turn grip, waiting
 * for the Lighting panel to apply it through its draft, as a local light's
 * drag is (`localLightMoveAtom`). Each holds where the light or the turn now
 * is, so one that replaces another not yet applied loses nothing.
 */
const balloonLightTurnAtom = atom<{
	role: SceneLightRole
	turn: LightBalloonTurn
} | null>(null)
const balloonTurnAtom = atom<number | null>(null)
/** A studio light whose knob was pressed, for the panel to open its view. */
const balloonLightOpenAtom = atom<SceneLightRole | null>(null)
/** A scene light whose chip was pressed, for the panel to open its view. */
const sceneLightOpenAtom = atom<string | null>(null)
/**
 * Whether the next click on the model aims the selected camera at that point
 * (the Camera tool's Looks at › Pick a point). The canvas puts the point it
 * caught in `cameraAimPickAtom` and disarms; the Camera panel applies it.
 */
const cameraAimArmedAtom = atom(false)
const cameraAimPickAtom = atom<[number, number, number] | null>(null)
const arePublisherActionsDisabledAtom = atom((get) => get(isPreviewModeAtom))
const canEditCameraSettingsAtom = atom(
	(get) => !get(arePublisherActionsDisabledAtom)
)

/**
 * The environment map the viewer last reported lighting the scene, spelled as
 * `resolveEnvironmentFiles` spells it, and whether it failed to load (the
 * viewer then lights the scene with a neutral room). Null until it reports
 * one. The viewer keeps showing that map until the next one is ready, so this
 * is also what the stage shows.
 */
const settledEnvironmentAtom = atom<{
	files: string
	failed: boolean
} | null>(null)

/** The map the stage asks the viewer for right now, spelled as above. */
const stageEnvironmentFilesAtom = atom((get) =>
	String(environmentFilesOf(get(environmentAtom), get(stageLightingAtom)))
)

/**
 * Whether the map the scene's settings name right now is the one that failed,
 * which nothing on the stage says, so the Lighting panel tells the author. A
 * different preset, resolution or quality is a different map, which may load;
 * until the viewer says which, the panel claims nothing about it.
 */
const environmentLoadFailedAtom = atom((get) => {
	const settled = get(settledEnvironmentAtom)
	return (
		settled !== null &&
		settled.failed &&
		settled.files === get(stageEnvironmentFilesAtom)
	)
})

/**
 * Whether the stage is still on an earlier map while the one asked for loads.
 * False before the viewer reports its first map: until then its own loader
 * is on screen.
 */
const environmentLoadingAtom = atom((get) => {
	const settled = get(settledEnvironmentAtom)
	return settled !== null && settled.files !== get(stageEnvironmentFilesAtom)
})

/**
 * Whether the author asked the Lighting tool to show the environment's other
 * quality on the stage. View state, never saved.
 */
const isComparingEnvironmentQualityAtom = atom(false)

/**
 * The environment quality the stage shows in place of the scene's while the
 * author compares, or null. In effect only while the Lighting tool is open,
 * so no other tool shows a scene the save would not.
 */
const comparedEnvironmentQualityAtom = atom<EnvironmentQuality | null>(
	(get) => {
		if (
			!get(isComparingEnvironmentQualityAtom) ||
			get(openComposeToolAtom) !== 'lighting'
		) {
			return null
		}
		const { map, quality } = resolveLighting({
			lighting: get(lightingAtom)
		}).environment
		// A map that loads lossless either way has nothing to compare.
		const canCompress =
			loadedEnvironmentQuality({
				preset: map,
				environmentQuality: 'compressed',
				files: get(environmentAtom).files
			}) === 'compressed'
		if (!canCompress) return null
		return quality === 'compressed' ? 'lossless' : 'compressed'
	}
)

/** The lighting the stage draws: the scene's, at the compared quality if any. */
const stageLightingAtom = atom<LightingSettings>((get) => {
	const lighting = get(lightingAtom)
	const quality = get(comparedEnvironmentQualityAtom)
	return quality
		? { ...lighting, environment: { ...lighting.environment, quality } }
		: lighting
})

/**
 * The map the viewer loads for a scene, spelled as it spells it: the custom
 * `files` a scene names, else its lighting's hosted map.
 */
const environmentFilesOf = (
	environment: Pick<SceneSettings, 'environment'>['environment'],
	lighting: LightingSettings
) =>
	environment?.files ??
	resolveEnvironmentFiles({
		preset: lighting.environment?.map,
		environmentResolution: lighting.environment?.resolution,
		environmentQuality: lighting.environment?.quality
	})

/**
 * A preview of what publishing would bake, for the working document and the
 * bakes it was made from. View state only: publishing bakes again.
 */
interface BakePreview {
	status: 'baking' | 'ready' | 'failed'
	/**
	 * The document and optimization pass it was baked from, and what was
	 * baked, down to the lights a light map holds.
	 */
	source: { document: unknown; passRevision: number; bakes: string }
	/** Whether the viewer shows it in place of the model. */
	shown: boolean
	/** While baking: the step running now and how far it has come, once it reports. */
	progress?: PublishExportProgress
	model?: Object3D
	/**
	 * One per bake that ran. A bake that failed says why, while the other is
	 * shown, as publishing ships it.
	 */
	reports?: Pick<PublishExportOutcome, 'occlusion' | 'lights'>
	/**
	 * Once ready: the model with its bakes drawn in and no codec applied,
	 * which publish encodes rather than baking again.
	 */
	file?: ArrayBuffer
	/** Why the UV set laid out for the bakes failed, for error tracking. */
	uvLayoutFailure?: string
	/** What its bakes read, so a model changed in nothing else keeps it. */
	finishInput?: PublishExportOutcome['finishInput']
	/**
	 * The saved scene and finish source this device keeps this finish under,
	 * once restored from it or written to it, so it is not written again.
	 */
	keptAs?: string
	durationMs?: number
	/** Once failed: why nothing was drawn. */
	failure?: StudioFinishFailure
}

const bakePreviewAtom = atom<BakePreview | null>(null)

/**
 * What the saved scene's studio finish would be made from, as the server
 * describes it (`describeFinishSource`), for the scene it was read for. Set
 * from the publisher loader and from each save, and the key the finish this
 * device keeps is stored and found under. Null before either has answered.
 */
type SavedFinishSource = { sceneId: string; source: string | null } | null
const savedFinishSourceAtom = atom<SavedFinishSource>(null)

/**
 * What the publisher loader contributes: the open scene's source as it
 * loaded, once per scene. After that each save sets it as it lands, since a
 * revalidation answering after a later save, or after another device saved,
 * would describe a model other than the one on screen.
 */
function loadedFinishSource(
	saved: SavedFinishSource,
	sceneId: string | null,
	source: string | null
): SavedFinishSource {
	if (!sceneId) return null
	return saved?.sceneId === sceneId ? saved : { sceneId, source }
}

/**
 * Which materials each studio finish bake could take, for the document and
 * optimization pass it was planned from. Read through `useStudioFinishPlan`,
 * which ignores a plan made for any other document or pass.
 */
interface StudioFinishPlanState {
	source: { document: unknown; passRevision: number }
	plan: StudioFinishPlan
}

const studioFinishPlanAtom = atom<StudioFinishPlanState | null>(null)

/**
 * Where the viewer's orbit camera looks from, as it last reported (degrees,
 * in the lights' terms), so the Lighting globe can be drawn from the same
 * side. Null until the viewer reports.
 */
const viewDirectionAtom = atom<{ azimuth: number; elevation: number } | null>(
	null
)

export {
	materialClipboardAtom,
	materialHighlightAtom,
	materialHoverAtom,
	materialPickAtom,
	materialPreviewAtom,
	materialVariantPreviewAtom,
	NO_STAGE_MATERIAL_VARIANTS,
	stageMaterialVariantsAtom,
	uvCheckAtom,
	isFinishDisplayedAtom,
	modelCamerasAtom,
	lightingPanelStateAtom,
	balloonLightOpenAtom,
	sceneLightOpenAtom,
	isLightBalloonShownAtom,
	balloonLightTurnAtom,
	balloonTurnAtom,
	// atoms
	processAtom,
	settledEnvironmentAtom,
	environmentLoadingAtom,
	environmentLoadFailedAtom,
	environmentFilesOf,
	isComparingEnvironmentQualityAtom,
	comparedEnvironmentQualityAtom,
	stageLightingAtom,
	bakePreviewAtom,
	savedFinishSourceAtom,
	loadedFinishSource,
	studioFinishPlanAtom,
	viewDirectionAtom,
	activeCameraPropertyAtom,
	currentSceneIdAtom,
	sceneMetaAtom,
	capturedThumbnailFrameAtom,
	saveLocationAtom,
	currentLocationAtom,
	maxSceneBytesAtom,
	showSidebarAtom,
	toolSidebarStateAtom,
	openComposeToolAtom,
	showPublishPanelAtom,
	isSavingAtom,
	hasUnsavedChangesAtom,
	isPreviewModeAtom,
	publishViewOpenAtom,
	publishViewShowingAtom,
	phoneFrameAtom,
	litVisitorControlAtom,
	showsVisitorChromeAtom,
	enterPreviewModeAtom,
	exitPreviewModeAtom,
	viewArrivalsAtom,
	viewArrivedAtom,
	viewMovedAtom,
	viewportControlsAtom,
	cameraToolOpenRequestAtom,
	cameraLimitsFocusAtom,
	cameraLimitsDrawingAtom,
	cameraGizmosAtom,
	cameraToolPathAtom,
	selectCameraInSceneAtom,
	shownCameraIdAtom,
	openCameraInCameraToolAtom,
	openHotspotInHotspotToolAtom,
	isClickToPlaceActiveAtom,
	localLightMoveAtom,
	localLightPickAtom,
	localLightPlacementAtom,
	openLocalLightIdAtom,
	shownLocalLightIdAtom,
	cameraAimArmedAtom,
	cameraAimPickAtom,
	arePublisherActionsDisabledAtom,
	canEditCameraSettingsAtom,
	lastSavedSettingsAtom,
	lastSavedSceneMetaAtom,
	lastSavedSceneIdAtom,
	openingFramedAtom,
	processInitialState,
	sceneMetaInitialState
}

export type { BakePreview, StudioFinishPlanState }
