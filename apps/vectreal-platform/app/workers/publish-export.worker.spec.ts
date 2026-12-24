import { Document, WebIO } from '@gltf-transform/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { planBakeUvsFor } from '../../../../packages/core/src/light-bake/bake-into-document'
import { finishInputSignature } from '../../../../packages/core/src/light-bake/finish-input'

import type {
	PublishExportMessage,
	PublishExportRequest,
	StudioFinishPlanRequest,
	StudioFinishRewriteRequest
} from './publish-export.worker.types'

/**
 * What the worker does with a request: the core functions it runs are pinned
 * in `@vctrl/core`; this covers how the request reaches them and how their
 * results reach the main thread.
 */
const mocks = vi.hoisted(() => ({
	exportGlbForPublish: vi.fn(),
	readGlbDocument: vi.fn(),
	exportDocumentGLB: vi.fn(),
	/** Stands in for the KTX2 pass, handed what the worker passed as `ktx2`. */
	compressTextures: vi.fn(),
	createEncoderPool: vi.fn(),
	poolEncode: vi.fn(),
	disposePool: vi.fn(),
	bakeOcclusionIntoDocument: vi.fn(),
	bakeLightsIntoDocument: vi.fn(),
	writeBakeUvs: vi.fn(),
	createRenderer: vi.fn(),
	disposeRenderer: vi.fn(),
	forceContextLoss: vi.fn(),
	/** Whether the renderers the mock makes have a GPU timer. */
	gpuTimer: false
}))

/** The options the worker bakes with, as core's defaults stand in the mock. */
const OCCLUSION_OPTIONS = { resolution: 512, samples: 256, distance: 0.25 }
const LIGHT_OPTIONS = { resolution: 512, samples: 128 }
/** What the worker bakes with: the defaults, sized by texel density. */
const BAKED_OCCLUSION = { ...OCCLUSION_OPTIONS, texelDensity: 512 }
const BAKED_LIGHTS = { ...LIGHT_OPTIONS, texelDensity: 512 }

/** A renderer the mock made, whose context a test can lose. */
interface FakeRenderer {
	lost: boolean
}

vi.mock('@vctrl/core/model-exporter', () => ({
	ModelExporter: class {
		exportGlbForPublish = mocks.exportGlbForPublish
		readGlbDocument = mocks.readGlbDocument
		exportDocumentGLB = mocks.exportDocumentGLB
	}
}))
// The real recovery and planners, so these cover how the worker relies on them.
vi.mock('@vctrl/core/occlusion-bake', async () => {
	const core = await vi.importActual<
		typeof import('../../../../packages/core/src/occlusion-bake')
	>('../../../../packages/core/src/occlusion-bake')
	return {
		bakeOcclusionIntoDocument: mocks.bakeOcclusionIntoDocument,
		bakeWithRecovery: core.bakeWithRecovery,
		bakeReport: core.bakeReport,
		planOcclusionBake: core.planOcclusionBake,
		planBakeUvs: core.planBakeUvs,
		withoutBakeUvs: core.withoutBakeUvs,
		writeBakeUvs: mocks.writeBakeUvs,
		DEFAULT_OCCLUSION_BAKE_OPTIONS: OCCLUSION_OPTIONS,
		DEFAULT_TEXEL_DENSITY: 512
	}
})
vi.mock('@vctrl/core/light-bake', async () => {
	const core = await vi.importActual<
		typeof import('../../../../packages/core/src/light-bake/bake-into-document')
	>('../../../../packages/core/src/light-bake/bake-into-document')
	const finish = await vi.importActual<
		typeof import('../../../../packages/core/src/light-bake/finish-input')
	>('../../../../packages/core/src/light-bake/finish-input')
	return {
		bakeLightsIntoDocument: mocks.bakeLightsIntoDocument,
		planLightBake: core.planLightBake,
		planBakeUvsFor: core.planBakeUvsFor,
		finishInputSignature: finish.finishInputSignature,
		rewriteFinishMaterials: finish.rewriteFinishMaterials,
		DEFAULT_LIGHT_BAKE_OPTIONS: LIGHT_OPTIONS
	}
})
vi.mock('three', () => ({
	WebGLRenderer: class implements FakeRenderer {
		lost = false
		constructor() {
			mocks.createRenderer(this)
		}
		dispose = mocks.disposeRenderer
		forceContextLoss = mocks.forceContextLoss
		getContext = () => ({ isContextLost: () => this.lost })
		extensions = {
			has: (name: string) =>
				name === 'EXT_disjoint_timer_query_webgl2' && mocks.gpuTimer
		}
	}
}))
vi.mock('./ktx2-encoder-pool', () => ({
	createKtx2EncoderPool: (createWorker: () => Worker) => {
		mocks.createEncoderPool(createWorker)
		return { encode: mocks.poolEncode, dispose: mocks.disposePool }
	},
	ktx2EncodeWorkerCount: () => 3
}))

