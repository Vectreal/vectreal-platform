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
			/const settings = materialRederiveSettings\(\{[\s\S]*?pending: pendingRequestRef\.current,\s*failedMaterials: store\.get\(optimizationRuntimeAtom\)\.failedMaterials\s*\}\)\s*if \(settings\) void derive\(settings\)/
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
			/const publish = useCallback(?:<.*>)?\(\s*async \(.*\) => \{[\s\S]{0,200}if \(store\.get\(isModelUpdatingAtom\)\)/
		)
	})

	it('records a failure only for a pass that ran on the scene on screen', () => {
		expect(process).toMatch(
			/if \(!isCurrent\(\)\) return[\s\S]{0,600}?writeRuntime\(\(prev\) => \(\{\s*\.\.\.prev,\s*unmatchedMaterials: result\.unmatchedMaterials,\s*failedMaterials: result\.materialsApplied \? null : materials/
		)
	})

	it('forgets a failure when another model loads', () => {
		expect(process).toMatch(
			/useEffect\(\(\) => \{\s*store\.set\(optimizationRuntimeAtom, \(prev\) => \(\{\s*\.\.\.prev,\s*failedMaterials: null\s*\}\)\)\s*\}, \[loadId, store\]\)/
		)
	})
})

describe('a material field being changed, on the model', () => {
	const scene = read('components', 'publisher', 'publisher-editor-scene.tsx')

	it('is shown inside the canvas, on the model the viewer draws', () => {
		expect(scene).toMatch(
			/<EditorViewTracker \/>\s*<MaterialPreview\s+model=\{shownModel\}\s+paused=/
		)
		// A shown studio finish is drawn in place of the model.
		expect(scene).toMatch(/const shownModel = displayedModel \?\? modelRoot/)
	})

	it('shows what the rule says the model lacks, and puts it back after', () => {
		expect(scene).toMatch(
			/materialPreviewPatches\(\{\s*sources,\s*edits,\s*derived: derivedMaterials,\s*failed: failedMaterials,\s*drag,\s*highlight,\s*hover,\s*byFingerprint\s*\}\)/
		)
		expect(scene).toMatch(
			/const restores = patches\.map\(\(\{ name, patch \}\) =>\s*previewMaterialPatch\(materialsNamed\(model, name\), patch\)\s*\)\s*invalidate\(\)\s*return \(\) => \{\s*for \(const restore of restores\.reverse\(\)\) restore\(\)\s*invalidate\(\)/
		)
	})

	it('ends with the scene', () => {
		expect(read('hooks', 'scene-loader', 'use-scene-settings.ts')).toMatch(
			/setMaterialPreview\(null\)/
		)
	})

	it('picks a material by a click on the model while the Materials tool is open', () => {
		expect(scene).toMatch(
			/const isMaterialsToolOpen = openComposeTool === 'materials'[\s\S]*<MaterialPicker[\s\S]{0,200}isActive=\{isMaterialsToolOpen && uvCheck === null\}\s*model=\{modelRoot\}\s*cubeGrabbedRef=\{cubeGrabbedRef\}\s*\/>/
		)
		expect(scene).toMatch(
			/pickedMaterial\(\{\s*underRay: materialsUnderRay\(raycaster, model\),/
		)
	})

	it('lights the highlighted and the hovered material through the one preview', () => {
		expect(scene).toMatch(/drag,\s*highlight,\s*hover,\s*byFingerprint\s*\}\)/)
	})

	it('glows what a click would pick, while the tool is open, with a pointer cursor', () => {
		expect(scene).toMatch(
			/if \(!isActive \|\| !model\) return[\s\S]*?const hover = trackMaterialHover\(canvas, \{[\s\S]*?pickedMaterial\(\{\s*underRay: hitMaterials\(\s*raycast\.nearestIntersection\(model, hoverRay, \{\s*visibleOnly: true,\s*buildMissing: false\s*\}\)\s*\),\s*sources,\s*current: null,\s*again: false\s*\}\)[\s\S]*?onChange: setHover/
		)
		expect(scene).toMatch(
			/stopped = true\s*cancelAnimationFrame\(frame\)\s*controls\?\.removeEventListener\?\.\('change', hover\.refresh\)\s*hover\.stop\(\)/
		)
		expect(scene).toMatch(
			/useCanvasCursor\(isActive && hover !== null \? 'pointer' : null\)/
		)
	})

	it("sets the canvas cursor only through the viewer's one owner", async () => {
		const { readdirSync } = await import('node:fs')
		const appRoot = join(import.meta.dirname, '..', 'app')
		const writers = readdirSync(appRoot, { recursive: true, encoding: 'utf8' })
			.filter((path) => /\.tsx?$/.test(path) && !/\.spec\.tsx?$/.test(path))
			.filter((path) =>
				/style(?:\.cursor|\[['"]cursor['"]\])\s*=(?!=)|setProperty\(\s*['"]cursor['"]/.test(
					read(path)
				)
			)
		expect(writers).toEqual([])
	})

	it("hovers on the viewer's bounds trees, built a slice a frame, never a ray through every triangle", () => {
		expect(scene).toMatch(
			/void import\('@vctrl\/viewer\/raycast'\)\.then\(\(loaded\) => \{\s*const build = \(\) => \{\s*if \(stopped\) return\s*if \(loaded\.buildTrees\(model\)\) \{\s*raycast = loaded[\s\S]*?hover\.refresh\(\)\s*\} else frame = requestAnimationFrame\(build\)/
		)
	})

	it('looks again when the view moves under a still pointer', () => {
		expect(scene).toMatch(
			/controls\?\.addEventListener\?\.\('change', hover\.refresh\)/
		)
	})

	it('clears the hover with the scene', () => {
		expect(read('hooks', 'scene-loader', 'use-scene-settings.ts')).toMatch(
			/setMaterialHover\(null\)/
		)
	})

	it('does not read a press on the view cube as a pick', () => {
		expect(scene).toMatch(
			/gizmoGrabbedRef=\{cubeGrabbedRef\}\s*onPick=\{pick\}/
		)
		expect(scene).toMatch(
			/<PublisherViewCube\s*onTurn=\{markViewMoved\}\s*grabbedRef=\{cubeGrabbedRef\}/
		)
		expect(read('components', 'publisher', 'publisher-view-cube.tsx')).toMatch(
			/onPointerDown=\{\(\) => \{\s*grabbedRef\.current = true\s*\}\}/
		)
	})

	it('reads the second click of a double-click as no pick', () => {
		expect(scene).toMatch(
			/if \(last !== null && now - last\.at < DOUBLE_CLICK_MS\) return/
		)
	})

	it('forgets the pick with the scene', () => {
		expect(read('hooks', 'scene-loader', 'use-scene-settings.ts')).toMatch(
			/setMaterialPick\(null\)/
		)
	})
})
