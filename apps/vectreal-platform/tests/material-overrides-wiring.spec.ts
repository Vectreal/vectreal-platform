/**
 * Material edits reach the model only through the optimization pass, which
 * the always-mounted optimization drawer owns. These pin the wiring a unit
 * spec of either half cannot see.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (...path: string[]) =>
	readFileSync(join(import.meta.dirname, '..', 'app', ...path), 'utf8')

describe('material edits and the derive', () => {
	const process = read(
		'components',
		'publisher',
		'optimization',
		'use-optimization-process.ts'
	)

	it('re-derives when the edits differ from the document, as the rule decides', () => {
		expect(process).toMatch(
			/const settings = materialRederiveSettings\(\{[\s\S]*?pending: pendingRequestRef\.current,\s*failedMaterials: failedMaterialsRef\.current\s*\}\)\s*if \(settings\) void derive\(settings\)/
		)
	})

	it('hands every pass the scene edits and records what the document carries', () => {
		expect(process).toMatch(/materials: store\.get\(materialsAtom\)/)
		expect(process).toMatch(/materials: \{\s*overrides: materials,/)
		expect(process).toMatch(
			/derivedMaterials: result\.succeeded \? materials : prev\.sourceMaterials/
		)
	})

	it('is owned by a drawer mounted whenever a scene is open, closed or not', () => {
		expect(read('components', 'publisher', 'controls-overlay.tsx')).toMatch(
			/<OptimizationDrawer\s+open=\{isOptimizationDrawerOpen\}/
		)
	})

	it('lets no save run while the model is not yet what the settings say', () => {
		expect(read('hooks', 'use-publisher-scene.ts')).toMatch(
			/isModelUpdating:\s*optimizationRuntime\.isPending \|\|\s*!materialEditsMatch\(\s*viewerSettings\.materials,\s*optimization\.derivedMaterials\s*\)/
		)
	})

	it('records a failure only for a pass that ran on the scene on screen', () => {
		expect(process).toMatch(
			/if \(!isCurrent\(\)\) return\s*failedMaterialsRef\.current = result\.succeeded \? null : materials/
		)
	})
})
