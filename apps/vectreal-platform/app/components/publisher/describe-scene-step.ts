import { changedSettingsPaths } from '../../lib/domain/scene/client/scene-history'
import { describeMaterialEdit } from '../../lib/domain/scene/material-edit'
import { isPairedHotspotCamera } from '../../lib/domain/scene/scene-camera'
import { hotspotDisplayName } from './sidebars/compose-sidebar/hotspot-settings/use-hotspot-edits'
import { LIGHT_LABELS } from './sidebars/compose-sidebar/lighting-settings/light-views'
import { matchingSetup } from './sidebars/compose-sidebar/lighting-settings/lighting-edits'
import { localLightLabel } from './sidebars/compose-sidebar/lighting-settings/local-light-views'

import type {
	SceneEditSettings,
	SceneHistoryStep
} from '../../lib/domain/scene/client/scene-history'
import type {
	CameraConfig,
	HotspotDefinition,
	LightingSettings,
	SceneLight,
	SceneLocalLight
} from '@vctrl/core'

const quoted = (name: string) => `“${name}”`
/** As the camera list shows it. */
const cameraName = (camera: CameraConfig) =>
	camera.name.trim() || 'Unnamed camera'
const lowerFirst = (text: string) =>
	text.charAt(0).toLowerCase() + text.slice(1)

/**
 * The fields of `before` and `after` that differ, by key. Compared by
 * reference first, as an edit replaces only what it changed, so this reads
 * no further than the edit went: a hotspot's inline artwork is never walked.
 */
function changedKeys<T extends object>(before: T, after: T): string[] {
	return [
		...new Set(
			changedSettingsPaths(before, after).map((path) => path.split('.')[0])
		)
	]
}

/**
 * What happened to a list of named things: one added, one removed, the order
 * changed, or one edited. Null when the step did more than one of those.
 */
function describeList<Item>(
	before: readonly Item[],
	after: readonly Item[],
	idOf: (item: Item) => string,
	words: {
		added: (item: Item) => string
		removed: (item: Item) => string
		reordered: string
		edited: (before: Item, after: Item) => string
	}
): null | string {
	const beforeIds = before.map(idOf)
	const afterIds = after.map(idOf)
	const added = after.filter((item) => !beforeIds.includes(idOf(item)))
	const removed = before.filter((item) => !afterIds.includes(idOf(item)))
	if (added.length === 1 && removed.length === 0) return words.added(added[0])
	if (removed.length === 1 && added.length === 0) {
		return words.removed(removed[0])
	}

	const edited = after.filter(
		(item) =>
			changedSettingsPaths(
				before.find((entry) => idOf(entry) === idOf(item)),
				item
			).length > 0
	)
	if (edited.length === 0) {
		return beforeIds.join() === afterIds.join() ? null : words.reordered
	}
	if (edited.length > 1) return null
	const [item] = edited
	const previous = before.find((entry) => idOf(entry) === idOf(item))
	return previous ? words.edited(previous, item) : null
}

const STUDIO_LIGHT_FIELDS: Record<string, string> = {
	intensity: 'strength',
	size: 'softness',
	azimuth: 'direction',
	elevation: 'height',
	color: 'color'
}

function describeStudioLight(before: SceneLight, after: SceneLight) {
	const light = LIGHT_LABELS[after.role]
	const fields = changedKeys(before, after)
	if (fields.length === 1 && fields[0] === 'enabled') {
		return `Turn ${lowerFirst(light)} ${after.enabled === false ? 'off' : 'on'}`
	}
	const field = fields.length === 1 && STUDIO_LIGHT_FIELDS[fields[0]]
	return field ? `${light} ${field}` : light
}

const LOCAL_LIGHT_FIELDS: Record<string, (name: string) => string> = {
	name: (name) => `Rename light ${name}`,
	position: (name) => `Move ${name}`,
	target: (name) => `Aim ${name}`,
	intensity: (name) => `${name} brightness`,
	color: (name) => `${name} color`,
	reach: (name) => `${name} reach`,
	beam: (name) => `${name} beam width`,
	softness: (name) => `${name} edge softness`,
	haze: (name) => `${name} haze`
}

function describeLocalLight(before: SceneLocalLight, after: SceneLocalLight) {
	const name = quoted(localLightLabel(after))
	const fields = changedKeys(before, after)
	if (fields.length === 1 && fields[0] === 'enabled') {
		return `Turn ${name} ${after.enabled === false ? 'off' : 'on'}`
	}
	if (fields.length === 1 && fields[0] === 'beamVisible') {
		return `${name} beam ${after.beamVisible ? 'on' : 'off'}`
	}
	// Shines, which aims a light turned to shine one way in the same step.
	if (
		fields.includes('type') &&
		fields.every((f) => f === 'type' || f === 'target')
	) {
		return `${name} shines ${after.type === 'spot' ? 'one way' : 'all around'}`
	}
	const words = fields.length === 1 && LOCAL_LIGHT_FIELDS[fields[0]]
	return words ? words(name) : `Light ${name}`
}