const posted: Array<{ message: PublishExportMessage; transfer: unknown }> = []
const report = { encoded: ['color'], kept: [] }
const occlusionReport = {
	baked: ['body'],
	skipped: [{ material: 'glass', reason: 'no-uv0' }]
}
const lightsReport = { baked: ['body'], skipped: [] }
const lighting = {
	environment: {
		map: 'nature-park',
		resolution: '1k',
		quality: 'lossless',
		intensity: 1,
		rotation: 0
	},
	lights: [
		{
			role: 'key',
			enabled: true,
			azimuth: 45,
			elevation: 45,
			size: 20,
			intensity: 1,
			color: '#ffffff'
		}
	]
} satisfies PublishExportRequest['lights']
/** What the export hands its `bake` hook. */
const exportedDocument = new Document()

async function send({
	occlusion = false,
	lights = false,
	...request
}: Omit<PublishExportRequest, 'type' | 'buffer' | 'occlusion' | 'lights'> &
	Partial<Pick<PublishExportRequest, 'occlusion' | 'lights'>>) {
	const buffer = (await new WebIO().writeBinary(new Document())).slice()
		.buffer as ArrayBuffer
	await (
		self.onmessage as (event: MessageEvent<PublishExportRequest>) => unknown
	)({
		data: { type: 'export', buffer, occlusion, lights, ...request }
	} as MessageEvent)
	return posted.map(({ message }) => message)
}

