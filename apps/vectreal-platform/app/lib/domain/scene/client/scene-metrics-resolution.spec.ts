import { describe, expect, it } from 'vitest'

import { resolveSceneMetrics } from './scene-metrics-resolution'

import type { SceneStatsData } from '../../../../types/api'
import type { OptimizationReport } from '@vctrl/core'

const COUNTS = {
	verticesCount: 900,
	primitivesCount: 300,
	meshesCount: 5,
	texturesCount: 7
}
const stats = { baseline: COUNTS, optimized: COUNTS } as SceneStatsData

const reportWith = (appliedOptimizations: string[]) =>
	({
		originalSize: 1000,
		optimizedSize: 600,
		appliedOptimizations,
		stats: {
			verticesCount: { before: 900, after: 400 },
			primitivesCount: { before: 300, after: 100 },
			meshBytes: { before: 80_000, after: 40_000 },
			meshesCount: { before: 5, after: 3 },
			textureBytes: { before: 500, after: 200 },
			texturesCount: { before: 7, after: 6 }
		}
	}) as unknown as OptimizationReport

describe('resolveSceneMetrics', () => {
	it('shows what a pass left, over the counts stored before it', () => {
		const metrics = resolveSceneMetrics({
			stats,
			report: reportWith(['simplification'])
		})

		expect(metrics.vertices).toEqual({ initial: 900, current: 400 })
		expect(metrics.primitives).toEqual({ initial: 300, current: 100 })
		expect(metrics.textureCount).toEqual({ initial: 7, current: 6 })
	})

	// Its report starts from the saved version and names no steps.
	it('shows the stored counts of an optimized scene opened again', () => {
		const metrics = resolveSceneMetrics({
			stats: {
				...stats,
				optimized: { ...COUNTS, primitivesCount: 100 }
			} as SceneStatsData,
			report: reportWith([])
		})

		expect(metrics.primitives).toEqual({ initial: 300, current: 100 })
	})

	it('shows no improvement for a scene stored without a pass', () => {
		const metrics = resolveSceneMetrics({ stats, report: reportWith([]) })

		expect(metrics.vertices).toEqual({ initial: 900, current: 900 })
		expect(metrics.hasImproved).toBe(false)
	})
})