const ENVIRONMENT_FIELDS: Record<string, string> = {
	map: 'Environment',
	intensity: 'Environment brightness',
	rotation: 'Lighting turn',
	resolution: 'Environment resolution',
	quality: 'Environment quality'
}

const LIGHTING_FIELDS: Record<string, string> = {
	ground: 'Ground shadow',
	background: 'Background',
	occlusion: 'Live occlusion',
	bake: 'Studio finish'
}

function describeLighting(
	before: LightingSettings,
	after: LightingSettings
): string {
	const fields = changedKeys(before, after)
	const setup = matchingSetup(after)
	// A setup picked changes the environment and the lights at once. One of
	// them alone is an edit that may land back on a setup (a light switched
	// off and on again), and is named itself.
	if (setup && fields.includes('environment') && fields.includes('lights')) {
		return `Lighting setup ${quoted(setup.label)}`
	}
	// Adding the finish from its card writes both its parts at once.
	const finish = fields.every(
		(field) => field === 'occlusion' || field === 'bake'
	)
	if (
		finish &&
		(fields.includes('bake') ||
			before.occlusion?.mode === 'baked' ||
			after.occlusion?.mode === 'baked')
	) {
		return 'Studio finish'
	}
	if (fields.length !== 1) return 'Lighting'
	const [field] = fields

	if (field === 'environment') {
		const changed = changedKeys(
			before.environment ?? {},
			after.environment ?? {}
		)
		return (
			(changed.length === 1 && ENVIRONMENT_FIELDS[changed[0]]) || 'Environment'
		)
	}
	if (field === 'lights') {
		return (
			describeList(
				before.lights ?? [],
				after.lights ?? [],
				(light) => light.role,
				{
					added: (light) => `Add ${lowerFirst(LIGHT_LABELS[light.role])}`,
					removed: (light) => `Remove ${lowerFirst(LIGHT_LABELS[light.role])}`,
					reordered: 'Lights',
					edited: describeStudioLight
				}
			) ?? 'Lights'
		)
	}
	if (field === 'localLights') {
		return (
			describeList(
				before.localLights ?? [],
				after.localLights ?? [],
				(light) => light.id,
				{
					added: (light) => `Add light ${quoted(localLightLabel(light))}`,
					removed: (light) => `Remove light ${quoted(localLightLabel(light))}`,
					reordered: 'Light order',
					edited: describeLocalLight
				}
			) ?? 'Lights'
		)
	}
	return LIGHTING_FIELDS[field] ?? 'Lighting'
}

const CAMERA_POSE = new Set(['position', 'rotation', 'target'])
const CAMERA_LIMITS = new Set(['constraints', 'zoom', 'pan', 'tilt'])

function describeCamera(before: CameraConfig, after: CameraConfig) {
	const name = quoted(cameraName(after))
	const fields = changedKeys(before, after)
	if (fields.length === 1 && fields[0] === 'name')
		return `Rename camera ${name}`
	if (fields.length === 1 && fields[0] === 'fov') return `${name} field of view`
	if (fields.length > 0 && fields.every((field) => CAMERA_LIMITS.has(field))) {
		return `${name} limits`
	}
	// Moving a camera may widen its tilt limits to take in the new pose.
	if (fields.some((field) => CAMERA_POSE.has(field)))
		return `Move camera ${name}`
	return `Camera ${name}`
}

function describeCameras(
	before: SceneEditSettings['camera'],
	after: SceneEditSettings['camera']
): string {
	const fields = changedKeys(before, after)
	if (fields.length === 1 && fields[0] === 'sceneTransition') {
		return 'Camera transition'
	}
	if (fields.length === 1 && fields[0] === 'showControls') {
		return 'Camera switcher'
	}
	const camerasBefore = before.cameras ?? []
	const camerasAfter = after.cameras ?? []
	const openingBefore = camerasBefore.find((camera) => camera.initial)?.cameraId
	const openingAfter = camerasAfter.find((camera) => camera.initial)?.cameraId
	if (
		openingBefore !== openingAfter &&
		camerasBefore.length === camerasAfter.length
	) {
		return 'Opening camera'
	}
	return (
		describeList(camerasBefore, camerasAfter, (camera) => camera.cameraId, {
			added: (camera) => `Add camera ${quoted(cameraName(camera))}`,
			removed: (camera) => `Delete camera ${quoted(cameraName(camera))}`,
			reordered: 'Camera order',
			edited: describeCamera
		}) ?? 'Cameras'
	)
}