beforeEach(async () => {
	posted.length = 0
	vi.clearAllMocks()
	mocks.gpuTimer = false
	vi.stubGlobal('self', globalThis)
	vi.stubGlobal(
		'postMessage',
		(message: PublishExportMessage, options: { transfer: unknown }) =>
			posted.push({ message, transfer: options.transfer })
	)
	mocks.compressTextures.mockImplementation(async ({ onProgress }) => {
		onProgress(0, 1)
		return report
	})
	// Asks for its renderer, as the real bake does when it has a material.
	mocks.bakeOcclusionIntoDocument.mockImplementation(
		async (_document: Document, renderer: () => unknown) => {
			renderer()
			return occlusionReport
		}
	)
	vi.stubGlobal('OffscreenCanvas', class {})
	mocks.exportGlbForPublish.mockImplementation(
		async (
			_glb: Uint8Array,
			options: {
				ktx2?: unknown
				bake?: (document: Document) => Promise<void>
			}
		) => {
			await options.bake?.(exportedDocument)
			return {
				data: new Uint8Array([1, 2, 3]),
				geometryCodec: 'meshopt',
				geometrySizes: { none: 3, meshopt: 2 },
				textureBytes: 7,
				textures: options.ktx2
					? await mocks.compressTextures(options.ktx2)
					: undefined
			}
		}
	)
	vi.resetModules()
	await import('./publish-export.worker')
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('the publish export worker', () => {
	it('passes the geometry settings through and encodes textures when asked', async () => {
		const messages = await send({
			draco: { method: 'edgebreaker' },
			dracoWorthApplying: false,
			ktx2: true
		})

		expect(mocks.exportGlbForPublish).toHaveBeenCalledWith(
			expect.any(Uint8Array),
			expect.objectContaining({
				draco: { method: 'edgebreaker' },
				dracoWorthApplying: false
			})
		)
		expect(mocks.compressTextures).toHaveBeenCalledOnce()
		expect(messages).toContainEqual({
			type: 'progress',
			stage: 'textures',
			texturesDone: 0,
			texturesTotal: 1
		})

		const done = messages.at(-1)
		expect(done).toMatchObject({
			type: 'done',
			geometryCodec: 'meshopt',
			geometrySizes: { none: 3, meshopt: 2 },
			textureBytes: 7,
			textures: report
		})
		const { buffer } = done as { buffer: ArrayBuffer }
		expect(Array.from(new Uint8Array(buffer))).toEqual([1, 2, 3])
		expect(posted.at(-1)?.transfer).toEqual([buffer])
	})

	it('leaves textures alone when KTX2 is off', async () => {
		const messages = await send({ dracoWorthApplying: true, ktx2: false })

		expect(mocks.compressTextures).not.toHaveBeenCalled()
		expect(messages.at(-1)).toMatchObject({ type: 'done', textures: undefined })
	})

	it('bakes occlusion into the published copy when asked, and reports it', async () => {
		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true
		})

		expect(mocks.bakeOcclusionIntoDocument).toHaveBeenCalledWith(
			exportedDocument,
			expect.any(Function),
			BAKED_OCCLUSION,
			expect.any(Function),
			// Every material bakes on its own UVs, so there is no layout.
			undefined
		)
		expect(mocks.disposeRenderer).toHaveBeenCalledOnce()
		expect(mocks.forceContextLoss).toHaveBeenCalledOnce()
		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: occlusionReport
		})
	})

	describe('with a material whose own UVs a bake cannot use', () => {
		/** Exports `document` instead, so its bake hook sees that model. */
		const exporting = (document: Document) =>
			mocks.exportGlbForPublish.mockImplementationOnce(
				async (
					_glb: Uint8Array,
					options: { bake?: (document: Document) => Promise<void> }
				) => {
					await options.bake?.(document)
					return { data: new Uint8Array([1]), geometryCodec: 'none' }
				}
			)
		const layoutOf = (call: unknown[] | undefined) =>
			call?.at(-1) as
				| { texCoord: number; materials: Map<{ getName(): string }, unknown> }
				| undefined

		it('lays out a UV set once, says so first, and bakes both in it', async () => {
			exporting(quadDocument({ uvs: false }))
			mocks.bakeLightsIntoDocument.mockResolvedValue(lightsReport)

			const messages = await send({
				dracoWorthApplying: true,
				ktx2: false,
				occlusion: true,
				lights: lighting
			})

			expect(mocks.writeBakeUvs).toHaveBeenCalledOnce()
			const [planned] = mocks.writeBakeUvs.mock.calls[0]
			expect(planned.texCoord).toBe(1)
			expect(planned.primitives).toHaveLength(1)
			expect(messages.slice(0, 2)).toEqual([
				{ type: 'progress', stage: 'uvs' },
				// The layout is done: the limit on it stops here.
				{ type: 'progress', stage: 'occlusion', fraction: 0 }
			])
			const occlusionLayout = layoutOf(
				mocks.bakeOcclusionIntoDocument.mock.calls[0]
			)
			expect(occlusionLayout).toBe(planned)
			expect(layoutOf(mocks.bakeLightsIntoDocument.mock.calls[0])).toBe(planned)
		})

		it('lays out nothing when told not to, and reports its materials as too detailed', async () => {
			exporting(quadDocument({ uvs: false }))

			const messages = await send({
				dracoWorthApplying: true,
				ktx2: false,
				occlusion: true,
				generateUvs: false
			})

			expect(mocks.writeBakeUvs).not.toHaveBeenCalled()
			expect(messages).not.toContainEqual({ type: 'progress', stage: 'uvs' })
			const layout = layoutOf(mocks.bakeOcclusionIntoDocument.mock.calls[0])
			expect(
				[...layout!.materials].map(([material, reason]) => [
					material.getName(),
					reason
				])
			).toEqual([['card', 'too-detailed']])
		})

		describe('when the layout fails for a reason other than size', () => {
			const detail = 'Failed to fetch dynamically imported module'
			beforeEach(async () => {
				// The real planners behind the bakes, so each says what it would take.
				const { planOcclusionBake, bakeReport } =
					await import('@vctrl/core/occlusion-bake')
				const { planLightBake } = await import('@vctrl/core/light-bake')
				mocks.writeBakeUvs.mockRejectedValueOnce(new Error(detail))
				mocks.bakeOcclusionIntoDocument.mockImplementation(
					async (document: Document, _r, _o, _p, layout) => {
						const plan = planOcclusionBake(document, { layout })
						return bakeReport(document, plan.targets, plan.skipped)
					}
				)
				mocks.bakeLightsIntoDocument.mockImplementation(
					async (document: Document, _l, _r, _o, _p, layout) => {
						const plan = await planLightBake(document, layout)
						return bakeReport(document, plan.targets, plan.skipped)
					}
				)
			})

			it('bakes what never needed it as before, the rest skipped for its own UVs, the failure kept for error tracking', async () => {
				const document = quadDocument({ uvs: true })
				const raw = quadDocument({ uvs: false })
				const part = raw.getRoot().listMeshes()[0].listPrimitives()[0]
				const copy = document
					.createPrimitive()
					.setAttribute(
						'POSITION',
						document
							.createAccessor()
							.setType('VEC3')
							.setArray(part.getAttribute('POSITION')!.getArray())
					)
					.setIndices(
						document
							.createAccessor()
							.setType('SCALAR')
							.setArray(part.getIndices()!.getArray())
					)
					.setMaterial(document.createMaterial('raw'))
				document
					.getRoot()
					.listScenes()[0]
					.addChild(
						document
							.createNode()
							.setTranslation([0, 0, 2])
							.setMesh(document.createMesh().addPrimitive(copy))
					)
				exporting(document)

				const messages = await send({
					dracoWorthApplying: true,
					ktx2: false,
					occlusion: true,
					lights: lighting
				})

				const skipped = [{ material: 'raw', reason: 'no-uv0' }]
				expect(messages.at(-1)).toMatchObject({
					type: 'done',
					occlusion: { baked: ['card'], skipped },
					lights: { baked: ['card'], skipped },
					uvLayoutFailure: detail
				})
				// Baked without the layout it planned, so no change keeps it.
				expect(messages.at(-1)).not.toHaveProperty('finishInput.signature')
			})

			it('is the outcome when nothing is left to bake', async () => {
				exporting(quadDocument({ uvs: false }))

				const messages = await send({
					dracoWorthApplying: true,
					ktx2: false,
					occlusion: true,
					lights: lighting
				})

				expect(messages.at(-1)).toMatchObject({
					type: 'done',
					occlusion: { failed: 'unexpected', detail },
					lights: { failed: 'unexpected', detail },
					uvLayoutFailure: detail
				})
			})
		})

		it('lays out nothing, and says nothing, when no bake was asked for', async () => {
			exporting(quadDocument({ uvs: false }))

			const messages = await send({ dracoWorthApplying: true, ktx2: false })

			expect(mocks.writeBakeUvs).not.toHaveBeenCalled()
			expect(messages).not.toContainEqual({ type: 'progress', stage: 'uvs' })
		})
	})

	it('reports each bake’s start, then how far it has drawn, a few times a second and always its end', async () => {
		const reportDrawn = async (onProgress: (fraction: number) => void) => {
			onProgress(0.25)
			// Sooner than the interval after the last, so held back.
			onProgress(0.5)
			onProgress(1)
		}
		mocks.bakeOcclusionIntoDocument.mockImplementation(
			async (_d, _r, _o, onProgress) => {
				await reportDrawn(onProgress)
				return occlusionReport
			}
		)
		mocks.bakeLightsIntoDocument.mockImplementation(
			async (_d, _l, _r, _o, onProgress) => {
				await reportDrawn(onProgress)
				return lightsReport
			}
		)

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true,
			lights: lighting
		})

		expect(messages.filter(({ type }) => type === 'progress')).toEqual([
			{ type: 'progress', stage: 'occlusion', fraction: 0 },
			{ type: 'progress', stage: 'occlusion', fraction: 0.25 },
			{ type: 'progress', stage: 'occlusion', fraction: 1 },
			{ type: 'progress', stage: 'occlusion', fraction: 1, ended: true },
			{ type: 'progress', stage: 'lights', fraction: 0 },
			{ type: 'progress', stage: 'lights', fraction: 0.25 },
			{ type: 'progress', stage: 'lights', fraction: 1 },
			{ type: 'progress', stage: 'lights', fraction: 1, ended: true }
		])
	})

	it('reports the end of a bake that drew nothing or failed, at what it drew, so no limit outlives it', async () => {
		// The occlusion bake has nothing to draw; the light bake fails.
		mocks.bakeOcclusionIntoDocument.mockResolvedValue({
			baked: [],
			skipped: []
		})
		mocks.bakeLightsIntoDocument.mockRejectedValue(new Error('no'))

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true,
			lights: lighting
		})

		expect(messages.filter(({ type }) => type === 'progress')).toEqual([
			{ type: 'progress', stage: 'occlusion', fraction: 0 },
			{ type: 'progress', stage: 'occlusion', fraction: 0, ended: true },
			{ type: 'progress', stage: 'lights', fraction: 0 },
			{ type: 'progress', stage: 'lights', fraction: 0, ended: true }
		])
	})

	it.each([true, false])(
		'says with each report whether the GPU times slices itself (%s)',
		async (gpuTimer) => {
			mocks.gpuTimer = gpuTimer
			mocks.bakeOcclusionIntoDocument.mockImplementation(
				async (_d, renderer: () => unknown, _o, onProgress) => {
					renderer()
					onProgress(1)
					return occlusionReport
				}
			)

			const messages = await send({
				dracoWorthApplying: true,
				ktx2: false,
				occlusion: true,
				lights: false
			})

			expect(messages).toContainEqual({
				type: 'progress',
				stage: 'occlusion',
				fraction: 1,
				gpuTimer
			})
		}
	)

	it('bakes nothing unless asked', async () => {
		const messages = await send({ dracoWorthApplying: true, ktx2: false })

		expect(mocks.exportGlbForPublish).toHaveBeenCalledWith(
			expect.any(Uint8Array),
			expect.objectContaining({ bake: undefined })
		)
		expect(mocks.bakeOcclusionIntoDocument).not.toHaveBeenCalled()
		expect(mocks.bakeLightsIntoDocument).not.toHaveBeenCalled()
		expect(mocks.createRenderer).not.toHaveBeenCalled()
		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: undefined,
			lights: undefined
		})
	})

	it('bakes the lights after the occlusion, each on a renderer of its own, and reports both', async () => {
		const order: string[] = []
		mocks.bakeOcclusionIntoDocument.mockImplementation(
			async (_document: Document, renderer: () => unknown) => {
				order.push('occlusion')
				renderer()
				return occlusionReport
			}
		)
		mocks.bakeLightsIntoDocument.mockImplementation(
			async (
				_document: Document,
				_lighting: unknown,
				renderer: () => unknown
			) => {
				order.push('lights')
				renderer()
				return lightsReport
			}
		)

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true,
			lights: lighting
		})

		expect(order).toEqual(['occlusion', 'lights'])
		expect(mocks.bakeLightsIntoDocument).toHaveBeenCalledWith(
			exportedDocument,
			lighting,
			expect.any(Function),
			BAKED_LIGHTS,
			expect.any(Function),
			undefined
		)
		expect(mocks.createRenderer).toHaveBeenCalledTimes(2)
		expect(mocks.disposeRenderer).toHaveBeenCalledTimes(2)
		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: occlusionReport,
			lights: lightsReport
		})
	})

	it('publishes without the lights when the GPU resets on every try, keeping the occlusion', async () => {
		mocks.bakeLightsIntoDocument.mockImplementation(
			async (_d: Document, _l: unknown, renderer: () => FakeRenderer) => {
				renderer().lost = true
				throw new Error('The GPU reset while baking the studio lights')
			}
		)

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true,
			lights: lighting
		})

		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: occlusionReport,
			lights: {
				failed: 'gpu-reset',
				detail: 'The GPU reset while baking the studio lights'
			}
		})
		expect(mocks.bakeLightsIntoDocument).toHaveBeenCalledTimes(3)
	})

	it('gives the light bake a fresh renderer after the occlusion bake lost its own', async () => {
		const occlusionRenderers: FakeRenderer[] = []
		mocks.bakeOcclusionIntoDocument.mockImplementation(
			async (_d: Document, renderer: () => FakeRenderer) => {
				const current = renderer()
				occlusionRenderers.push(current)
				if (occlusionRenderers.length === 1) {
					current.lost = true
					throw new Error('The GPU reset while baking body')
				}
				return occlusionReport
			}
		)
		let lightsRenderer: FakeRenderer | undefined
		mocks.bakeLightsIntoDocument.mockImplementation(
			async (_d: Document, _l: unknown, renderer: () => FakeRenderer) => {
				lightsRenderer = renderer()
				return lightsReport
			}
		)

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true,
			lights: lighting
		})

		expect(lightsRenderer?.lost).toBe(false)
		expect(occlusionRenderers).not.toContain(lightsRenderer)
		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: { ...occlusionReport, recovered: 'retried' },
			lights: lightsReport
		})
	})

	it('bakes at lower detail after a second reset, and says so only in the report', async () => {
		const options: unknown[] = []
		mocks.bakeOcclusionIntoDocument.mockImplementation(
			async (_d: Document, renderer: () => FakeRenderer, used: unknown) => {
				options.push(used)
				if (options.length < 3) {
					renderer().lost = true
					throw new Error('The GPU reset while baking body')
				}
				return occlusionReport
			}
		)

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true
		})

		expect(options).toEqual([
			BAKED_OCCLUSION,
			BAKED_OCCLUSION,
			{ ...BAKED_OCCLUSION, resolution: 256, texelDensity: 256, samples: 128 }
		])
		// The defaults the next bake starts from are as they were.
		expect(OCCLUSION_OPTIONS).toEqual({
			resolution: 512,
			samples: 256,
			distance: 0.25
		})
		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: { ...occlusionReport, recovered: 'lower-detail' }
		})
	})

	it('publishes without occlusion when no renderer can be made, and does not retry', async () => {
		mocks.createRenderer.mockImplementationOnce(() => {
			throw new Error('Error creating WebGL context.')
		})

		const messages = await send({
			dracoWorthApplying: true,
			ktx2: false,
			occlusion: true
		})

		expect(mocks.bakeOcclusionIntoDocument).toHaveBeenCalledOnce()
		expect(messages.at(-1)).toMatchObject({
			type: 'done',
			occlusion: {
				failed: 'no-webgl',
				detail: 'Error creating WebGL context.'
			}
		})
	})

	it('encodes textures through its pool, as many at once as it has workers, and ends the pool', async () => {
		const started: string[] = []
		vi.stubGlobal(
			'Worker',
			class {
				constructor(url: URL, options: WorkerOptions) {
					started.push(`${url.pathname} ${options.type}`)
				}
			}
		)
		await send({ dracoWorthApplying: true, ktx2: true })

		expect(mocks.createEncoderPool).toHaveBeenCalledOnce()
		mocks.createEncoderPool.mock.calls[0][0]()
		expect(started).toEqual([
			expect.stringMatching(/\/ktx2-encode\.worker\.ts module$/)
		])
		expect(mocks.compressTextures).toHaveBeenCalledWith(
			expect.objectContaining({ encode: mocks.poolEncode, concurrency: 3 })
		)
		expect(mocks.disposePool).toHaveBeenCalledOnce()
	})

	it('ends the pool when the export fails', async () => {
		mocks.exportGlbForPublish.mockRejectedValue(new Error('Out of memory'))

		await send({ dracoWorthApplying: true, ktx2: true })

		expect(mocks.disposePool).toHaveBeenCalledOnce()
	})

	it('starts no encode workers when KTX2 is off', async () => {
		await send({ dracoWorthApplying: true, ktx2: false })

		expect(mocks.createEncoderPool).not.toHaveBeenCalled()
	})

	it('reports a failure instead of throwing it away', async () => {
		mocks.exportGlbForPublish.mockRejectedValue(
			new Error('Draco encoder failed')
		)

		const messages = await send({ dracoWorthApplying: true, ktx2: false })

		expect(messages).toEqual([
			{ type: 'error', message: 'Draco encoder failed' }
		])
	})
})

