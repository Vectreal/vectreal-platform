/**
 * Picking is reached from the viewer for a host that turns it on, and reports
 * through the same handler as every other event.
 *
 * A source guard, like `double-click-focus-wiring.spec.ts`: this runner cannot
 * mount the canvas, and `scene-pick.spec.tsx` keeps passing while the lines
 * that mount it are deleted.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const viewer = readFileSync(
	join(import.meta.dirname, '..', '..', 'vectreal-viewer.tsx'),
	'utf8'
)

describe('picking is wired into the viewer', () => {
	it('listens only for a host that turned picking on, on the model shown, once a tap let it', () => {
		expect(viewer).toMatch(
			/enablePicking && shownModel && !inputLocked && \(\s*<Suspense fallback=\{null\}>\s*<ScenePick\s*model=\{shownModel\}\s*onPick=\{handleInteractionEvent\}\s*doubleClickFocuses=\{activeMotion\.focusOnDoubleClick\}/
		)
		expect(viewer).toContain('enablePicking = false,')
	})

	it('loads the pick code only for a host that turned picking on', () => {
		// A static import puts it in the chunk every viewer, every embed
		// included, downloads; picking is off unless a host asks.
		expect(viewer).toContain(
			"const ScenePick = lazy(() => import('./components/scene/scene-pick'))"
		)
		expect(viewer).not.toMatch(/^import(?!\s+type\b)[^\n]*scene-pick['"]/m)
	})
})
