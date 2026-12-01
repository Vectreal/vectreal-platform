/**
 * The orbit knob every handle drawing shares: what reveals its sphere, what
 * each part moves, and the range it keeps to.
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
	it('reveals its sphere on hover over the knob, and at rest on touch', () => {
		expect(knob).toMatch(
			/const shown: OrbitSphereShown = dragging\s*\?\s*'dragging'\s*:\s*hovered \|\| coarse\s*\?\s*'revealed'\s*:\s*'off'/
		)
		expect(knob).toMatch(
			/<OrbitSphereGuide\s+center=\{center\}\s+radius=\{anchor\.distance\}\s+shown=\{shown\}\s+dome=\{range\.lowest >= 0\}/
		)
		expect(knob).toContain('onHoverChange={setHovered}')
	})

	it('leaves a ghost from where a drag started, mounted to fade after', () => {
		expect(knob).toMatch(/setDragStart\(position\.clone\(\)\)/)
		// After the comment saying so, never behind a condition.
		expect(knob).toMatch(
			/\*\/\}\s*<OrbitDragGhost center=\{center\} from=\{dragStart\} to=\{position\} \/>/
		)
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

	it('shows the knob as a move control, faint through the model, grabbed across its least target', () => {
		expect(knob).toMatch(
			/label=\{`\$\{label\}: \$\{turn\}, \$\{height\}\$\{labelSuffix\}`\}\s*shape=\{\{ kind: 'dot', minRadius: knobMinRadius \}\}\s*icon=\{MoveIcon\}\s*occluder=\{occluder\}/
		)
		expect(knob).not.toMatch(/dragging && \(\s*<OrbitDragGhost/)
	})
})
