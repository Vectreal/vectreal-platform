/**
 * The Distance grip: under the knob on screen, up for farther. A source
 * guard, because the grip needs a WebGL context this package's runner does
 * not have; `camera-handles-geometry.spec.ts` covers `distanceAtDrag`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const grip = readFileSync(
	join(import.meta.dirname, 'distance-grip.tsx'),
	'utf8'
)

describe('the Distance grip', () => {
	it('rides 26 px under the knob', () => {
		expect(grip).toContain('export const DISTANCE_GRIP_OFFSET_PX = 26')
		expect(grip).toMatch(/position=\{knob\}\s+offsetPx=\{offsetPx\}/)
		// Farther for a finger, so the knob's and the grip's targets never overlap.
		expect(grip).toMatch(
			/Math\.max\(\s*DISTANCE_GRIP_OFFSET_PX,\s*handleTargetRadiusPx\(\) \+ handleTargetRadiusPx\(true\)\s*\)/
		)
		expect(grip).toMatch(
			/const offsetPx = useMemo\(distanceGripOffsetPx, \[\]\)/
		)
		expect(grip).toContain('label={`Distance: ${value} · drag up or down`}')
	})

	it('moves the distance by how far the pointer went up since the drag began', () => {
		expect(grip).toMatch(
			/onDragStart=\{\(\) => \{\s*start\.current = \{ distance, y: null \}/
		)
		expect(grip).toMatch(/start\.current\.y \?\?= y/)
		expect(grip).toMatch(
			/distanceAtDrag\(\s*start\.current\.distance,\s*start\.current\.y - y,\s*limits\s*\)/
		)
	})
})
