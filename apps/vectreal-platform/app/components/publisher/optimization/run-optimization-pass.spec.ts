import {
	SupersededError,
	TextureCompressionError
} from '@vctrl/core/model-optimizer'
import { toast } from 'sonner'
import { afterEach, beforeEach, vi } from 'vitest'

import { balancedPreset } from '../../../constants/optimizations'
import { LOAD_GEOMETRY_STEP, PREPARE_STEP, SYNC_STEP } from './model'
import { runOptimizationPass } from './run-optimization-pass'

import type { SceneOptimizationRuntimeState } from '../../../types/scene-optimization'
import type { OptimizationPassDeps } from './run-optimization-pass'
import type { MaterialOverride } from '@vctrl/core'
import type { Optimizations } from '@vctrl/core'

const { runGeometryOptimizationsInWorker } = vi.hoisted(() => ({
	runGeometryOptimizationsInWorker: vi.fn()
}))

vi.mock('./utils/geometry-worker', () => ({
	OPTIMIZATION_STEP_TIMEOUT_MS: 90_000,
	MODEL_SYNC_TIMEOUT_MS: 60_000,
	runGeometryOptimizationsInWorker
}))

/* Whether this browser can write a format. Every case but Safari's says yes. */
const { canEncodeImage } = vi.hoisted(() => ({
	canEncodeImage: vi.fn(async (_format: string) => true)
}))

vi.mock('@vctrl/hooks/use-optimize-model', () => ({ canEncodeImage }))

vi.mock('sonner', () => ({
	toast: {
		info: vi.fn(),
		warning: vi.fn(),
		error: vi.fn(),
		success: vi.fn()
	}
}))

const onlyEnable = (keys: Array<keyof Optimizations>): Optimizations => {
	const next = structuredClone(balancedPreset)
	for (const key of Object.keys(next) as Array<keyof Optimizations>) {
		next[key] = { ...next[key], enabled: keys.includes(key) }
	}
	return next
}

/** Records which model operations ran, in order. */
const callOrder: string[] = []
const recorded =
	<T>(name: string, value: T) =>
	async () => {
		callOrder.push(name)
		return value
	}

/** Records the checklist calls in order so sequencing can be asserted. */
function createStepsSpy() {
	const calls: string[] = []
	return {
		calls,
		controller: {
			plan: (allSteps: string[], first: string) =>
				calls.push(`plan:${allSteps.join('|')}`, `begin:${first}`),
			begin: (step: string) => calls.push(`begin:${step}`),
			complete: (step: string) => calls.push(`complete:${step}`),
			settleAll: () => calls.push('settleAll'),
			reset: () => calls.push('reset')
		}
	}
}

function createDeps(
	optimizations: Optimizations,
	overrides: Partial<OptimizationPassDeps['model']> = {},
	baselineOverrides: Partial<OptimizationPassDeps['baseline']> = {}
) {
	const steps = createStepsSpy()
	const runtime: SceneOptimizationRuntimeState[] = []
	let state = {} as SceneOptimizationRuntimeState
	// Stands in for derivePass dropping a superseded pass's writes.
	const filtered = { dropWrites: false }

	const model = {
		restoreSource: vi.fn(recorded('restoreSource', undefined)),
		applyMaterialOverrides: vi.fn(
			(
				overrides: readonly MaterialOverride[],
				_options: { byFingerprint: boolean }
			) => {
				callOrder.push('applyMaterialOverrides')
				return overrides.filter((override) => override.name === 'Gone')
			}
		),
		loadFromGlbBuffer: vi.fn(recorded('loadFromGlbBuffer', undefined)),
		getModel: vi.fn(recorded('getModel', new Uint8Array([1, 2, 3]))),
		texturesOptimization: vi.fn(recorded('texturesOptimization', undefined)),
		applyOptimization: vi.fn(recorded('applyOptimization', undefined)),
		...overrides
	} satisfies OptimizationPassDeps['model']

	const deps: OptimizationPassDeps = {
		optimizations,
		materials: { overrides: [], byFingerprint: true },
		isCurrent: () => true,
		isSameLoad: () => true,
		steps: steps.controller,
		model,
		baseline: {
			// Already known, so the pass never has to measure.
			clientSceneBytes: 1_000,
			clientTextureBytes: 500,
			sourcePackageBytes: null,
			sourceTextureBytes: null,
			statsSceneBytes: null,
			reportTextureBytesBefore: null,
			calculateSceneBytes: vi.fn().mockResolvedValue(1_000),
			...baselineOverrides
		},
		setRuntime: (updater) => {
			if (filtered.dropWrites) return
			state = updater(state)
			runtime.push(state)
		},
		setRuntimeUnfiltered: (updater) => {
			state = updater(state)
			runtime.push(state)
		}
	}

	return { deps, steps, model, runtime, filtered }
}

