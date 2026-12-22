/**
 * The view buttons are reached from the viewer: off unless a surface asks for
 * them, in the corner stack above full screen, in a chunk of their own, and
 * pressing the keys the keyboard controls answer.
 *
 * A source guard, like `fullscreen-control-wiring.spec.ts`: this runner cannot
 * mount the viewer, and `view-controls.spec.tsx` keeps passing while the lines
 * that draw the buttons are deleted.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (...path: string[]) =>
	readFileSync(join(import.meta.dirname, ...path), 'utf8')
const viewer = read('..', 'vectreal-viewer.tsx')
const overlay = read('overlay.tsx')

describe('the view buttons are wired into the viewer', () => {
	it('are off unless a surface turns them on', () => {
		expect(viewer).toContain('showViewButtons = false,')
	})

	it('load in their own chunk', () => {
		expect(viewer).toContain(
			"const ViewControls = lazy(() => import('./components/view-controls'))"
		)
	})

	it("offer what a visitor gets at the camera in view, so a locked, limited or editor's free camera hides what visitors lack", () => {
		expect(viewer).toMatch(
			/zoom: liveKeys\.zoom && visitor\.zoom,\s*rotate: liveKeys\.rotate && canTurn\(visitor\)/
		)
		expect(viewer).toMatch(
			/viewControls=\{\s*showViewButtons &&\s*\(viewButtonKeys\.zoom \|\| viewButtonKeys\.rotate\)/
		)
		expect(viewer).toMatch(
			/<ViewControls\s+keys=\{viewButtonKeys\}\s+onPress=\{pressViewButton\}\s+stage=\{container\}/
		)
	})

	it('press through the keyboard controls inside the canvas', () => {
		expect(viewer).toContain('pressRef={pressViewerKey}')
	})

	it('sit in the corner stack, above full screen', () => {
		const stack = overlay.slice(overlay.indexOf('CHROME_PLACEMENT.cornerStack'))
		expect(stack.indexOf('{viewControls}')).toBeGreaterThan(-1)
		expect(stack.indexOf('{viewControls}')).toBeLessThan(
			stack.indexOf('{fullscreenControl}')
		)
	})
})
