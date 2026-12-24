/* vectreal-platform | Publish Export Web Worker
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

/**
 * Encodes the GLB a scene is published as, off the main thread: ambient
 * occlusion and the studio lights baked in when asked, textures to KTX2, then geometry in whichever
 * of Draco and meshopt ships it cheapest.
 * Each is seconds of CPU per texture or mesh, and on the main thread that was
 * a frozen publisher.
 *
 * A material whose own UVs a bake cannot use is baked in a UV set laid out
 * for it here, once per worker: a second layout in one worker would drift.
 *
 * It also answers which materials each bake could take, with the planners
 * the bakes run, before anything is baked.
 */

import {
	bakeLightsIntoDocument,
	DEFAULT_LIGHT_BAKE_OPTIONS,
	finishInputSignature,
	rewriteFinishMaterials,
	planBakeUvsFor,
	planLightBake
} from '@vctrl/core/light-bake'
import { ModelExporter } from '@vctrl/core/model-exporter'
import {
	bakeOcclusionIntoDocument,
	bakeReport,
	bakeWithRecovery,
	DEFAULT_OCCLUSION_BAKE_OPTIONS,
	DEFAULT_TEXEL_DENSITY,
	planOcclusionBake,
	withoutBakeUvs,
	writeBakeUvs
} from '@vctrl/core/occlusion-bake'
import { WebGLRenderer } from 'three'

import {
	createKtx2EncoderPool,
	ktx2EncodeWorkerCount
} from './ktx2-encoder-pool'

import type {
	PublishExportMessage,
	PublishExportOutcome,
	PublishExportRequest,
	StudioFinishInputs,
	StudioFinishPlanMessage,
	StudioFinishPlanRequest,
	StudioFinishRewriteMessage,
	StudioFinishRewriteRequest
} from './publish-export.worker.types'
import type { FinishBakes } from '@vctrl/core/light-bake'
import type { BakeFailure } from '@vctrl/core/occlusion-bake'

function post(
	message:
		PublishExportMessage | StudioFinishPlanMessage | StudioFinishRewriteMessage,
	transfer: Transferable[] = []
) {
	self.postMessage(message, { transfer })
}

/** How often a bake reports, at most: a slice ends every few milliseconds. */
const BAKE_PROGRESS_INTERVAL_MS = 100

/**
 * Reports a bake: its start, how far it has drawn, throttled and always to
 * the last slice, and its end however it went, at what it drew, with
 * whether its GPU times slices itself: a stalled bake's report says so.
 */
function bakeProgress(
	stage: 'occlusion' | 'lights',
	gpuTimer: () => boolean | undefined
) {
	let postedAt = -Infinity
	let drawn = 0
	const report = (fraction: number, ended?: true) =>
		post({ type: 'progress', stage, fraction, gpuTimer: gpuTimer(), ended })
	return {
		start: () => post({ type: 'progress', stage, fraction: 0 }),
		onProgress: (fraction: number) => {
			drawn = fraction
			const now = performance.now()
			if (fraction < 1 && now - postedAt < BAKE_PROGRESS_INTERVAL_MS) return
			postedAt = now
			report(fraction)
		},
		end: () => report(drawn, true)
	}
}

self.onmessage = (
	event: MessageEvent<
		PublishExportRequest | StudioFinishPlanRequest | StudioFinishRewriteRequest
	>
) => {
	if (event.data.type === 'plan') return planStudioFinish(event.data)
	if (event.data.type === 'rewrite') return rewriteStudioFinish(event.data)
	if (event.data.type === 'export') return exportForPublish(event.data)
}

/**
 * Which materials each bake would take, as the bakes themselves plan it,
 * with the UV set an export of both would lay out, planned but not made. An
 * export of one bake lays out no more than that, so it takes at least what
 * the plan says.
 */
