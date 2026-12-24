import { bakedLightsSignature, litLights, resolveLighting } from '@vctrl/core'

import type {
	FinishBakesId,
	PublishExportOutcome,
	PublishExportRequest,
	StudioFinishPlan
} from '../../../workers/publish-export.worker.types'
import type { LightingSettings } from '@vctrl/core'

/**
 * What `scene_settings.studio_finish` holds for a finish an older release
 * stored: what it was made from and what each bake did. Finishes now stay on
 * the author's device and nothing reads or writes the column; it keeps this
 * type until the stored ones are removed. `reports` is also the shape a
 * finish kept on the device records.
 */
export interface SavedStudioFinish {
	source: string
	reports: Pick<PublishExportOutcome, 'occlusion' | 'lights'>
	unencoded?: true
}

/** A studio finish publish can encode: its file, before any codec, and what each bake did. */
export interface StudioFinishFile {
	bytes: ArrayBuffer
	reports: SavedStudioFinish['reports']
}

/**
 * What publishing bakes for `lighting`: occlusion when it is set to baked, and
 * the studio lights when they are set to bake and any is on. The Lighting
 * tool's preview asks for the same, so it shows what will ship.
 */
export function publishBakes(
	lighting: LightingSettings | undefined
): Pick<PublishExportRequest, 'occlusion' | 'lights'> {
	const resolved = resolveLighting({ lighting })
	return {
		occlusion: resolved.occlusion.mode === 'baked',
		lights:
			resolved.bake.lights && litLights(resolved).length > 0
				? { lights: resolved.lights, environment: resolved.environment }
				: false
	}
}

/**
 * The bakes asked for, less any the plan says no material can take: a bake
 * with nothing to draw is never run, by the preview or by publishing. Without
 * a plan, as while it is still being made, every bake asked for runs.
 */
export function eligibleBakes(
	bakes: Pick<PublishExportRequest, 'occlusion' | 'lights'>,
	plan: StudioFinishPlan | null
): Pick<PublishExportRequest, 'occlusion' | 'lights'> {
	if (!plan) return bakes
	return {
		occlusion: bakes.occlusion && plan.occlusion.baked.length > 0,
		lights: plan.lights.baked.length > 0 ? bakes.lights : false
	}
}

/**
 * What publishing would bake for `lighting`, as a key: a light map down to
 * the lights it holds, so moving one changes the key. Null when it bakes
 * nothing.
 */
export function bakesKey(
	lighting: LightingSettings | undefined
): string | null {
	const { occlusion, lights } = publishBakes(lighting)
	if (!occlusion && !lights) return null
	return JSON.stringify({
		occlusion,
		lights: lights && bakedLightsSignature(lights)
	})
}

/**
 * Which set of bakes a request holds, as `StudioFinishInputs` names it; null
 * when it bakes nothing.
 */
export function finishBakesId({
	occlusion,
	lights
}: Pick<PublishExportRequest, 'occlusion' | 'lights'>): FinishBakesId | null {
	if (occlusion && lights) return 'both'
	if (occlusion) return 'occlusion'
	return lights ? 'lights' : null
}

/**
 * What a studio finish this device keeps is stored and found under: what the
 * bakes that can run would read from the model (`StudioFinishInputs`, from the
 * plan, never the bake's own record) and the bakes asked for, down to the
 * lights a light map holds (`bakesKey`). Nothing else: no scene, no save, no
 * codec.
 */
export const keptFinishKey = (signature: string, bakes: string) =>
	`${signature}\n${bakes}`
