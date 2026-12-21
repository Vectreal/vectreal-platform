/**
 * Check UVs reaches the model on screen only while the Materials tool is
 * open, pauses what reads the model's own materials, and stands down for a
 * save's screenshot.
 *
 * A source guard, as for camera aim and local lights: the swap needs a
 * WebGL canvas this runner does not have. `uv-checker.spec.ts` proves the
 * swap and its restore; `uv-check-settings.spec.tsx` the switch that sets it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const scene = readFileSync(
	join(import.meta.dirname, 'publisher-editor-scene.tsx'),
	'utf8'
)
const route = readFileSync(
	join(
		import.meta.dirname,
		'../../routes/publisher-page/publisher.$sceneId.tsx'
	),
	'utf8'
)

describe('Check UVs, in the editor', () => {
	it('turns off as the Materials tool closes', () => {
		expect(scene).toMatch(
			/const isMaterialsToolOpen = openComposeTool === 'materials'/
		)
		expect(scene).toMatch(
			/useEffect\(\(\) => \{\s*if \(!isMaterialsToolOpen\) setUvCheck\(null\)\s*\}, \[isMaterialsToolOpen, setUvCheck\]\)/
		)
	})

	it('stands down while a save or publish takes its screenshot', () => {
		expect(scene).toMatch(
			/const isSaving = useAtomValue\(runningOperationAtom\) !== null/
		)
		expect(scene).toMatch(
			/const shownUvCheck = isMaterialsToolOpen && !isSaving \? uvCheck : null/
		)
	})

	it('checks the model on screen, a shown studio finish included', () => {
		expect(scene).toMatch(/const shownModel = displayedModel \?\? modelRoot/)
		expect(scene).toMatch(
			/<UvChecker model=\{shownModel\} mode=\{shownUvCheck\} \/>/
		)
		expect(route).toMatch(
			/const displayedModel = comparedModel\?\.model \?\? shownBake\.model/
		)
		expect(route).toMatch(/displayedModel=\{displayedModel\}\s/)
		expect(route).toMatch(
			/<PublisherEditorScene displayedModel=\{displayedModel\} \/>/
		)
	})

	it('pauses picking and previews, which find only the original materials', () => {
		// Previews land on the same model the checker swaps:
		// `publisher-editor-scene.spec.tsx` proves they follow the finish.
		// On the switch itself, not what is shown: a save's stand-down must not
		// let a pick open a material the checker returns over.
		expect(scene).toMatch(
			/<MaterialPicker[\s\S]{0,200}isActive=\{isMaterialsToolOpen && uvCheck === null\}/
		)
		expect(scene).toMatch(
			/<MaterialPreview model=\{shownModel\} paused=\{shownUvCheck !== null\} \/>/
		)
	})

	it('offers the Finish checker only while the viewer draws the finish', () => {
		expect(route).toMatch(
			/const isFinishDisplayed =\s*displayedModel !== undefined && displayedModel === shownBake\.model/
		)
		expect(route).toMatch(
			/setFinishDisplayed\(isFinishDisplayed\)\s*return \(\) => setFinishDisplayed\(false\)/
		)
	})

	it('reapplies previews once the originals are back', () => {
		// The pause is in the effect's dependencies, so its end runs the effect
		// again, after the checker's cleanup in the same commit.
		expect(scene).toMatch(
			/if \(!model \|\| paused \|\| patches\.length === 0\) return/
		)
		expect(scene).toMatch(/\}, \[patches, model, paused, invalidate\]\)/)
	})
})
