/**
 * Undo records every change to the saved settings through one observer,
 * mounted with the publisher's canvas. A source guard: the route module cannot
 * be imported by a test. What it records is tested in `scene-history.spec.ts`
 * and `scene-history-controls.spec.tsx`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const publisher = readFileSync(
	join(import.meta.dirname, 'publisher.$sceneId.tsx'),
	'utf8'
)

describe('the publisher undo history', () => {
	it('is recorded while the canvas is mounted', () => {
		expect(publisher).toMatch(/^\tuseSceneHistoryRecorder\(\)$/m)
	})
})
