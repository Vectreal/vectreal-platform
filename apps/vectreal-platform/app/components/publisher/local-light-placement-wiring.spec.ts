/**
 * A click on the model places, moves or aims a local light only while the
 * Lighting tool is open and a placement is armed, through the same click
 * resolver hotspots use.
 *
 * A source guard: the click needs a WebGL canvas this runner does not have.
 * `scene-local-light-placement.spec.ts` proves what a click does and
 * `local-light-views.spec.tsx` that the panel arms it and applies the click;
 * this proves the editor reaches the one from the other. A placement nothing mounts type-checks and
 * passes both.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (file: string) =>
	readFileSync(join(import.meta.dirname, file), 'utf8')

const scene = read('publisher-editor-scene.tsx')
const hook = read('use-local-light-placement.ts')
const route = read('../../routes/publisher-page/publisher.$sceneId.tsx')

describe('local light placement in the editor', () => {
	it('is armed by the placement and the open Lighting tool together', () => {
		expect(scene).toMatch(
			/isLightPlacementArmed =\s*localLightPlacement !== null && openComposeTool === 'lighting'/
		)
		expect(scene).toMatch(
			/<ClickToPlace\s+isActive=\{isLightPlacementArmed\}\s+gizmoGrabbedRef=\{noGizmoRef\}\s+onPick=\{placeLocalLight\}/
		)
	})

	it('takes the view cube away while armed, as hotspot placement does', () => {
		expect(scene).toMatch(/!isPlacementArmed &&\s*!isLightPlacementArmed/)
	})

	it('hands the click to the panel and disarms', () => {
		// The panel applies it through its draft, so the canvas never writes
		// the lighting itself.
		expect(hook).toContain('ray.intersectObject(modelRoot, true)')
		expect(hook).toContain('store.set(localLightPickAtom, {')
		expect(hook).toContain('store.set(localLightPlacementAtom, null)')
		expect(hook).not.toContain('lightingAtom')
	})

	it('shows the open light’s handles, outside Preview, and hands their drags to the panel', () => {
		expect(route).toContain(
			'shownLocalLightId={isPreviewMode ? null : shownLocalLightId}'
		)
		expect(route).toContain('onShownLocalLightMove={moveLocalLight}')
		expect(route).toMatch(
			/\(id: string, move: LocalLightMove\) => setLocalLightMove\(\{ id, move \}\)/
		)
	})
})
