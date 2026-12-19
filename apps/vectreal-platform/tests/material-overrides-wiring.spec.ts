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
			/derivedMaterials: result\.materialsApplied\s*\?\s*materials\s*:\s*prev\.sourceMaterials/
		)
	})

	it('is owned by a drawer mounted whenever a scene is open, closed or not', () => {
		expect(read('components', 'publisher', 'controls-overlay.tsx')).toMatch(
			/<OptimizationDrawer\s+open=\{isOptimizationDrawerOpen\}/
		)
	})

	it('lets no save, publish or draft run while the model updates', () => {
		const store = read('lib', 'stores', 'scene-optimization-store.ts')
		expect(store).toMatch(
			/const isModelUpdatingAtom = atom\(\s*\(get\) =>\s*!materialEditsMatch\(\s*get\(materialsAtom\),\s*get\(optimizationAtom\)\.derivedMaterials/
		)
		expect(read('hooks', 'use-publisher-scene.ts')).toMatch(
			/const isModelUpdating = useAtomValue\(isModelUpdatingAtom\)[\s\S]*?isModelUpdating,\s*userId,/
		)
		expect(
			read(
				'components',
				'publisher',
				'sidebars',
				'publish-sidebar',
				'sections',
				'use-publish-scene.ts'
			)
		).toMatch(
			/const publish = useCallback\(async \(\) => \{[\s\S]{0,200}if \(store\.get\(isModelUpdatingAtom\)\)/
		)
	})

	it('records a failure only for a pass that ran on the scene on screen', () => {
		expect(process).toMatch(
			/if \(!isCurrent\(\)\) return\s*failedMaterialsRef\.current = result\.materialsApplied \? null : materials/
		)
	})

	it('forgets a failure when another model loads', () => {
		expect(process).toMatch(
			/useEffect\(\(\) => \{\s*failedMaterialsRef\.current = null\s*\}, \[loadId\]\)/
		)
	})
})

describe('a material field being changed, on the model', () => {
	const scene = read('components', 'publisher', 'publisher-editor-scene.tsx')

	it('is shown inside the canvas, on the model the viewer draws', () => {
		expect(scene).toMatch(
			/<EditorViewTracker \/>\s*<MaterialPreview model=\{modelRoot\} \/>/
		)
	})

	it('shows the patch and puts the model back when the preview ends', () => {
		expect(scene).toMatch(
			/const restore = previewMaterialPatch\(\s*materialsNamed\(model, preview\.name\),\s*preview\.patch\s*\)\s*invalidate\(\)\s*return \(\) => \{\s*restore\(\)\s*invalidate\(\)/
		)
	})

	it('ends a committed preview once the model carrying it arrived', () => {
		expect(scene).toMatch(
			/if \(preview\?\.committed && !isModelUpdating\) setPreview\(null\)/
		)
	})

	it('ends with the scene', () => {
		expect(read('hooks', 'scene-loader', 'use-scene-settings.ts')).toMatch(
			/setMaterialPreview\(null\)/
		)
	})
})