const HOTSPOT_POSITION = new Set(['worldPosition'])

function describeHotspot(before: HotspotDefinition, after: HotspotDefinition) {
	const name = quoted(hotspotDisplayName(after))
	const fields = changedKeys(before, after)
	if (fields.length === 1 && fields[0] === 'name')
		return `Rename hotspot ${name}`
	if (
		fields.length > 0 &&
		fields.every((field) => HOTSPOT_POSITION.has(field))
	) {
		return `Move hotspot ${name}`
	}
	return `Hotspot ${name}`
}

function describeHotspots(before: SceneEditSettings, after: SceneEditSettings) {
	// The sequence is kept in `sequenceIndex`, which a move rewrites on every
	// hotspot it passes; the list itself keeps its order.
	const moved = after.hotspots.filter((hotspot) => {
		const previous = before.hotspots.find((entry) => entry.id === hotspot.id)
		return previous && previous !== hotspot
	})
	if (
		moved.length > 0 &&
		before.hotspots.length === after.hotspots.length &&
		moved.every((hotspot) => {
			const previous = before.hotspots.find((entry) => entry.id === hotspot.id)!
			return changedKeys(previous, hotspot).join() === 'sequenceIndex'
		})
	) {
		return 'Hotspot order'
	}
	return (
		describeList(before.hotspots, after.hotspots, (hotspot) => hotspot.id, {
			added: (hotspot) => `Add hotspot ${quoted(hotspotDisplayName(hotspot))}`,
			removed: (hotspot) =>
				`Delete hotspot ${quoted(hotspotDisplayName(hotspot))}`,
			reordered: 'Hotspot order',
			edited: describeHotspot
		}) ?? 'Hotspots'
	)
}

type DescribeSection = (
	before: SceneEditSettings,
	after: SceneEditSettings
) => string

/**
 * The section a step belongs to, and how to name what changed in it. First
 * match wins, in declaration order (object keys keep it): rescaling the model
 * also moves hotspots and cameras, and a hotspot edit also writes its camera
 * and interactions. Keyed by every section, so a section added to
 * `SceneSettings` fails to compile here until it has a label.
 */
const SECTIONS: { [K in keyof Required<SceneEditSettings>]: DescribeSection } =
	{
		normalization: () => 'Model size',
		hotspots: describeHotspots,
		interactions: () => 'Hotspots',
		animation: (before, after) =>
			changedKeys(before.animation ?? {}, after.animation ?? {}).join() ===
			'enabled'
				? `Turn animation ${after.animation?.enabled ? 'on' : 'off'}`
				: 'Animation',
		lighting: (before, after) =>
			describeLighting(before.lighting, after.lighting),
		camera: (before, after) => describeCameras(before.camera, after.camera),
		controls: () => 'Camera movement',
		presentation: () => 'Viewer options',
		materials: (before, after) =>
			describeMaterialEdit(before.materials, after.materials),
		environment: () => 'Environment',
		shadows: () => 'Shadows',
		bounds: () => 'Model bounds'
	}

/**
 * What a step changed, in the words the Publisher's panels use, for the undo
 * and redo controls: "Key light strength", "Delete camera “Detail”". Read
 * from the step's two snapshots, so nothing is stored for it; a step that did
 * more than one nameable thing is named by its section.
 */
export function describeSceneStep(step: SceneHistoryStep): string {
	const sections = new Set(
		step.paths.split('\n').map((path) => path.split('.')[0])
	)
	const before = step.before.settings
	const after = step.after.settings
	// Deleting a scene camera also unlinks the hotspots and interactions that
	// used it: a scene camera coming or going is the camera's step. A
	// hotspot's own camera comes and goes with hotspot edits, which name it.
	const sceneCameraIds = (settings: SceneEditSettings) =>
		(settings.camera.cameras ?? [])
			.filter((camera) => !isPairedHotspotCamera(camera))
			.map((camera) => camera.cameraId)
			.join()
	if (
		sections.has('camera') &&
		sceneCameraIds(before) !== sceneCameraIds(after)
	) {
		return describeCameras(before.camera, after.camera)
	}
	const section = (Object.keys(SECTIONS) as Array<keyof typeof SECTIONS>).find(
		(key) => sections.has(key)
	)
	if (!section) return 'Scene change'
	return SECTIONS[section](before, after)
}
