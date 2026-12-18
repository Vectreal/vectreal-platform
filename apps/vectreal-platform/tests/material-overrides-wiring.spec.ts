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
			/const settings = materialRederiveSettings\(\{[\s\S]*?\}\)\s*if \(settings\) void derive\(settings\)/
		)
	})

	it('hands every pass the scene edits and records what the document carries', () => {
		expect(process).toMatch(/const materials = store\.get\(materialsAtom\)/)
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

	it('saves the edits the document carries, not the ones still deriving', () => {
		expect(read('hooks', 'use-publisher-scene.ts')).toMatch(
			/materials: optimization\.derivedMaterials\s*\}/
		)
	})
})
