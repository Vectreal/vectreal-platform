/**
 * The orbit knob every handle drawing shares: its fading arcs, what each
 * part moves, and the range it keeps to.
 *
 * A source guard, because the handles need a WebGL context this package's
 * runner does not have; `camera-handles-geometry.spec.ts` and
 * `orbit-sphere-geometry.spec.ts` cover the math.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const knob = readFileSync(
	join(import.meta.dirname, 'orbit-knob-handles.tsx'),
	'utf8'
)

describe('the orbit knob', () => {
	it('draws short arcs from the knob, fading, longer while lit', () => {
		expect(knob).not.toMatch(/OrbitSphereGuide|orbitRingPoints|turnArcPoints/)
		expect(knob).toMatch(
			/orbitArcPaths\(\s*center,\s*anchor\.distance,\s*anchor\.azimuth,\s*anchor\.elevation,\s*Math\.min\(180, \(\(ARC_PX \* scale\) \/ anchor\.distance\) \* DEGREES\),\s*range\s*\)/
		)
		expect(knob).toMatch(
			/<FadingLine\s+key=\{index\}\s+path=\{path\}\s+reach=\{lit \? FADE_LIT : FADE_REST\}/
		)
		expect(knob).toMatch(/const lit = active \|\| otherLit/)
		expect(knob).toMatch(
			/onActiveChange=\{\(next\) => \{\s*setActive\(next\)\s*onActiveChange\?\.\(next\)/
		)
		// Rebuilt as the view's scale moves, so they keep their size on screen.
		expect(knob).toMatch(
			/if \(Math\.abs\(now - scale\) > scale \* ARC_RESCALE\) setScale\(now\)/
		)
	})

	it('draws its whole orbit, unfaded, in place of the arcs while dragged, with no trail', () => {
		expect(knob).toMatch(
			/dragging && anchor\.distance > 0\s*\?\s*orbitGuidePaths\(/
		)
		expect(knob).toMatch(
			/whole\s*\?\s*\[whole\.turn, whole\.height\]\.map\([\s\S]*?<FadingLine[\s\S]*?whole\s*\/>[\s\S]*?:\s*arcs\.map/
		)
		expect(knob).toMatch(
			/onDraggingChange=\{\(next\) => \{\s*setDragging\(next\)\s*onDraggingChange\?\.\(next\)/
		)
		expect(knob).not.toMatch(/OrbitDragGhost|orbitTrailPoints/)
	})

	it('moves turn and height on the knob, in range', () => {
		expect(knob).toMatch(
			/const dragKnob = [\s\S]*?withDetent\(\s*orbitAtRay\(ray, center, position, \{ snap: shiftKey, range \}\)/
		)
	})

	it('takes presses on the knob only: its circle and arc are guides', () => {
		expect(knob.match(/<EditorHandle/g)).toHaveLength(1)
		expect(knob).not.toMatch(/turnOnly|heightOnly/)
	})

	it('catches the height on its detents unless Shift steps it', () => {
		expect(knob).toMatch(/if \(snap\) return next/)
		expect(knob).toMatch(
			/caughtDetent\(\s*next\.elevation,\s*heightDetents,\s*DETENT_CATCH_PX \* degreesPerPx,\s*DETENT_RELEASE_PX \* degreesPerPx,\s*heldHeight\.current\s*\)/
		)
	})

	it('shows the knob as a move control, faint through the model', () => {
		expect(knob).toMatch(
			/label=\{`\$\{label\}: \$\{turn\}, \$\{height\}\$\{labelSuffix\}`\}\s*icon=\{MoveIcon\}\s*occluder=\{occluder\}/
		)
	})
})