/*
  A pass reports its own failures on the console: a failed step, a partial
  texture pass, a baseline it could not measure, and an original it could not
  put back or show. Those, and nothing else; a test that pins one spies on it
  too, which reuses these spies.
*/
const PASS_REPORTS = [
	'Error during optimization:',
	'Some textures could not be compressed:',
	'[optimization] Could not measure the baseline scene size:',
	'Could not restore the original after a failure:',
	'Could not show the original after a failure:'
]
let consoleError: ReturnType<typeof spyConsole>
let consoleWarn: ReturnType<typeof spyConsole>
function spyConsole(method: 'error' | 'warn') {
	return vi.spyOn(console, method).mockImplementation(() => {})
}

beforeEach(() => {
	consoleError = spyConsole('error')
	consoleWarn = spyConsole('warn')
})

afterEach(() => {
	for (const [message] of [
		...consoleError.mock.calls,
		...consoleWarn.mock.calls
	]) {
		expect(PASS_REPORTS).toContain(message)
	}
})

beforeEach(() => {
	vi.clearAllMocks()
	canEncodeImage.mockImplementation(async () => true)
	callOrder.length = 0
	runGeometryOptimizationsInWorker.mockResolvedValue({
		buffer: new Uint8Array([9]),
		appliedOptimizations: ['deduplication'],
		dracoReport: undefined
	})
})

