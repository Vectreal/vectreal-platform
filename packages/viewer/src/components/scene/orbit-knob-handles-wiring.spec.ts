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
	it('reveals its sphere on hover over the knob, circle or arc, and at rest on touch', () => {
		expect(knob).toMatch(
			/const shown: OrbitSphereShown = !guides\s*\?\s*'off'\s*:\s*dragging\s*\?\s*'dragging'\s*:\s*hovered \|\| coarse\s*\?\s*'revealed'\s*:\s*'off'/
		)
		expect(knob).toMatch(
			/<OrbitSphereGuide\s+center=\{center\}\s+radius=\{anchor\.distance\}\s+shown=\{shown\}\s+dome=\{range\.lowest >= 0\}/
		)
		for (const part of ['circle', 'arc', 'knob']) {
			expect(knob).toContain(`onHoverChange={hoverOf('${part}')}`)
		}
	})

	it('leaves a ghost from where a drag started, mounted to fade after', () => {
		expect(knob).toMatch(/setDragStart\(position\.clone\(\)\)/)
		// After the comment saying so, never behind a condition.
		expect(knob).toMatch(
			/\*\/\}\s*<OrbitDragGhost center=\{center\} from=\{dragStart\} to=\{position\} \/>/
		)
	})

	it('moves turn and height on the knob, turn on the circle, height on the arc, in range', () => {
		expect(knob).toMatch(
			/const dragKnob = [\s\S]*?withDetent\(\s*orbitAtRay\(ray, center, position, \{ snap: shiftKey, range \}\)/
		)
		expect(knob).toMatch(
			/const dragCircle = [\s\S]*?orbitAtRay\(ray, center, position, \{\s*turnOnly: true,\s*snap: shiftKey,\s*range\s*\}\)/
		)
		expect(knob).toMatch(
			/const dragArc = [\s\S]*?withDetent\(\s*orbitAtRay\(ray, center, position, \{\s*heightOnly: true,\s*snap: shiftKey,\s*range\s*\}\)/
		)
	})

	it('catches the height on its detents unless Shift steps it', () => {
		expect(knob).toMatch(/if \(snap\) return next/)
		expect(knob).toMatch(
			/caughtDetent\(\s*next\.elevation,\s*heightDetents,\s*DETENT_CATCH_PX \* degreesPerPx,\s*DETENT_RELEASE_PX \* degreesPerPx,\s*heldHeight\.current\s*\)/
		)
	})

	it('keeps the sphere a moment after the pointer leaves a part', () => {
		expect(knob).toMatch(
			/leaving\.current = setTimeout\(\s*\(\) => setHovered\(\(current\) => \(current === part \? null : current\)\),\s*HOVER_LINGER_MS\s*\)/
		)
		expect(knob).toMatch(
			/clearTimeout\(leaving\.current\)\s*if \(isHovered\) return setHovered\(part\)/
		)
	})

	it('hides only the knob behind the model, grabbed across its least target', () => {
		expect(knob.match(/hideBehindModel/g)).toHaveLength(1)
		expect(knob).toMatch(
			/shape=\{\{ kind: 'dot', minRadius: knobMinRadius \}\}\s*hideBehindModel/
		)
		// The lines leave that whole target to the knob.
		expect(knob).toMatch(
			/const clearOf = \{ position, minRadius: knobMinRadius \}/
		)
		expect(knob).not.toMatch(/dragging && \(\s*<OrbitDragGhost/)
	})

	it('takes arc presses only while the arc shows, and hides the knob behind the model', () => {
		expect(knob).toMatch(
			/\{lit && \(\s*<EditorHandle\s+position=\{position\}\s+label=\{`Height: \$\{height\}`\}\s+shape=\{\{ kind: 'path', points: arc, clearOf \}\}/
		)
		expect(knob).toMatch(
			/\{guides && \(\s*<EditorHandle\s+position=\{position\}\s+label=\{`Turn: \$\{turn\}`\}\s+shape=\{\{ kind: 'path', points: ring, clearOf \}\}/
		)
		expect(knob).toMatch(
			/label=\{`\$\{label\}: \$\{turn\}, \$\{height\}\$\{labelSuffix\}\$\{caught\}`\}[\s\S]*?hideBehindModel/
		)
	})

	it('shows the knob alone while its item is not open', () => {
		// No circle, arc or sphere: `lit` follows `shown`, which is off.
		expect(knob).toMatch(/\{guides && \(\s*<Line\s+points=\{ring\}/)
		expect(knob).toMatch(/\{guides &&\s*dragging &&\s*dragging !== 'circle' &&/)
	})

	it('tells its host when a press starts a drag', () => {
		expect(knob).toMatch(
			/setDragStart\(position\.clone\(\)\)\s*onDragStart\?\.\(\)/
		)
	})

	it('catches a knob drag on its places before any height, and names the place', () => {
		expect(knob).toMatch(
			/orbitAtRay\(ray, center, position, \{ snap: shiftKey, range \}\),\s*shiftKey,\s*\{ onPlaces: true \}/
		)
		expect(knob).toMatch(
			/if \(place !== null\) \{\s*heldHeight\.current = null\s*const \{ azimuth, elevation \} = places\[place\]\s*return \{ \.\.\.next, azimuth, elevation \}/
		)
		expect(knob).toMatch(
			/const caught = caughtName \? ` · \$\{caughtName\}` : ''/
		)
	})
})
