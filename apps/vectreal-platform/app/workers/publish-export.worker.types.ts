/* vectreal-platform | Publish Export Worker Types
Copyright (C) 2024 Moritz Becker

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <http://www.gnu.org/licenses/>. */

import type { ResolvedLighting } from '@vctrl/core'
import type { FinishBakes } from '@vctrl/core/light-bake'
import type {
	GeometryCodec,
	GeometryCodecSizes,
	PublishExportOptions
} from '@vctrl/core/model-exporter'
import type { Ktx2CompressionReport } from '@vctrl/core/model-optimizer'
import type {
	BakeFailure,
	BakeRecovery,
	OcclusionBakeReport
} from '@vctrl/core/occlusion-bake'

/** Message sent TO the worker. The buffer should be transferred. */
export interface PublishExportRequest {
	type: 'export'
	/** The working document as an uncompressed GLB. */
	buffer: ArrayBuffer
	draco?: PublishExportOptions['draco']
	dracoWorthApplying: boolean
	ktx2: boolean
	/** Bake ambient occlusion into the published GLB. */
	occlusion: boolean
	/** Bake these studio lights into the published GLB's light maps, or none. */
	lights: Pick<ResolvedLighting, 'lights' | 'environment'> | false
	/**
	 * Lay out a UV set for the materials whose own UVs a bake cannot use.
	 * False reports them as too detailed instead: a layout already ran past
	 * its time limit.
	 */
	generateUvs?: boolean
}

export type PublishExportProgress =
	/** A UV set is being laid out for the bakes, with no measure of how far. */
	| { stage: 'uvs' }
	/** Textures encoded so far, out of `texturesTotal`, while KTX2 runs. */
	| { stage: 'textures'; texturesDone: number; texturesTotal: number }
	/**
	 * How much of a bake is drawn, 0 to 1, and whether its GPU times slices
	 * itself, once a bake has a renderer to ask. `ended` once the bake is
	 * over, however it went: `fraction` stays at what it drew.
	 */
	| {
			stage: 'occlusion' | 'lights'
			fraction: number
			gpuTimer?: boolean
			ended?: true
	  }

/**
 * What one bake did, and how it recovered if the GPU reset under it, or why
 * it drew nothing. The light bake reports in the occlusion bake's shape.
 */
export type BakePassOutcome =
	(OcclusionBakeReport & { recovered?: BakeRecovery }) | BakeFailure

export interface PublishExportOutcome {
	buffer: ArrayBuffer
	geometryCodec: GeometryCodec
	geometrySizes?: GeometryCodecSizes
	/** Image bytes the published GLB carries. */
	textureBytes: number
	/** Present when KTX2 encoding ran. */
	textures?: Ktx2CompressionReport
	/**
	 * Present when occlusion was asked for: what was baked, or why nothing was.
	 * A failed bake publishes the model without it rather than not at all.
	 */
	occlusion?: BakePassOutcome
	/** Present when the lights were asked for, as `occlusion` is. */
	lights?: BakePassOutcome
	/**
	 * Why the UV set laid out for the bakes failed for a reason other than
	 * size. The bakes went on without it, so it is for error tracking, not the
	 * author, unless no bake had anything left to take.
	 */
	uvLayoutFailure?: string
	/** What the bakes read, once a bake ran; see `StudioFinishInput`. */
	finishInput?: StudioFinishInput
}

/**
 * What a finish's bakes read from the model (`finishInputSignature`), and
 * which bakes it holds: a finish whose model changed only in what no bake
 * reads is rewritten with this, not baked again.
 */
export interface StudioFinishInput extends FinishBakes {
	signature: string
}

/** Messages received FROM the worker. */
export type PublishExportMessage =
	| ({ type: 'progress' } & PublishExportProgress)
	| ({ type: 'done' } & PublishExportOutcome)
	| { type: 'error'; message: string }

/**
 * Asks which materials each bake could take, without baking: the same
 * planners the export bakes with, so the answer cannot drift from the bake.
 */
export interface StudioFinishPlanRequest {
	type: 'plan'
	/** The working document as an uncompressed GLB. */
	buffer: ArrayBuffer
}

/** What each bake would take, `baked` naming the materials it would bake. */
export interface StudioFinishPlan {
	occlusion: OcclusionBakeReport
	lights: OcclusionBakeReport
}

/**
 * What each set of bakes a finish can hold would read from the model
 * (`finishInputSignature`), by `finishBakesId`: what a finish this device
 * keeps is found again by.
 */
export type StudioFinishInputs = Record<FinishBakesId, string>

/** A set of bakes a finish can hold, as `StudioFinishInputs` names it. */
export type FinishBakesId = 'occlusion' | 'lights' | 'both'

/** The plan, and what each set of bakes would read from the model planned. */
export interface StudioFinishPlanResult {
	plan: StudioFinishPlan
	inputs: StudioFinishInputs
}

export type StudioFinishPlanMessage =
	| ({ type: 'done' } & StudioFinishPlanResult)
	| { type: 'error'; message: string }

/**
 * Puts the working model's material values on a finish baked from an
 * earlier version of it, when nothing the bakes read has changed since.
 */
export interface StudioFinishRewriteRequest {
	type: 'rewrite'
	/** The finish, as its preview holds it: baked, no codec applied. */
	finish: ArrayBuffer
	/** The working document as an uncompressed GLB. */
	working: ArrayBuffer
	input: StudioFinishInput
}

/** The rewritten finish, or null when its bakes would read something new. */
export type StudioFinishRewriteMessage =
	| { type: 'done'; buffer: ArrayBuffer | null }
	| { type: 'error'; message: string }
