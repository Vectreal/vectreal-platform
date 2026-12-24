import {
	DEFAULT_SCENE_TRANSITION,
	normalizeCameraSettings,
	normalizeSceneAnimation,
	normalizeSceneInteractions,
	resolveLighting
} from '@vctrl/core'

import { COMPOSE_TOOL_LABELS } from '../../../constants/compose-tool-labels'
import { originalPreset } from '../../../constants/optimizations'
import { withSceneSettingsDefaults } from '../../../constants/viewer-defaults'
import { optimizationsMatch } from './client/optimization-inference'
import { redactSettingsForEmbed } from './embed-settings-policy'
import { isPairedHotspotCamera } from './scene-camera'
import { haveHotspotsChanged } from './scene-hotspot-comparison'
import {
	resolveInteractionStart,
	shouldShowFullscreenButton,
	shouldShowInfoPopover,
	shouldShowInteractionHint,
	shouldShowLoadingThumbnail,
	shouldShowMaterialVariantPicker,
	shouldShowSceneViewReturn,
	shouldShowViewButtons,
	shouldUnloadWhenOffscreen
} from './scene-presentation'

import type { PublishSourcePart } from './publish-source'
import type { SceneSettingsKey } from './scene-settings-sections'
import type {
	AnimationClipConfig,
	AnimationSettings,
	HotspotDefinition,
	Optimizations,
	ResolvedLighting,
	ScenePresentationSettings,
	SceneSettings
} from '@vctrl/core'

/**
 * What can differ between two versions of a scene, as an author knows it: the
 * tool or place that changes it. Listed in this order.
 */
const SCENE_CHANGES = [
	COMPOSE_TOOL_LABELS.lighting,
	COMPOSE_TOOL_LABELS.background,
	COMPOSE_TOOL_LABELS.materials,
	COMPOSE_TOOL_LABELS['camera-controls'],
	COMPOSE_TOOL_LABELS.hotspots,
	COMPOSE_TOOL_LABELS.animation,
	'Publish settings',
	'Name',
	'Description',
	'Optimization',
	'Model'
] as const

export type SceneChange = (typeof SCENE_CHANGES)[number]

/** One version of a scene, as stored: nothing filled in or left out. */
export interface SceneVersion {
	name?: string | null
	description?: string | null
	settings: SceneSettings
	/** Null for a scene saved as the original upload. */
	optimizationSettings?: Optimizations | null
}

/**
 * Names what a visitor would see change if `current` replaced `live`, in the
 * order of `SCENE_CHANGES`; empty when nothing would.
 *
 * `live` is the version visitors get, settings included. While an embed reads
 * the saved settings, the last saved ones are that version: a saved settings
 * change is then not waiting, which is why `describePublishSource` leaves
 * settings out.
 *
 * `changedParts` is where the model file differs (`changedPublishSourceParts`).
 * Each part gives at least one name, so the list is never empty while the file
 * has to be built again.
 *
 * The shadow image and the thumbnail are left out: the app draws both from
 * other settings, and may redraw them on any save.
 */
export function describeUnpublishedChanges(
	live: SceneVersion,
	current: SceneVersion,
	changedParts: readonly PublishSourcePart[] = []
): SceneChange[] {
	const changes = new Set<SceneChange>()
	const before = visibleSettings(live.settings)
	const after = visibleSettings(current.settings)

	for (const compare of Object.values(SECTION_COMPARISONS)) {
		for (const change of compare(before, after)) changes.add(change)
	}
	if (!sameText(live.name, current.name)) changes.add('Name')
	if (!sameText(live.description, current.description)) {
		changes.add('Description')
	}
	const editedMaterials = !sameValue(before.materials, after.materials)
	for (const change of modelFileChanges(
		live,
		current,
		changedParts,
		editedMaterials
	)) {
		changes.add(change)
	}

	return SCENE_CHANGES.filter((change) => changes.has(change))
}

function modelFileChanges(
	live: SceneVersion,
	current: SceneVersion,
	changedParts: readonly PublishSourcePart[],
	editedMaterials: boolean
): SceneChange[] {
	const before = live.optimizationSettings ?? originalPreset
	const after = current.optimizationSettings ?? originalPreset
	const optimized = !optimizationsMatch(before, after)
	// Draco is applied at publish, so it never explains another stored model.
	const rebuilt = !optimizationsMatch(before, { ...after, draco: before.draco })
	const followsPreset =
		live.settings.presentation?.compressTexturesForGpu ===
		current.settings.presentation?.compressTexturesForGpu
	return changedParts.flatMap((part): SceneChange[] => {
		switch (part) {
			case 'model':
				if (rebuilt) return ['Optimization']
				return [editedMaterials ? 'Materials' : 'Model']
			case 'draco':
				return ['Optimization']
			case 'gpuTextures':
				// The switch follows the preset until the author sets it.
				return [
					followsPreset && optimized ? 'Optimization' : 'Publish settings'
				]
			case 'bakes':
				return ['Lighting']
		}
	})
}

type VisibleSettings = ReturnType<typeof visibleSettings>

