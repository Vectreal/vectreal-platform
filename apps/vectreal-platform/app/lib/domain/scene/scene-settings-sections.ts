import type { SceneSettings } from '@vctrl/core'

/**
 * A settings section's name. An alias rather than `keyof SceneSettings`
 * written inline, on purpose: a mapped type over `keyof X` copies X's optional
 * marks, and every section is optional on `SceneSettings`. Mapped over this
 * alias, each section becomes a required key, so a table typed with it fails
 * to compile until it names every section, while a section's value keeps the
 * `undefined` an absent section has.
 */
export type SceneSettingsKey = keyof SceneSettings

/** Every section named, each holding what `SceneSettings` allows it. */
export type EverySceneSettingsSection = {
	[K in SceneSettingsKey]: SceneSettings[K]
}
