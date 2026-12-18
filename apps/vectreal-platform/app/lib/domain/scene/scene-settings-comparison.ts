/**
 * Deciding whether a scene's settings differ from the row already stored.
 *
 * The save path short-circuits on `unchanged` when nothing here has moved, and
 * returns before it writes anything. That makes this function the gate every
 * edit has to pass, and a field missing from it is an edit the user makes, sees
 * confirmed, and loses.
 *
 * It used to name the compared fields one by one while the write side spread
 * the whole settings object into the row. The two drifted, as that arrangement
 * always will: `hotspots` was missing, and so was `normalization`. So this
 * reads the fields off the settings object instead, through the same
 * `columnBackedSceneSettings` the write spreads into the row, and a field added
 * to `SceneSettings` is compared from the moment it exists.
 *
 * A field with no column compares unequal forever, because the row can never
 * carry it back. That costs a redundant write per save, which is the direction
 * to fail in: the alternative is a field that persists nowhere and reports
 * success, which is what `occlusionEnabled` did before it got a column.
 */

import { haveHotspotsChanged } from './scene-hotspot-comparison'

import type { HotspotDefinition, SceneSettings } from '@vctrl/core'

/**
 * Every settings section and where it is stored: a `scene_settings` column of
 * the same name, or `hotspots`' own table. A total record, so a section added
 * to `SceneSettings` fails to compile here until it is placed.
 *
 * It is also the whole of what a save may write. The settings object comes
 * from the client, and the row is built from it: anything but a section, a key
 * that merely shares a column's name such as `sceneId`, must never reach it.
 */
export const SCENE_SETTINGS_SECTIONS = {
	animation: 'column',
	bounds: 'column',
	camera: 'column',
	controls: 'column',
	environment: 'column',
	interactions: 'column',
	lighting: 'column',
	normalization: 'column',
	presentation: 'column',
	shadows: 'column',
	hotspots: 'table'
} as const satisfies Record<keyof SceneSettings, 'column' | 'table'>

type ColumnSection = {
	[
		K in keyof typeof SCENE_SETTINGS_SECTIONS
	]: (typeof SCENE_SETTINGS_SECTIONS)[K] extends 'column' ? K : never
}[keyof typeof SCENE_SETTINGS_SECTIONS]

const sectionsStoredAs = (storage: 'column' | 'table') =>
	(Object.keys(SCENE_SETTINGS_SECTIONS) as Array<keyof SceneSettings>).filter(
		(section) => SCENE_SETTINGS_SECTIONS[section] === storage
	)

const COLUMN_SECTIONS = sectionsStoredAs('column') as ColumnSection[]

/** The sections of `settings`, and nothing else it carries. */
export function pickSceneSettings(settings: SceneSettings): SceneSettings {
	const picked: Record<string, unknown> = {}
	for (const section of Object.keys(SCENE_SETTINGS_SECTIONS)) {
		if (Object.hasOwn(settings, section)) {
			picked[section] = settings[section as keyof SceneSettings]
		}
	}
	return picked as SceneSettings
}

/**
 * The settings the `scene_settings` row itself carries: the column sections,
 * picked rather than spread, so a stray key never becomes a column write.
 * `hotspots` lives in the `scene_hotspots` table, so the write path stores it
 * through `replaceHotspots` and the comparison holds it against the separately
 * loaded list.
 */
export const columnBackedSceneSettings = (
	settings: SceneSettings
): Pick<SceneSettings, ColumnSection> => {
	const columns: Record<string, unknown> = {}
	for (const section of COLUMN_SECTIONS) {
		if (Object.hasOwn(settings, section)) columns[section] = settings[section]
	}
	return columns as Pick<SceneSettings, ColumnSection>
}

/**
 * Absent and null both mean "not set": the client omits the field, the column
 * holds null. Without folding them together every scene that leaves a setting
 * untouched would report as changed on every save.
 */
const sameJson = (a: unknown, b: unknown): boolean =>
	JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export const haveSceneSettingsChanged = (
	current: SceneSettings,
	existing: Readonly<Record<string, unknown>>,
	existingHotspots: readonly HotspotDefinition[]
): boolean => {
	if (haveHotspotsChanged(current.hotspots, existingHotspots)) return true

	return Object.entries(columnBackedSceneSettings(current)).some(
		([field, value]) => !sameJson(value, existing[field])
	)
}