/**
 * A version's settings as the comparison reads them: what a visitor gets, with
 * everything a save writes by itself already written. Opening a scene saved
 * before a setting existed and saving it stores the default, which is no
 * change of the author's.
 */
function visibleSettings(settings: SceneSettings) {
	const filled = withSceneSettingsDefaults(settings)
	const embedded = redactSettingsForEmbed(
		{
			...filled,
			hotspots: settings.hotspots,
			interactions: normalizedOr(settings.interactions, (interactions) =>
				normalizeSceneInteractions(interactions, { camera: filled.camera })
			)
		},
		{
			bakeAssetId: null,
			// Every picture of the version's own, under its own address: which one
			// a marker shows is the change, not where it is served from.
			hotspotArtwork: {
				servableAssetIds: (settings.hotspots ?? []).flatMap(
					({ payloadUrl }) => payloadUrl?.split('/').at(-1) ?? []
				),
				buildAssetUrl: (assetId) => assetId
			}
		}
	)
	const camera = normalizeCameraSettings(embedded.camera, {
		// The read that shows the scene reports these; comparing it need not.
		onRepair: () => {}
	})
	const cameras = camera?.cameras ?? []
	const { background, ...light } = resolveLighting(settings)
	const program = normalizedOr(settings.animation, normalizeSceneAnimation)

	return {
		...embedded,
		light: visibleLight(light),
		background,
		sceneCameras: {
			cameras: cameras.filter((entry) => !isPairedHotspotCamera(entry)),
			sceneTransition: camera?.sceneTransition ?? DEFAULT_SCENE_TRANSITION,
			showControls: camera?.showControls ?? true
		},
		// Which camera opens the scene is a scene camera's to say; a save may
		// still write `initial` on these.
		hotspotCameras: cameras
			.filter(isPairedHotspotCamera)
			.map(({ initial: _initial, ...entry }) => entry),
		hotspots: embedded.hotspots?.map(visibleMarker),
		animation: visibleProgram(program),
		clipSpeeds: markerClipSpeeds(program, embedded.hotspots),
		presentation: visiblePresentation(filled.presentation),
		// `redactSettingsForEmbed` leaves the edits out: they are in the model.
		materials: filled.materials
	}
}

/**
 * A marker as a visitor meets it: one hidden from them is never drawn, so only
 * that it is hidden, and the camera it holds, are left to compare.
 */
function visibleMarker(marker: HotspotDefinition): Partial<HotspotDefinition> {
	const { id, visible, linkedCameraId } = marker
	return visible ? marker : { id, visible, linkedCameraId }
}

const programClips = (program: AnimationSettings | undefined) => {
	const stored = program?.clips as unknown
	return (Array.isArray(stored) ? stored : []).filter(
		(clip): clip is AnimationClipConfig => Boolean(clip)
	)
}

/**
 * The program visitors see play, or null while there is nothing to play or
 * control.
 *
 * Only a sequence has an order, its clips' `order`, and a loop of its own:
 * played together, both wait for the mode to change. Neither a clip's place in
 * the list nor the number itself says anything, and one left out plays
 * nothing. Where a clip sat in the source is the Publisher's own note,
 * rewritten when a changed model moves it.
 */
function visibleProgram(program: AnimationSettings | undefined) {
	const included = programClips(program).filter(({ enabled }) => enabled)
	if (!program?.enabled || (!included.length && !program.showControls)) {
		return null
	}
	const { loopSequence, ...rest } = program
	const isSequence = program.mode === 'sequence'
	return {
		...rest,
		loopSequence: isSequence && loopSequence,
		clips: included
			.sort((a, b) =>
				isSequence ? a.order - b.order : a.clipId < b.clipId ? -1 : 1
			)
			.map(
				({ order: _order, sourceName: _name, sourceIndex: _index, ...clip }) =>
					clip
			)
	}
}

/**
 * How fast each clip a marker starts plays, by clip. A marker takes the speed
 * from the program whether that is on or off, and includes the clip or not.
 */
const markerClipSpeeds = (
	program: AnimationSettings | undefined,
	markers: readonly HotspotDefinition[] = []
) =>
	new Map(
		markers.flatMap(({ visible, linkedAnimationClipId: clipId }) =>
			visible && clipId
				? [
						[
							clipId,
							// As the viewer reads it: a speed it cannot play is 1.
							programClips(program).find((clip) => clip.clipId === clipId)
								?.timeScale || 1
						] as const
					]
				: []
		)
	)

/**
 * The lighting as it is drawn: what belongs to occlusion that is not live, to
 * a light switched off or to a beam not shown waits for it to be switched on.
 */
function visibleLight({
	occlusion,
	lights,
	localLights,
	...light
}: Omit<ResolvedLighting, 'background'>) {
	return {
		...light,
		occlusion: occlusion.mode === 'live' ? occlusion : occlusion.mode,
		lights: lights.filter(({ enabled }) => enabled),
		localLights: localLights
			.filter(({ enabled }) => enabled)
			// Names a light in the Lighting tool only.
			.map(({ name: _name, haze, ...rest }) =>
				rest.beamVisible ? { ...rest, haze } : rest
			)
	}
}