describe('runOptimizationPass', () => {
	it('plans the whole checklist before the first slow step', async () => {
		const { deps, steps } = createDeps(onlyEnable(['dedup', 'texture']))

		await runOptimizationPass(deps)

		expect(steps.calls[0]).toBe(
			`plan:${[
				PREPARE_STEP,
				'Duplicate removal',
				LOAD_GEOMETRY_STEP,
				'Texture optimization',
				SYNC_STEP
			].join('|')}`
		)
		expect(steps.calls[1]).toBe(`begin:${PREPARE_STEP}`)
	})

	it('runs geometry in the worker and syncs the result back', async () => {
		const { deps, model } = createDeps(onlyEnable(['dedup']))

		const result = await runOptimizationPass(deps)

		expect(runGeometryOptimizationsInWorker).toHaveBeenCalledOnce()
		expect(model.loadFromGlbBuffer).toHaveBeenCalledWith(
			expect.any(Uint8Array),
			{ appliedOptimizations: ['deduplication'], dracoReport: undefined },
			// This is a sync of the worker's output, not a load of a new model, so
			// the optimizer must keep the baseline it captured from the pristine
			// upload. Re-deriving it from this already-optimized buffer would make
			// every `before` in the report equal its `after`.
			{ preserveBaseline: true }
		)
		expect(model.applyOptimization).toHaveBeenCalledOnce()
		expect(result.succeeded).toBe(true)
	})

	it('skips the worker entirely when only textures are enabled', async () => {
		const { deps, model } = createDeps(onlyEnable(['texture']))

		const result = await runOptimizationPass(deps)

		expect(runGeometryOptimizationsInWorker).not.toHaveBeenCalled()
		expect(model.texturesOptimization).toHaveBeenCalledOnce()
		expect(result.succeeded).toBe(true)
	})

	// Whichever phase runs first has to close out preparation, or the row spins
	// for the rest of the pass.
	it('completes the preparation step in either phase', async () => {
		for (const keys of [['dedup'], ['texture']] as Array<
			Array<keyof Optimizations>
		>) {
			const { deps, steps } = createDeps(onlyEnable(keys))
			await runOptimizationPass(deps)

			expect(steps.calls).toContain(`complete:${PREPARE_STEP}`)
		}
	})

	it('settles every row and clears the checklist when it finishes', async () => {
		const { deps, steps } = createDeps(onlyEnable(['dedup']))

		await runOptimizationPass(deps)

		expect(steps.calls.at(-2)).toBe('settleAll')
		expect(steps.calls.at(-1)).toBe('reset')
	})

	// Every result is the original plus this pass's settings, so nothing may
	// touch the document before the original is back.
	it('restores the original before any step runs', async () => {
		const { deps } = createDeps(onlyEnable(['dedup', 'texture']))

		await runOptimizationPass(deps)

		expect(callOrder[0]).toBe('restoreSource')
		expect(callOrder.filter((call) => call === 'restoreSource')).toHaveLength(1)
	})

	// The restore replaced the document, so the viewer must catch up even when
	// the settings run nothing, which is how a user gets back to the original.
	it('syncs the viewer when no step is enabled', async () => {
		const { deps, model } = createDeps(onlyEnable([]))

		const result = await runOptimizationPass(deps)

		expect(model.restoreSource).toHaveBeenCalledOnce()
		expect(model.applyOptimization).toHaveBeenCalledOnce()
		expect(result.succeeded).toBe(true)
	})

	it('optimizes anyway when the baseline size cannot be measured', async () => {
		// The baseline is the display-only "before" column, and measuring it means
		// exporting the whole document — slowest on the models that most need the
		// pass. A failure there must not refuse the optimization.
		const { deps, model, runtime } = createDeps(
			onlyEnable(['dedup']),
			{},
			{
				clientSceneBytes: null,
				calculateSceneBytes: vi
					.fn()
					.mockRejectedValue(
						new Error('Baseline scene size calculation timed out')
					)
			}
		)

		const result = await runOptimizationPass(deps)

		expect(result.succeeded).toBe(true)
		expect(model.applyOptimization).toHaveBeenCalled()
		// The spinner stops even though the number never arrived.
		expect(runtime.some((state) => state.isSceneSizeLoading === false)).toBe(
			true
		)
	})

	it('carries the Draco measurement out of the worker', async () => {
		const dracoReport = {
			geometryBytesBefore: 1_000,
			geometryBytesAfterCompression: 200,
			reductionPercent: 80,
			projectedGlbBytes: 400,
			uncompressedGlbBytes: 1_200,
			isWorthApplying: true
		}
		runGeometryOptimizationsInWorker.mockResolvedValue({
			buffer: new Uint8Array([9]),
			appliedOptimizations: [],
			dracoReport
		})
		const { deps } = createDeps(onlyEnable(['draco']))

		const result = await runOptimizationPass(deps)

		expect(result.dracoReport).toEqual(dracoReport)
	})

	// A stale report would keep advertising a saving that this pass never
	// made, and the last publish describes the document this pass replaces.
	it('clears the previous Draco report and publish record before running', async () => {
		const { deps, runtime } = createDeps(onlyEnable(['dedup']))

		await runOptimizationPass(deps)

		expect(runtime[0]).toMatchObject({
			isPending: true,
			dracoReport: null,
			publishedEncoding: null,
			passRevision: expect.any(Number)
		})
	})

	// The size a publish measured describes the file it shipped, which this
	// pass replaces; a projection describes the document and is measured again.
	it('drops the size a publish measured, and only that', async () => {
		const published = createDeps(onlyEnable(['dedup']))
		published.deps.setRuntimeUnfiltered((prev) => ({
			...prev,
			optimizedSceneBytes: 995,
			publishedEncoding: { geometryCodec: 'draco' } as never
		}))
		await runOptimizationPass(published.deps)
		expect(published.runtime[1]).toMatchObject({ optimizedSceneBytes: null })

		const projected = createDeps(onlyEnable(['dedup']))
		projected.deps.setRuntimeUnfiltered((prev) => ({
			...prev,
			optimizedSceneBytes: 861,
			publishedEncoding: null
		}))
		await runOptimizationPass(projected.deps)
		expect(projected.runtime[1]).toMatchObject({ optimizedSceneBytes: 861 })
	})

	// A revision after a runtime reset must never equal one handed out before.
	it('gives every pass a revision no other pass has had', async () => {
		const first = createDeps(onlyEnable(['dedup']))
		const second = createDeps(onlyEnable(['dedup']))

		await runOptimizationPass(first.deps)
		await runOptimizationPass(second.deps)

		expect(second.runtime[0].passRevision).toBeGreaterThan(
			first.runtime[0].passRevision
		)
	})

	it('reports failure and clears the checklist when a step throws', async () => {
		runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
		const { deps, steps } = createDeps(onlyEnable(['dedup']))

		const result = await runOptimizationPass(deps)

		expect(result).toEqual({
			succeeded: false,
			dracoReport: null,
			unmatchedMaterials: [],
			// No edits to take, so the source carries all there are.
			materialsApplied: true
		})
		expect(steps.calls).toContain('reset')
		expect(steps.calls).not.toContain('settleAll')
	})

	// A failed pass leaves a partial document behind, and a save exports the
	// document, so the original goes back on screen instead.
	it('shows the original after a failure', async () => {
		runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
		const { deps } = createDeps(onlyEnable(['dedup']))

		await runOptimizationPass(deps)

		expect(callOrder.slice(-2)).toEqual(['restoreSource', 'applyOptimization'])
	})

	// The sync resolved whatever happened until it learned to reject, so a pass
	// whose result never reached the viewer was reported as a success.
	it('reports failure when the viewer cannot show the result', async () => {
		const { deps } = createDeps(onlyEnable(['dedup']), {
			applyOptimization: vi
				.fn(recorded('applyOptimization', undefined))
				.mockImplementationOnce(async () => {
					callOrder.push('applyOptimization')
					throw new Error('The optimized model could not be shown.')
				})
		})

		const result = await runOptimizationPass(deps)

		expect(result).toEqual({
			succeeded: false,
			dracoReport: null,
			unmatchedMaterials: [],
			// No edits to take, so the source carries all there are.
			materialsApplied: true
		})
		expect(toast.error).toHaveBeenCalledWith(
			'The optimized model could not be shown.'
		)
		expect(callOrder.slice(-2)).toEqual(['restoreSource', 'applyOptimization'])
	})

	// The document is the original from here, and a save writes it, so a
	// viewer still showing the failed result is something the user must hear.
	it('says so when the viewer cannot show the original either', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
		runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
		const { deps } = createDeps(onlyEnable(['dedup']), {
			applyOptimization: vi.fn(async () => {
				throw new Error('The optimized model could not be shown.')
			})
		})

		await runOptimizationPass(deps)

		expect(toast.error).toHaveBeenLastCalledWith(
			'The viewer may not be showing the original model. Reload the scene before saving.'
		)
		expect(logged).toHaveBeenCalledWith(
			'Could not show the original after a failure:',
			expect.any(Error)
		)
	})

	// A timed-out sync still lands later, but until then the two disagree.
	it('says so when showing the original times out', async () => {
		vi.useFakeTimers()
		try {
			vi.spyOn(console, 'error').mockImplementation(() => {})
			runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
			const { deps } = createDeps(onlyEnable(['dedup']), {
				applyOptimization: vi.fn(() => new Promise(() => {}))
			})

			const pass = runOptimizationPass(deps)
			await vi.advanceTimersByTimeAsync(60_000)
			await pass

			expect(toast.error).toHaveBeenLastCalledWith(
				'The viewer may not be showing the original model. Reload the scene before saving.'
			)
		} finally {
			vi.useRealTimers()
		}
	})

	// The pass already said it failed, and a document that could not be put
	// back is still the one the viewer was showing before the restore.
	it('adds nothing when the original cannot be put back', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {})
		const { deps, model } = createDeps(onlyEnable(['dedup']), {
			restoreSource: vi.fn(async () => {
				throw new Error('No source to restore. Load a model first.')
			})
		})

		await runOptimizationPass(deps)

		expect(toast.error).toHaveBeenCalledTimes(1)
		expect(model.applyOptimization).not.toHaveBeenCalled()
	})

	// A newer sync or model owns the viewer then, and the original is not owed.
	it('stays silent when showing the original was superseded', async () => {
		runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
		const { deps } = createDeps(onlyEnable(['dedup']), {
			applyOptimization: vi.fn(async () => {
				throw new SupersededError()
			})
		})

		await runOptimizationPass(deps)

		expect(toast.error).toHaveBeenCalledTimes(1)
		expect(toast.error).toHaveBeenCalledWith('boom')
	})

	it('always clears the pending flag, including on failure', async () => {
		runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
		const { deps, runtime } = createDeps(onlyEnable(['dedup']))

		await runOptimizationPass(deps)

		expect(runtime.at(-1)).toMatchObject({ isPending: false })
	})

	// A superseded pass's writes are dropped, and when no hydration follows,
	// as after setSource, nothing else would lower the flag it raised.
	it('clears its pending flag even once its other writes are dropped', async () => {
		const { deps, runtime, filtered } = createDeps(onlyEnable(['dedup']))
		runGeometryOptimizationsInWorker.mockImplementation(async () => {
			filtered.dropWrites = true
			throw new Error('superseded')
		})

		await runOptimizationPass(deps)

		expect(runtime.at(-1)).toMatchObject({ isPending: false })
	})

	it('leaves the flag of a newer pass alone', async () => {
		const { deps, runtime } = createDeps(onlyEnable(['dedup']))
		runGeometryOptimizationsInWorker.mockImplementation(async () => {
			deps.setRuntimeUnfiltered((prev) => ({
				...prev,
				isPending: true,
				passRevision: prev.passRevision + 1000
			}))
			throw new Error('superseded')
		})

		await runOptimizationPass(deps)

		expect(runtime.at(-1)).toMatchObject({ isPending: true })
	})

	// Skipping the phase would leave a result these settings do not produce.
	it('fails when the model cannot be exported for the geometry steps', async () => {
		const { deps } = createDeps(onlyEnable(['dedup', 'texture']), {
			getModel: vi.fn().mockResolvedValue(null)
		})

		const result = await runOptimizationPass(deps)

		expect(result.succeeded).toBe(false)
		expect(callOrder).not.toContain('texturesOptimization')
	})

	// The export's own error is internal; the user is told what to do.
	it('says what to do when exporting for the geometry steps fails', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
		const writeError = new Error('writeBinary: invalid accessor')
		const { deps } = createDeps(onlyEnable(['dedup']), {
			getModel: vi.fn().mockRejectedValue(writeError)
		})

		const result = await runOptimizationPass(deps)

		expect(result.succeeded).toBe(false)
		expect(toast.error).toHaveBeenCalledWith(
			'Could not export the model for geometry optimization. Try reloading the scene.'
		)
		// The export's own error stays with it for whoever reads the log.
		expect(logged).toHaveBeenCalledWith(
			'Error during optimization:',
			expect.objectContaining({ cause: writeError })
		)
	})

	it('still reports an export that ran out of time as a timeout', async () => {
		vi.useFakeTimers()
		try {
			vi.spyOn(console, 'error').mockImplementation(() => {})
			const { deps } = createDeps(onlyEnable(['dedup']), {
				getModel: vi.fn(() => new Promise<Uint8Array>(() => {}))
			})

			const pass = runOptimizationPass(deps)
			await vi.advanceTimersByTimeAsync(60_000)
			await pass

			expect(toast.error).toHaveBeenCalledWith(
				expect.stringContaining('timed out')
			)
		} finally {
			vi.useRealTimers()
		}
	})

	it('fails when no texture could be compressed', async () => {
		const { deps } = createDeps(onlyEnable(['texture']), {
			texturesOptimization: vi
				.fn()
				.mockRejectedValue(new TextureCompressionError(9, 9, 'all failed'))
		})

		expect((await runOptimizationPass(deps)).succeeded).toBe(false)
	})

	it('compresses textures to the format the settings name', async () => {
		const { deps, model } = createDeps(onlyEnable(['texture']))

		await runOptimizationPass(deps)

		expect(model.texturesOptimization).toHaveBeenCalledWith(
			expect.objectContaining({ targetFormat: 'webp' })
		)
		expect(toast.info).not.toHaveBeenCalled()
	})

	// Safari, and every browser on iOS, cannot write WebP, which every preset
	// asks for. Its canvas used to hand back PNG under a WebP label, which
	// turned the camera sample's 18 MB of JPEG into 190 MB and crashed the tab.
	describe('in a browser that cannot write WebP', () => {
		beforeEach(() => {
			canEncodeImage.mockImplementation(async (format) => format !== 'webp')
		})

		const withFormat = (
			targetFormat: 'webp' | 'jpeg',
			keys: Array<keyof Optimizations> = ['texture']
		) => {
			const optimizations = onlyEnable(keys)
			optimizations.texture = { ...optimizations.texture, targetFormat }
			return optimizations
		}

		it('keeps each texture in its own format, and says so', async () => {
			const { deps, model } = createDeps(withFormat('webp'))

			const result = await runOptimizationPass(deps)

			expect(model.texturesOptimization).toHaveBeenCalledWith({
				...balancedPreset.texture,
				enabled: true,
				targetFormat: undefined
			})
			expect(toast.info).toHaveBeenCalledWith(
				'This browser cannot write WEBP, so textures keep their own format.',
				{ id: 'texture-format-kept' }
			)
			expect(result.succeeded).toBe(true)
		})

		it('still writes a format it can', async () => {
			const { deps, model } = createDeps(withFormat('jpeg'))

			await runOptimizationPass(deps)

			expect(model.texturesOptimization).toHaveBeenCalledWith(
				expect.objectContaining({ targetFormat: 'jpeg' })
			)
			expect(toast.info).not.toHaveBeenCalled()
		})

		// A model whose textures are all WebP already: none can be rewritten in
		// its own format there, so all are left as uploaded and the geometry
		// stands. Failing it took the Draco and dedup work down with it.
		it('leaves textures it cannot rewrite as uploaded rather than failing', async () => {
			const { deps } = createDeps(withFormat('webp'), {
				texturesOptimization: vi
					.fn()
					.mockRejectedValue(new TextureCompressionError(3, 3, 'all webp'))
			})

			expect((await runOptimizationPass(deps)).succeeded).toBe(true)
		})

		// Only a texture failing is tolerated. A timeout does not cancel the
		// encode, so succeeding here would sync the viewer while the abandoned
		// pass kept rewriting the document behind it.
		it('still fails on anything else, a timeout included', async () => {
			const { deps } = createDeps(withFormat('webp'), {
				texturesOptimization: vi
					.fn()
					.mockRejectedValue(new Error('Texture optimization timed out'))
			})

			expect((await runOptimizationPass(deps)).succeeded).toBe(false)
		})

		it('says nothing for a scene that replaced its own', async () => {
			const { deps, model } = createDeps(
				withFormat('webp', ['dedup', 'texture']),
				{
					loadFromGlbBuffer: vi.fn(async () => {
						deps.isCurrent = () => false
					})
				}
			)

			await runOptimizationPass(deps)

			expect(model.texturesOptimization).not.toHaveBeenCalled()
			expect(toast.info).not.toHaveBeenCalled()
		})
	})

	// Some textures replaced and the rest left as uploaded is still a result
	// made from the original, so it stands.
	it('succeeds when only some textures could not be compressed', async () => {
		const { deps } = createDeps(onlyEnable(['texture']), {
			texturesOptimization: vi
				.fn()
				.mockRejectedValue(new TextureCompressionError(2, 9, 'two failed'))
		})

		expect((await runOptimizationPass(deps)).succeeded).toBe(true)
	})

	// The optimizer is shared: a pass that outlives its scene must leave the
	// next scene's document, viewer and baseline alone.
	it('stops before touching the optimizer once its scene is replaced', async () => {
		const { deps, model } = createDeps(onlyEnable(['dedup', 'texture']))
		runGeometryOptimizationsInWorker.mockImplementation(async () => {
			deps.isCurrent = () => false
			return {
				buffer: new Uint8Array([9]),
				appliedOptimizations: [],
				dracoReport: undefined
			}
		})

		const result = await runOptimizationPass(deps)

		expect(result.succeeded).toBe(false)
		expect(model.loadFromGlbBuffer).not.toHaveBeenCalled()
		expect(model.texturesOptimization).not.toHaveBeenCalled()
		expect(model.applyOptimization).not.toHaveBeenCalled()
		expect(model.restoreSource).toHaveBeenCalledOnce()
	})

	it('does not sync a texture result into a scene that replaced its own', async () => {
		const { deps, model } = createDeps(onlyEnable(['texture']), {
			texturesOptimization: vi.fn(async () => {
				deps.isCurrent = () => false
			})
		})

		const result = await runOptimizationPass(deps)

		expect(result.succeeded).toBe(false)
		expect(model.applyOptimization).not.toHaveBeenCalled()
	})

	it('does not compress textures for a scene that replaced its own', async () => {
		const { deps, model } = createDeps(onlyEnable(['dedup', 'texture']), {
			loadFromGlbBuffer: vi.fn(async () => {
				deps.isCurrent = () => false
			})
		})

		await runOptimizationPass(deps)

		expect(model.texturesOptimization).not.toHaveBeenCalled()
	})

	// Another caller can claim the optimizer without a load (a reset, or a
	// restore or replacement of its document); the pass hears of it only from
	// the core.
	it('stays silent when the optimizer refuses a stale commit', async () => {
		const { deps, model } = createDeps(onlyEnable(['dedup']), {
			loadFromGlbBuffer: vi.fn(async () => {
				throw new SupersededError()
			})
		})

		const result = await runOptimizationPass(deps)

		expect(result.succeeded).toBe(false)
		expect(toast.error).not.toHaveBeenCalled()
		expect(model.restoreSource).toHaveBeenCalledOnce()
	})

	describe('with material edits', () => {
		const disc: MaterialOverride = {
			name: 'BrakeDisc',
			index: 0,
			fingerprint: 'a1',
			metallic: 0
		}
		const gone: MaterialOverride = { ...disc, name: 'Gone', index: 4 }

		it('puts them on the restored source before any step, so a preset change keeps them', async () => {
			const { deps, model } = createDeps(onlyEnable(['quantize']))
			deps.materials = { overrides: [disc, gone], byFingerprint: false }

			const result = await runOptimizationPass(deps)

			expect(callOrder.slice(0, 2)).toEqual([
				'restoreSource',
				'applyMaterialOverrides'
			])
			expect(model.applyMaterialOverrides).toHaveBeenCalledWith([disc, gone], {
				byFingerprint: false
			})
			expect(result).toMatchObject({
				succeeded: true,
				unmatchedMaterials: [gone]
			})
		})

		it('runs no material step for a scene without edits', async () => {
			const { deps, model } = createDeps(onlyEnable([]))
			await runOptimizationPass(deps)
			expect(model.applyMaterialOverrides).not.toHaveBeenCalled()
		})

		// Stating the kept original changes the source, not the model.
		it('keeps the edits on a fallback whose source was stated meanwhile', async () => {
			runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
			let sourceUnchanged = true
			const { deps, model } = createDeps(onlyEnable(['dedup']), {
				restoreSource: vi.fn(async () => {
					callOrder.push('restoreSource')
					if (
						callOrder.filter((call) => call === 'restoreSource').length === 2
					) {
						sourceUnchanged = false
					}
				})
			})
			deps.isCurrent = () => sourceUnchanged
			deps.materials = { overrides: [disc], byFingerprint: false }

			await runOptimizationPass(deps)

			expect(model.applyMaterialOverrides).toHaveBeenCalledTimes(2)
			expect(callOrder.slice(-2)).toEqual([
				'applyMaterialOverrides',
				'applyOptimization'
			])
		})

		it("leaves a newer load's document alone after a failure", async () => {
			runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
			let current = true
			const { deps, model } = createDeps(onlyEnable(['dedup']), {
				restoreSource: vi.fn(async () => {
					callOrder.push('restoreSource')
					// The second restore is the fallback's; a load lands during it.
					if (
						callOrder.filter((call) => call === 'restoreSource').length === 2
					) {
						current = false
					}
				})
			})
			deps.isSameLoad = () => current
			deps.materials = { overrides: [disc], byFingerprint: false }

			await runOptimizationPass(deps)

			expect(model.applyMaterialOverrides).toHaveBeenCalledTimes(1)
			// Nor is the viewer shown a document that is not its scene's.
			expect(callOrder.at(-1)).toBe('restoreSource')
		})

		// A step failed, not the edits: the fallback keeps them, so the scene
		// is not left unsavable over an optimization that did not work.
		it('keeps them on the source a failed pass falls back to', async () => {
			runGeometryOptimizationsInWorker.mockRejectedValue(new Error('boom'))
			const { deps, model } = createDeps(onlyEnable(['dedup']))
			deps.materials = { overrides: [disc], byFingerprint: true }

			const result = await runOptimizationPass(deps)

			expect(result).toMatchObject({ succeeded: false, materialsApplied: true })
			expect(model.applyMaterialOverrides).toHaveBeenCalledTimes(2)
			expect(callOrder.slice(-3, -1)).toEqual([
				'restoreSource',
				'applyMaterialOverrides'
			])
		})
	})
})
