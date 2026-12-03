/**
 * The Distance grip: under the knob on screen, and the knob follows it
 * along its line to its center. A source guard, because the grip needs a
 * WebGL context this package's runner does not have;
 * `camera-handles-geometry.spec.ts` covers `distanceAlongLine` and
 * `distanceAtDrag`.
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
		expect(grip).toContain('label = `Distance: ${value} · drag toward or away`')
		expect(grip).toContain('label={label}')
	})

	it('moves the knob along its line by how far the pointer went along it since the drag began', () => {
		expect(grip).toMatch(
			/onDragStart=\{\(\) => \{\s*start\.current = \{ distance, from: null \}/
		)
		// The line, from the knob's first move, toward the knob from its center.
		expect(grip).toMatch(/const line = knob\.clone\(\)\.sub\(center\)/)
		expect(grip).toMatch(
			/distanceAlongLine\(ray, center, line\.normalize\(\)\)/
		)
		expect(grip).toMatch(
			/const along = distanceAlongLine\(ray, center, from\.line\)/
		)
		expect(grip).toMatch(
			/Math\.max\(limits\.closest, current\.distance \+ along - from\.along\)/
		)
	})

	it('goes up the screen for farther only where the line points at the viewer', () => {
		expect(grip).toMatch(
			/along === undefined\s*\?\s*\{ y: pointerScreenY\(ray, camera, viewportHeight\) \}\s*:\s*\{ line, along \}/
		)
		expect(grip).toMatch(
			/distanceAtDrag\(current\.distance, from\.y - y, limits\)/
		)
	})

	it('turns its arrows along the knob’s line on screen, every frame', () => {
		expect(grip).toMatch(
			/screenAngle\(\s*center,\s*knob,\s*state\.camera,\s*state\.size\.width,\s*state\.size\.height\s*\)/
		)
		expect(grip).toMatch(
			/arrows\.current\.style\.rotate = `\$\{angle\.toFixed\(1\)\}deg`/
		)
		expect(grip).toMatch(/<DistanceIcon ref=\{arrows\}/)
		expect(grip).toMatch(/icon=\{Arrows\}/)
	})

	it('is given what each knob orbits, or for a lamp the ground under it', () => {
		const read = (file: string) =>
			readFileSync(join(import.meta.dirname, file), 'utf8')
		expect(read('shown-camera-handles.tsx')).toMatch(
			/<DistanceGrip\s+knob=\{position\}\s+center=\{target\}/
		)
		expect(read('local-light-drawing.tsx')).toMatch(
			/<DistanceGrip\s+knob=\{position\}\s+center=\{landing\}/
		)
	})
})