/**
 * `stored` as a save writes it, or as it is when no save would accept it: a
 * row can hold what was stored before it was checked.
 */
function normalizedOr<T>(
	stored: T,
	normalize: (stored: T) => T | undefined
): T | undefined {
	try {
		return normalize(stored)
	} catch {
		return stored
	}
}

/**
 * Every presentation field with what its absence means filled in, grouped by
 * the place that sets it. Total, so a new field does not compile until it is
 * placed. `compressTexturesForGpu` changes the model file and nothing else,
 * so `gpuTextures` answers for it.
 */
function visiblePresentation(
	presentation: ScenePresentationSettings | undefined
) {
	const fields: {
		[K in PresentationKey]:
			['Materials' | 'Hotspots' | 'Publish settings', unknown] | null
	} = {
		materialVariant: ['Materials', presentation?.materialVariant],
		showMaterialVariantPicker: [
			'Materials',
			shouldShowMaterialVariantPicker(presentation)
		],
		showSceneViewReturn: ['Hotspots', shouldShowSceneViewReturn(presentation)],
		showInfoPopover: ['Publish settings', shouldShowInfoPopover(presentation)],
		showLoadingThumbnail: [
			'Publish settings',
			shouldShowLoadingThumbnail(presentation)
		],
		altText: ['Publish settings', presentation?.altText?.trim() || null],
		showFullscreenButton: [
			'Publish settings',
			shouldShowFullscreenButton(presentation)
		],
		showViewButtons: ['Publish settings', shouldShowViewButtons(presentation)],
		showInteractionHint: [
			'Publish settings',
			shouldShowInteractionHint(presentation)
		],
		unloadWhenOffscreen: [
			'Publish settings',
			shouldUnloadWhenOffscreen(presentation)
		],
		interactionStart: [
			'Publish settings',
			resolveInteractionStart(presentation)
		],
		locale: ['Publish settings', presentation?.locale],
		compressTexturesForGpu: null
	}
	return fields
}

/** An alias for the reason `SceneSettingsKey` is one: every field required. */
type PresentationKey = keyof ScenePresentationSettings

type SectionComparison = (
	live: VisibleSettings,
	current: VisibleSettings
) => SceneChange[]

/** Names `change` when what `read` takes from the two versions differs. */
const when =
	(
		change: SceneChange,
		read: (settings: VisibleSettings) => unknown
	): SectionComparison =>
	(live, current) =>
		sameValue(read(live), read(current)) ? [] : [change]

/** Read through `resolveLighting`, with the `lighting` section. */
const comparedAsLighting: SectionComparison = () => []

/**
 * How each settings section is compared. Total, so a section added to
 * `SceneSettings` does not compile until it has a name here.
 */
const SECTION_COMPARISONS: Record<SceneSettingsKey, SectionComparison> = {
	lighting: (live, current) => [
		...when('Lighting', ({ light }) => light)(live, current),
		...when('Background', ({ background }) => background)(live, current)
	],
	environment: comparedAsLighting,
	shadows: comparedAsLighting,
	materials: when('Materials', ({ materials }) => materials),
	camera: (live, current) => [
		...when('Camera', ({ sceneCameras }) => sceneCameras)(live, current),
		...when('Hotspots', ({ hotspotCameras }) => hotspotCameras)(live, current)
	],
	controls: when('Camera', ({ controls }) => controls),
	bounds: when('Camera', ({ bounds }) => bounds),
	// Resizes the model on screen. The app moves cameras, markers and lights
	// with it, so those are named beside it.
	normalization: when('Model', ({ normalization }) => normalization),
	hotspots: (live, current) =>
		haveHotspotsChanged(current.hotspots, live.hotspots) ? ['Hotspots'] : [],
	interactions: when('Hotspots', ({ interactions }) =>
		(interactions ?? []).filter(({ enabled }) => enabled !== false)
	),
	// A clip only one version's markers start is the marker's change, not the
	// program's.
	animation: (live, current) =>
		[...live.clipSpeeds].some(
			([clipId, speed]) => (current.clipSpeeds.get(clipId) ?? speed) !== speed
		)
			? ['Animation']
			: when('Animation', ({ animation }) => animation)(live, current),
	presentation: (live, current) =>
		(Object.keys(live.presentation) as PresentationKey[]).flatMap((field) => {
			const before = live.presentation[field]
			return before && !sameValue(before, current.presentation[field])
				? [before[0]]
				: []
		})
}

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
	(a?.trim() ?? '') === (b?.trim() ?? '')

/** Equal as stored: key order, and absent against null, say nothing. */
const sameValue = (a: unknown, b: unknown): boolean =>
	JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical)
	if (value === null || typeof value !== 'object') return value ?? null
	return Object.fromEntries(
		Object.entries(value)
			.filter(([, entry]) => entry !== undefined && entry !== null)
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([key, entry]) => [key, canonical(entry)])
	)
}