/** One quad, its UVs inside the unit square, or none at all. */
function quadDocument({
	uvs,
	textured = false
}: {
	uvs: boolean
	textured?: boolean
}) {
	const document = new Document()
	const buffer = document.createBuffer()
	const primitive = document
		.createPrimitive()
		.setAttribute(
			'POSITION',
			document
				.createAccessor()
				.setBuffer(buffer)
				.setType('VEC3')
				.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))
		)
		.setIndices(
			document
				.createAccessor()
				.setBuffer(buffer)
				.setType('SCALAR')
				.setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
		)
		.setMaterial(document.createMaterial('card'))
	if (textured) {
		primitive.getMaterial()!.setBaseColorTexture(document.createTexture())
	}
	if (uvs) {
		primitive.setAttribute(
			'TEXCOORD_0',
			document
				.createAccessor()
				.setBuffer(buffer)
				.setType('VEC2')
				.setArray(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]))
		)
	}
	document
		.createScene()
		.addChild(
			document
				.createNode()
				.setMesh(document.createMesh().addPrimitive(primitive))
		)
	return document
}

async function sendPlan() {
	const buffer = new ArrayBuffer(4)
	await (
		self.onmessage as (event: MessageEvent<StudioFinishPlanRequest>) => unknown
	)({ data: { type: 'plan', buffer } } as MessageEvent)
	return { buffer, messages: posted.map(({ message }) => message) }
}

