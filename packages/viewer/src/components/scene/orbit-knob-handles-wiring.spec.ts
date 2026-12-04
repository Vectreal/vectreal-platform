/**
 * The orbit knob's handles: Turn, Height and the free move, the arcs each
 * lights, what each moves, and the range it keeps to.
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
	it('draws short arcs from the knob per axis, fading, rebuilt as the view scales', () => {
		expect(knob).toMatch(
			/orbitArcPaths\(\s*center,\s*anchor\.distance,\s*anchor\.azimuth,\s*anchor\.elevation,\s*Math\.min\(\s*180,\s*\(\(ARC_PX \* placement\.scale\) \/ anchor\.distance\) \* DEGREES\s*\),\s*range\s*\)/
		)
		expect(knob).toMatch(/rescaled\(next\.scale, placement\.scale\)/)
		expect(knob).toMatch(
			/axisHandlePlacement\(center, anchor, view, viewport, \{\s*handlePx,\s*gripPx: distanceGripOffsetPx\(\),\s*clearPx: handleTargetRadiusPx\(\) \+ handleTargetRadiusPx\(true\)\s*\}\)/
		)
	})

	it('lights only the arcs of the axis a handle moves, both for the free move or another handle', () => {
		expect(knob).toMatch(
			/const moves = \(axis: 'turn' \| 'height', of: Axis \| null\) =>\s*of === axis \|\| of === 'free'/
		)
		expect(knob).toMatch(
			/reach=\{\s*\(active \? moves\(axis, active\) : otherLit\) \? FADE_LIT : FADE_REST\s*\}/
		)
		expect(knob).toMatch(/\{lines\('turn'\)\}\s*\{lines\('height'\)\}/)
	})

	it('draws the whole line a drag changes, unfaded, in place of the arcs', () => {
		expect(knob).toMatch(
			/dragged && anchor\.distance > 0\s*\?\s*orbitGuidePaths\(/
		)
		expect(knob).toMatch(
			/whole\s*\?\s*moves\(axis, dragged\) && \(\s*<FadingLine path=\{whole\[axis\]\} reach=\{1\} color=\{COLOR\} whole \/>/
		)
		expect(knob).toMatch(/\{moves\('height', dragged\) &&\s*ticks\.map/)
	})

	it('has three handles, each moving its own value by the pointer’s change', () => {
		expect(knob.match(/<EditorHandle/g)).toHaveLength(3)
		// The offset and the reading (plane or sphere) are fixed on the press.
		expect(knob).toMatch(
			/onDragStart: \(\{ ray \}: EditorHandleDrag\) => \{\s*const plane = read\(ray\)\s*const at = plane \?\? sphere\(ray\)\s*grab\.current = \{\s*azimuth: anchor\.azimuth - at\.azimuth,\s*elevation: anchor\.elevation - at\.elevation,\s*onSphere: !plane\s*\}/
		)
		expect(knob).toMatch(
			/const at = onSphere \? sphere\(ray\) : read\(ray\)\s*if \(!at\) return/
		)
		expect(knob).toMatch(
			/steppedOrbit\(\s*at\.azimuth \+ azimuth,\s*at\.elevation \+ elevation,\s*shiftKey,\s*range\s*\)/
		)
		expect(knob).toMatch(
			/const freeDrag = dragOf\(\s*\(\) => null,\s*\(next, snap\) => withDetent\(\{ \.\.\.anchor, \.\.\.next \}, snap\)/
		)
		expect(knob).toMatch(
			/turnAtRay\(ray, center, position\)[\s\S]*?\(\{ azimuth \}\) => \(\{ \.\.\.anchor, azimuth \}\)/
		)
		expect(knob).toMatch(
			/heightAtRay\(ray, center, position\)[\s\S]*?\(\{ elevation \}, snap\) => withDetent\(\{ \.\.\.anchor, elevation \}, snap\)/
		)
	})

	it('keeps the height in range and on its detents unless Shift steps it', () => {
		expect(knob).toMatch(/if \(snap\) return next/)
		expect(knob).toMatch(
			/caughtDetent\(\s*next\.elevation,\s*heightDetents,\s*DETENT_CATCH_PX \* degreesPerPx,\s*DETENT_RELEASE_PX \* degreesPerPx,\s*heldHeight\.current\s*\)/
		)
	})

	it('puts the free move on the knob with no disc, Turn and Height on their lines', () => {
		expect(knob).toMatch(
			/<EditorHandle\s+position=\{position\}\s+label=\{`Move freely: \$\{turn\}, \$\{height\}`\}\s+bare\s+\{\.\.\.freeDrag\}/
		)
		expect(knob).toMatch(
			/<EditorHandle\s+position=\{turnAt\}\s+label=\{`Turn: \$\{turn\}`\}\s+icon=\{OrbitTurnIcon\}\s+occluder=\{occluder\}\s+\{\.\.\.turnDrag\}/
		)
		expect(knob).toMatch(
			/<EditorHandle\s+position=\{heightAt\}\s+label=\{`Height: \$\{height\}`\}\s+icon=\{OrbitHeightIcon\}\s+occluder=\{occluder\}\s+\{\.\.\.heightDrag\}/
		)
		// Placed on screen, held still while a drag is on.
		expect(knob).toMatch(/if \(dragged \|\| anchor\.distance <= 0\) return/)
	})
})
