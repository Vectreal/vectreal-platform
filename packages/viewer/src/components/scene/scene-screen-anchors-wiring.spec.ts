/**
 * The anchor tracker is reached from the viewer, for a host that asks for
 * it, on the model shown.
 *
 * A source guard, like `double-click-focus-wiring.spec.ts`: this runner cannot
 * mount the canvas, and `scene-screen-anchors.spec.tsx` keeps passing while
 * the lines that mount it are deleted.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (...path: string[]) =>
	readFileSync(join(import.meta.dirname, ...path), 'utf8')
const viewer = read('..', '..', 'vectreal-viewer.tsx')
const index = read('..', '..', 'index.ts')

describe('screen anchors are wired into the viewer', () => {
	it('mounts the tracker for a host that asks, on the model shown', () => {
		expect(viewer).toMatch(
			/onScreenAnchorTrackerReady && \(\s*<Suspense fallback=\{null\}>\s*<SceneScreenAnchors\s*model=\{shownModel\}\s*onTrackerReady=\{onScreenAnchorTrackerReady\}/
		)
	})

	it('loads the tracker code only for a host that asks for it', () => {
		// A static import puts it in the chunk every viewer, every embed
		// included, downloads.
		expect(viewer).toMatch(
			/const SceneScreenAnchors = lazy\(\s*\(\) => import\('\.\/components\/scene\/scene-screen-anchors'\)/
		)
		expect(viewer).not.toMatch(
			/^import(?!\s+type\b)[^\n]*scene-screen-anchors['"]/m
		)
	})

	it('exports the types a host writes against', () => {
		for (const type of [
			'ScreenAnchor',
			'ScreenAnchorTarget',
			'ScreenAnchorTracker'
		]) {
			expect(index).toContain(`type ${type},`)
		}
	})
})
