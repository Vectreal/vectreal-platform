import { PERSISTED_BAKE_FILENAME } from '@vctrl/core'

import { originalPreset } from '../../../constants/optimizations'
import { optimizationsMatch } from './client/optimization-inference'
import { isUrlServedSceneAsset } from './scene-asset-roles'
import { shouldCompressTexturesForGpu } from './scene-presentation'
import { bakesKey } from './studio-finish'

import type {
	LightingSettings,
	Optimizations,
	ScenePresentationSettings
} from '@vctrl/core'

/**
 * Describes what a publish of a saved scene is made from, so the server can
 * tell whether the file it published is still the one publishing would ship.
 *
 * Publishing freezes only the GLB. An embed reads the scene's settings live,
 * so a settings save is already on every embed and is deliberately left out
 * here: counting it would report changes as unpublished that visitors already
 * see. What the GLB depends on is the model document (its glTF JSON, buffers
 * and textures), what publish encodes it with: Draco, and GPU texture
 * compression, which is a presentation setting but changes the file; and
 * what it bakes in, from the lighting, null when nothing is baked.
 *
 * Asset ids stand in for the document because uploads are content-addressed:
 * a save reuses a stored asset only when its name and hash match, so the same
 * ids mean the same bytes. The glTF JSON's id alone would not do: a texture
 * edited under its old name leaves the JSON byte-identical.
 *
 * The thumbnail, marker artwork and shadow bake are linked with the model but
 * live outside the GLB, and the kept original is never part of it;
 * `getSceneSettingsWithAssetsRow` already reads that one apart.
 */
export function describePublishSource({
	assets,
	optimizationSettings,
	presentation,
	lighting
}: {
	/** The scene's linked assets, without its kept original. */
	assets: readonly { id: string; name: string; mimeType: string | null }[]
	/** As saved; a scene saved as the original upload stores none. */
	optimizationSettings: Optimizations | null | undefined
	presentation: ScenePresentationSettings | null | undefined
	lighting: LightingSettings | null | undefined
}): string {
	// The same default the publisher hydrates a scene without settings to.
	const optimizations = optimizationSettings ?? originalPreset
	const { enabled: dracoEnabled = false, ...dracoOptions } =
		optimizations.draco ?? {}
	const description: Record<PublishSourcePart, unknown> = {
		model: modelAssetIds(assets),
		draco: dracoEnabled ? canonicalDracoOptions(dracoOptions) : null,
		gpuTextures: shouldCompressTexturesForGpu(presentation, {
			isOriginalPreset: optimizationsMatch(optimizations, originalPreset)
		}),
		bakes: bakesKey(lighting ?? undefined)
	}
	return JSON.stringify(description)
}

/** The ids standing in for the model document; see `describePublishSource`. */
function modelAssetIds(
	assets: readonly { id: string; name: string; mimeType: string | null }[]
): string[] {
	return assets
		.filter(
			(asset) =>
				!isUrlServedSceneAsset(asset) && asset.name !== PERSISTED_BAKE_FILENAME
		)
		.map((asset) => asset.id)
		.sort()
}

/** What a description covers, one entry per thing that changes the file. */
export type PublishSourcePart = 'model' | 'draco' | 'gpuTextures' | 'bakes'

const PUBLISH_SOURCE_PARTS: readonly PublishSourcePart[] = [
	'model',
	'draco',
	'gpuTextures',
	'bakes'
]

/**
 * The parts in which the saved scene's description differs from a published
 * file's; none while publishing again would ship the same file. A description
 * recorded before the bakes joined it has no `bakes` at all and says nothing
 * about them, so they are left out of that comparison: a scene published with
 * bakes then does not read as behind for a change it never made. Every later
 * description has `bakes`, null when nothing was baked.
 */
export function changedPublishSourceParts(
	published: string,
	current: string
): PublishSourcePart[] {
	if (published === current) return []
	const before = JSON.parse(published) as Record<string, unknown>
	const now = JSON.parse(current) as Record<string, unknown>
	return PUBLISH_SOURCE_PARTS.filter(
		(part) =>
			!(part === 'bakes' && before.bakes === undefined) &&
			JSON.stringify(before[part]) !== JSON.stringify(now[part])
	)
}

/** Whether a published file's description still matches the saved scene's. */
export function publishSourceMatches(published: string, current: string) {
	return changedPublishSourceParts(published, current).length === 0
}

/**
 * Key order is whatever the settings were written in, and rows saved before
 * `name` left the type still carry it (see `optimization-inference`). Neither
 * changes what publish encodes, so neither may change the description.
 */
function canonicalDracoOptions(
	options: Record<string, unknown>
): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(options)
			.filter(([key]) => key !== 'name')
			.sort(([a], [b]) => a.localeCompare(b))
	)
}