describe('planning the studio finish in the publish worker', () => {
	it('answers which materials each bake would take, and bakes nothing', async () => {
		mocks.readGlbDocument.mockResolvedValue(quadDocument({ uvs: true }))

		const { buffer, messages } = await sendPlan()

		expect(mocks.readGlbDocument).toHaveBeenCalledWith(new Uint8Array(buffer))
		expect(messages).toEqual([
			{
				type: 'done',
				plan: {
					occlusion: { baked: ['card'], skipped: [] },
					lights: { baked: ['card'], skipped: [] }
				},
				inputs: expect.any(Object)
			}
		])
		expect(mocks.exportGlbForPublish).not.toHaveBeenCalled()
		expect(mocks.createRenderer).not.toHaveBeenCalled()
	})

	it('plans a UV set for a material without its own, so both bakes would take it', async () => {
		mocks.readGlbDocument.mockResolvedValue(quadDocument({ uvs: false }))

		const { messages } = await sendPlan()

		expect(messages).toEqual([
			{
				type: 'done',
				plan: {
					occlusion: { baked: ['card'], skipped: [] },
					lights: { baked: ['card'], skipped: [] }
				},
				inputs: expect.any(Object)
			}
		])
		expect(mocks.writeBakeUvs).not.toHaveBeenCalled()
	})

	it('names why a bake would take nothing', async () => {
		// A texture reads the UVs it lacks, so a layout would move it.
		mocks.readGlbDocument.mockResolvedValue(
			quadDocument({ uvs: false, textured: true })
		)

		const { messages } = await sendPlan()

		const skipped = [{ material: 'card', reason: 'no-uv0' }]
		expect(messages).toEqual([
			{
				type: 'done',
				plan: {
					occlusion: { baked: [], skipped },
					lights: { baked: [], skipped }
				},
				inputs: expect.any(Object)
			}
		])
	})

	// The halves of the key a finish is kept under: the plan's is what it is
	// looked up by, the bake's what it was written under.
	it.each([
		['occlusion', { occlusion: true, lights: false }],
		['lights', { occlusion: false, lights: true }],
		['both', { occlusion: true, lights: true }]
	] as const)(
		'says what %s would read, as an export of only those bakes records it',
		async (id, bakes) => {
			mocks.readGlbDocument.mockResolvedValue(quadDocument({ uvs: false }))
			const { messages } = await sendPlan()
			const planned = (
				messages[0] as unknown as { inputs: Record<string, string> }
			).inputs[id]
			posted.length = 0
			const document = quadDocument({ uvs: false })
			mocks.exportGlbForPublish.mockImplementationOnce(
				async (
					_glb: Uint8Array,
					options: { bake?: (document: Document) => Promise<void> }
				) => {
					await options.bake?.(document)
					return {
						data: new Uint8Array([1]),
						geometryCodec: 'none',
						textureBytes: 0
					}
				}
			)

			const exported = await send({
				dracoWorthApplying: false,
				ktx2: false,
				occlusion: bakes.occlusion,
				lights: bakes.lights && lighting
			})

			expect(planned).toEqual(expect.any(String))
			expect(exported.find(({ type }) => type === 'done')).toMatchObject({
				finishInput: { signature: planned, ...bakes }
			})
		}
	)

	it('ignores a request it does not know', async () => {
		await (self.onmessage as (event: MessageEvent) => unknown)({
			data: { type: 'unknown' }
		} as MessageEvent)

		expect(posted).toEqual([])
		expect(mocks.exportGlbForPublish).not.toHaveBeenCalled()
		expect(mocks.readGlbDocument).not.toHaveBeenCalled()
	})

	it('reports a model it cannot read instead of throwing it away', async () => {
		mocks.readGlbDocument.mockRejectedValue(new Error('Not a GLB'))

		const { messages } = await sendPlan()

		expect(messages).toEqual([{ type: 'error', message: 'Not a GLB' }])
	})
})

