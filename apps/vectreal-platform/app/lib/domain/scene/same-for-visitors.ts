import { PERSISTED_BAKE_FILENAME, SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'

import { originalPreset } from '../../../constants/optimizations'
import { optimizationsMatch } from './client/optimization-inference'
import { SOURCE_MODEL_FILENAME } from './scene-asset-roles'
import { haveSceneSettingsChanged } from './scene-settings-comparison'
import { isThumbnailSizeFileName } from './scene-thumbnail-sizes'

import type {
	HotspotDefinition,
	Optimizations,
	SceneSettings
} from '@vctrl/core'

interface SceneText {
	name: string
	description?: string | null
}

/**
 * Whether a save sends the name and description the scene has. A blank name
 * leaves both as they are.
 */
export function sameSceneText(
	sent: SceneText,
	stored: SceneText | null | undefined
): boolean {
	const name = sent.name.trim()
	return (
		!name ||
		(name === stored?.name &&
			(sent.description?.trim() ?? '') === (stored.description ?? ''))
	)
}

const isRedrawn = (fileName: string) =>
	fileName === PERSISTED_BAKE_FILENAME ||
	fileName === SCENE_THUMBNAIL_FILENAME ||
	fileName === SOURCE_MODEL_FILENAME ||
	isThumbnailSizeFileName(fileName)

/** The stored settings but for which file holds the shadow's image. */
function withoutBake<T extends { shadows?: SceneSettings['shadows'] | null }>(
	settings: T
): T {
	const { baked: _, ...shadows } = settings.shadows ?? {}
	return {
		...settings,
		shadows: Object.keys(shadows).length > 0 ? shadows : undefined
	}
}

/**
 * Whether a save leaves the scene as visitors know it. Such a save goes live
 * by itself even while saves are private: it holds nothing to publish, and the
 * list of unpublished changes would have nothing to name.
 *
 * What the app draws from the rest may differ: the shadow's image and the
 * thumbnail, which it adds when an agent's scene is first opened. So may the
 * kept original, which visitors never get. Anything else counts as a change,
 * also one a visitor could not see, so a doubt keeps the save private.
 */
export function sameForVisitors({
	scene,
	meta,
	stored,
	settings,
	swappedAssetNames,
	storedOptimizations,
	optimizations
}: {
	scene: SceneText
	meta: SceneText
	stored: {
		settings: Readonly<Record<string, unknown>> & {
			shadows?: SceneSettings['shadows'] | null
		}
		hotspots: readonly HotspotDefinition[]
	}
	settings: SceneSettings
	/** The files the save links and the scene did not, and the reverse. */
	swappedAssetNames: readonly string[]
	storedOptimizations: Optimizations | null | undefined
	/** Left out by a save that keeps them. */
	optimizations: Optimizations | null | undefined
}): boolean {
	return (
		sameSceneText(meta, scene) &&
		!haveSceneSettingsChanged(
			withoutBake(settings),
			withoutBake(stored.settings),
			stored.hotspots
		) &&
		swappedAssetNames.every(isRedrawn) &&
		(!optimizations ||
			optimizationsMatch(optimizations, storedOptimizations ?? originalPreset))
	)
}