async function planStudioFinish({ buffer }: StudioFinishPlanRequest) {
	try {
		const document = await new ModelExporter().readGlbDocument(
			new Uint8Array(buffer)
		)
		const both = { occlusion: true, lights: true }
		const layout = await planBakeUvsFor(document, both)
		const occlusion = planOcclusionBake(document, { layout })
		const lights = await planLightBake(document, layout)
		post({
			type: 'done',
			plan: {
				occlusion: bakeReport(document, occlusion.targets, occlusion.skipped),
				lights: bakeReport(document, lights.targets, lights.skipped)
			},
			inputs: {
				both: await finishInputSignature(document, layout, both),
				occlusion: await inputOf(document, { occlusion: true, lights: false }),
				lights: await inputOf(document, { occlusion: false, lights: true })
			} satisfies StudioFinishInputs
		})
	} catch (error) {
		post({
			type: 'error',
			message:
				error instanceof Error ? error.message : 'Studio finish plan failed'
		})
	}
}

/** What `bakes` alone would read, laid out as an export of only them lays it out. */
async function inputOf(
	document: Parameters<typeof finishInputSignature>[0],
	bakes: FinishBakes
) {
	return finishInputSignature(
		document,
		await planBakeUvsFor(document, bakes),
		bakes
	)
}

/**
 * The finish with the working model's material values on it, when the model
 * changed only in what no bake reads: planned as the bake planned it, so the
 * signatures compare. Null when they differ, and the finish is baked again.
 */
async function rewriteStudioFinish({
	finish,
	working,
	input: { signature, ...bakes }
}: StudioFinishRewriteRequest) {
	try {
		const exporter = new ModelExporter()
		const from = await exporter.readGlbDocument(new Uint8Array(working))
		const layout = await planBakeUvsFor(from, bakes)
		const now = await finishInputSignature(from, layout, bakes)
		if (now !== signature) return post({ type: 'done', buffer: null })
		const document = await exporter.readGlbDocument(new Uint8Array(finish))
		if (!rewriteFinishMaterials(document, from)) {
			return post({ type: 'done', buffer: null })
		}
		const { data } = await exporter.exportDocumentGLB(document)
		const buffer = data.buffer.slice(
			data.byteOffset,
			data.byteOffset + data.byteLength
		) as ArrayBuffer
		post({ type: 'done', buffer }, [buffer])
	} catch (error) {
		post({
			type: 'error',
			message:
				error instanceof Error ? error.message : 'Studio finish rewrite failed'
		})
	}
}

