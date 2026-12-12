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
			/enablePicking && shownModel && !inputLocked && \(\s*<ScenePick\s*model=\{shownModel\}\s*onPick=\{handleInteractionEvent\}\s*doubleClickFocuses=\{activeMotion\.focusOnDoubleClick\}/
		)
		expect(viewer).toContain('enablePicking = false,')
	})
})
