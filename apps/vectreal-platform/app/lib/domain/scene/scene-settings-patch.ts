import {
	defaultBoundsOptions,
	defaultControlsOptions,
	defaultEnvOptions,
	defaultPresentationOptions,
	normalizeShadowOptions
} from '../../../constants/viewer-defaults'

import type { SceneSettings } from '@vctrl/core'
import type { UpdateSceneSettingsInput } from '@vctrl/sdk'

/**
 * A scene's settings with `patch` applied: each section it names replaces the
 * stored one, and every other section stays as stored.
 *
 * A sent section other than `lighting` is filled over that section's
 * defaults, so it is stored whole, as a publisher save stores it. Defaults
 * fill a section only when it is absent (`withSceneSettingsDefaults`), so a partial one stored as sent
 * would hand the keys it leaves out to the viewer's own defaults, which
 * differ, and an empty presentation would normalize to nothing, which the
 * save leaves as stored.
 *
 * Two values stay the server's, whatever the patch says. The shadow bake
 * names an asset, which a caller could point at another scene's file; the
 * stored one stays, as a publisher save keeps it, and the viewer bakes live
 * when its signature no longer matches the shadow inputs.
 * `presentation.compressTexturesForGpu` is recorded by the publisher against
 * the optimization preset, which the server does not decide.
 *
 * `camera` and `hotspots` are stored as sent too: the save parser that checks
 * them is the one that names their ids, defaults and links, so filling them
 * here would be a second owner.
 *
 * The result is unchecked; it goes through `parseSettingsData` like any save.
 */
type PatchSection = keyof UpdateSceneSettingsInput

/*
  Each writable section's sent value. Mapped over the alias so every key is
  required, which keeps a generic section tied to its own rule in `MERGE`.
*/
type PatchValues = {
	[K in PatchSection]: NonNullable<UpdateSceneSettingsInput[K]>
}

/*
  How each section the API may write lands on the stored one. Keyed by every
  writable section, so one added to the SDK's write schema fails to compile
  here until it has a rule, rather than being accepted and silently dropped.
*/
const MERGE: {
	[K in keyof PatchValues]: (
		stored: SceneSettings,
		sent: PatchValues[K]
	) => Partial<SceneSettings>
} = {
	bounds: (_stored, sent) => ({ bounds: { ...defaultBoundsOptions, ...sent } }),
	controls: (_stored, sent) => ({
		controls: { ...defaultControlsOptions, ...sent }
	}),
	// Stored as sent: `resolveLighting` is its only reader and fills what it
	// leaves out the same way for every surface.
	lighting: (_stored, sent) => ({ lighting: sent }),
	environment: (_stored, sent) => ({
		environment: { ...defaultEnvOptions, ...sent }
	}),
	shadows: (stored, { baked: _sent, ...sent }) => {
		const shadows = normalizeShadowOptions(sent)
		const baked = stored.shadows?.baked
		return { shadows: baked ? { ...shadows, baked } : shadows }
	},
	camera: (_stored, sent) => ({ camera: sent as SceneSettings['camera'] }),
	hotspots: (_stored, sent) => ({
		hotspots: sent as unknown as SceneSettings['hotspots']
	}),
	presentation: (stored, { compressTexturesForGpu: _sent, ...sent }) => {
		const compress = stored.presentation?.compressTexturesForGpu
		// A patch that leaves out when the scene loads keeps the stored choice.
		const start = sent.interactionStart ?? stored.presentation?.interactionStart
		return {
			presentation: {
				...defaultPresentationOptions,
				...sent,
				...(start === undefined ? {} : { interactionStart: start }),
				...(compress === undefined ? {} : { compressTexturesForGpu: compress })
			}
		}
	}
}

export function applySceneSettingsPatch(
	stored: SceneSettings,
	patch: UpdateSceneSettingsInput
): SceneSettings {
	let merged: SceneSettings = { ...stored }
	for (const section of Object.keys(MERGE) as PatchSection[]) {
		merged = { ...merged, ...mergeSection(stored, section, patch[section]) }
	}
	return merged
}

function mergeSection<K extends keyof PatchValues>(
	stored: SceneSettings,
	section: K,
	sent: PatchValues[K] | undefined
): Partial<SceneSettings> {
	return sent ? MERGE[section](stored, sent) : {}
}