async function exportForPublish({
	buffer,
	draco,
	dracoWorthApplying,
	ktx2,
	occlusion,
	lights,
	generateUvs = true
}: PublishExportRequest) {
	let occlusionReport: PublishExportOutcome['occlusion']
	let lightsReport: PublishExportOutcome['lights']
	let uvLayoutFailure: string | undefined
	let finishInput: PublishExportOutcome['finishInput']
	// On a canvas nothing displays. Each bake attempt makes its own, only when
	// it has something to bake, and `bakeWithRecovery` disposes it, so a GPU
	// reset in one bake never reaches the next. A failed bake publishes the
	// model without it, so its reason is reported, not thrown.
	let gpuTimer: boolean | undefined
	const bakeRenderer = () => {
		const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(1, 1) })
		gpuTimer = renderer.extensions.has('EXT_disjoint_timer_query_webgl2')
		return renderer
	}
	// Textures encode in workers of their own, several at once.
	const encoders = ktx2
		? createKtx2EncoderPool(
				() =>
					new Worker(new URL('./ktx2-encode.worker.ts', import.meta.url), {
						type: 'module'
					})
			)
		: undefined
	try {
		const result = await new ModelExporter().exportGlbForPublish(
			new Uint8Array(buffer),
			{
				draco,
				dracoWorthApplying,
				bake:
					occlusion || lights
						? async (document) => {
								// Laid out before either bake, so both bake in the one set.
								let layout = await planBakeUvsFor(document, {
									occlusion,
									lights: Boolean(lights)
								})
								if (layout && !generateUvs) {
									layout = withoutBakeUvs(layout, 'too-detailed')
								}
								// Before the layout is written, as a rewrite plans it again.
								const bakes = { occlusion, lights: Boolean(lights) }
								finishInput = {
									signature: await finishInputSignature(
										document,
										layout,
										bakes
									),
									...bakes
								}
								if (layout?.primitives.length) {
									post({ type: 'progress', stage: 'uvs' })
									try {
										await writeBakeUvs(layout)
									} catch (error) {
										/*
										  Not the model's size: its WebAssembly would not load, or
										  xatlas refused a part. A fault to report, not to simplify,
										  and no cost to the materials that never needed it: the
										  bakes go on as without a layout, and the ones that needed
										  it keep their own UV reasons.
										*/
										uvLayoutFailure =
											error instanceof Error ? error.message : String(error)
										layout = undefined
										// Baked without the layout it was signed with, and the
										// failure may not repeat: the next change bakes again.
										finishInput = undefined
									}
								}
								/*
								  Each bake reports its start, before the seconds it spends
								  on its scene ahead of the first slice, and its end however
								  it ended, drawn or not: a limit runs on a bake between
								  the two, and on nothing after it.
								*/
								// Occlusion first: the light bake bakes past it.
								if (occlusion) {
									const progress = bakeProgress('occlusion', () => gpuTimer)
									progress.start()
									occlusionReport = await bakeWithRecovery(
										(renderer, options) =>
											bakeOcclusionIntoDocument(
												document,
												renderer,
												options,
												progress.onProgress,
												layout
											),
										bakeRenderer,
										{
											...DEFAULT_OCCLUSION_BAKE_OPTIONS,
											texelDensity: DEFAULT_TEXEL_DENSITY
										}
									)
									progress.end()
								}
								if (lights) {
									const progress = bakeProgress('lights', () => gpuTimer)
									progress.start()
									lightsReport = await bakeWithRecovery(
										(renderer, options) =>
											bakeLightsIntoDocument(
												document,
												lights,
												renderer,
												options,
												progress.onProgress,
												layout
											),
										bakeRenderer,
										{
											...DEFAULT_LIGHT_BAKE_OPTIONS,
											texelDensity: DEFAULT_TEXEL_DENSITY
										}
									)
									progress.end()
								}
								// With nothing left to bake, the failure is the outcome.
								const reports = [occlusionReport, lightsReport]
								if (
									uvLayoutFailure !== undefined &&
									reports.every(
										(report) =>
											!report ||
											('baked' in report && report.baked.length === 0)
									)
								) {
									const failure: BakeFailure = {
										failed: 'unexpected',
										detail: uvLayoutFailure
									}
									if (occlusion) occlusionReport = failure
									if (lights) lightsReport = failure
								}
							}
						: undefined,
				ktx2: encoders
					? {
							encode: encoders.encode,
							concurrency: ktx2EncodeWorkerCount(),
							onProgress: (texturesDone, texturesTotal) =>
								post({
									type: 'progress',
									stage: 'textures',
									texturesDone,
									texturesTotal
								})
						}
					: undefined
			}
		)

		const output = result.data.buffer.slice(
			result.data.byteOffset,
			result.data.byteOffset + result.data.byteLength
		) as ArrayBuffer
		post(
			{
				type: 'done',
				buffer: output,
				geometryCodec: result.geometryCodec,
				geometrySizes: result.geometrySizes,
				textureBytes: result.textureBytes,
				textures: result.textures,
				occlusion: occlusionReport,
				lights: lightsReport,
				uvLayoutFailure,
				finishInput
			},
			[output]
		)
	} catch (error) {
		post({
			type: 'error',
			message: error instanceof Error ? error.message : 'Publish export failed'
		})
	} finally {
		encoders?.dispose()
	}
}