async function sendRewrite(input: StudioFinishRewriteRequest['input']) {
	const finish = new ArrayBuffer(4)
	const working = new ArrayBuffer(8)
	await (
		self.onmessage as (
			event: MessageEvent<StudioFinishRewriteRequest>
		) => unknown
	)({
		data: { type: 'rewrite', finish, working, input }
	} as MessageEvent)
	return posted.map(({ message }) => message)
}

describe('rewriting a studio finish in the publish worker', () => {
	const bakes = { occlusion: true, lights: true }
	const signatureOf = async (document: Document) =>
		finishInputSignature(document, await planBakeUvsFor(document, bakes), bakes)

	it("writes the working model's material values onto the finish", async () => {
		const finish = quadDocument({ uvs: true })
		const working = quadDocument({ uvs: true })
		working.getRoot().listMaterials()[0].setMetallicFactor(0)
		const signature = await signatureOf(quadDocument({ uvs: true }))
		mocks.readGlbDocument
			.mockResolvedValueOnce(working)
			.mockResolvedValueOnce(finish)
		mocks.exportDocumentGLB.mockResolvedValue({
			data: new Uint8Array([4, 5])
		})

		const messages = await sendRewrite({ signature, ...bakes })

		expect(finish.getRoot().listMaterials()[0].getMetallicFactor()).toBe(0)
		expect(mocks.exportDocumentGLB).toHaveBeenCalledWith(finish)
		expect(messages).toEqual([
			{ type: 'done', buffer: new Uint8Array([4, 5]).buffer }
		])
	})

	it('answers null when the finish lists other materials', async () => {
		const working = quadDocument({ uvs: true })
		const signature = await signatureOf(quadDocument({ uvs: true }))
		const finish = quadDocument({ uvs: true })
		finish.getRoot().listMaterials()[0].setName('other')
		mocks.readGlbDocument
			.mockResolvedValueOnce(working)
			.mockResolvedValueOnce(finish)

		const messages = await sendRewrite({ signature, ...bakes })

		expect(messages).toEqual([{ type: 'done', buffer: null }])
		expect(mocks.exportDocumentGLB).not.toHaveBeenCalled()
	})

	it('answers null, writing nothing, when the bakes would read something new', async () => {
		const signature = await signatureOf(quadDocument({ uvs: true }))
		const moved = quadDocument({ uvs: true })
		moved.getRoot().listNodes()[0].setTranslation([0, 1, 0])
		mocks.readGlbDocument.mockResolvedValueOnce(moved)

		const messages = await sendRewrite({ signature, ...bakes })

		expect(messages).toEqual([{ type: 'done', buffer: null }])
		expect(mocks.exportDocumentGLB).not.toHaveBeenCalled()
	})

	it('records with each bake what it read, as a rewrite plans it again', async () => {
		const document = quadDocument({ uvs: true })
		mocks.exportGlbForPublish.mockImplementationOnce(
			async (
				_glb: Uint8Array,
				options: { bake?: (document: Document) => Promise<void> }
			) => {
				await options.bake?.(document)
				return {
					data: new Uint8Array([1]),
					geometryCodec: 'none',
					textureBytes: 0
				}
			}
		)

		const messages = await send({
			dracoWorthApplying: false,
			ktx2: false,
			occlusion: true,
			lights: lighting
		})

		expect(messages.find(({ type }) => type === 'done')).toMatchObject({
			finishInput: {
				signature: await signatureOf(quadDocument({ uvs: true })),
				...bakes
			}
		})
	})
})
