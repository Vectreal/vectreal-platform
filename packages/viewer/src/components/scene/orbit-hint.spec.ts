/**
 * The one-time orbit hint: the arrow it sweeps (geometry), and when it goes
 * (a source guard, since the hint needs a WebGL context this package's
 * runner does not have).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { orbitAnchor } from '@vctrl/core/scene-camera'
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { ORBIT_HINT_MS, orbitHintArrow } from './orbit-hint'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, path), 'utf8')

const center = new Vector3(1, 2, 3)
const knob = new Vector3(1, 4, 7)
const degrees = (radians: number) => (radians * 180) / Math.PI

describe('orbitHintArrow', () => {
	it('starts at the knob and stays on its height circle', () => {
		const start = orbitAnchor(knob, center)
		const { arc } = orbitHintArrow(center, knob, 1)
		expect(arc[0].distanceTo(knob)).toBeLessThan(1e-9)
		for (const point of arc) {
			const anchor = orbitAnchor(point, center)
			expect(anchor.distance).toBeCloseTo(start.distance, 9)
			expect(anchor.elevation).toBeCloseTo(start.elevation, 9)
		}
	})

	it('sweeps 40 degrees of turn at full share, and none at zero', () => {
		const start = orbitAnchor(knob, center)
		const full = orbitHintArrow(center, knob, 1).arc.at(-1) as Vector3
		expect(
			degrees(orbitAnchor(full, center).azimuth - start.azimuth)
		).toBeCloseTo(40, 6)
		const none = orbitHintArrow(center, knob, 0).arc.at(-1) as Vector3
		expect(none.distanceTo(knob)).toBeLessThan(1e-9)
	})

	it('puts the head on the tip, a barb above and below the circle', () => {
		const { arc, head } = orbitHintArrow(center, knob, 1)
		const tip = arc.at(-1) as Vector3
		const start = orbitAnchor(knob, center)
		expect(head).toHaveLength(2)
		const heights = head.map(([barb, end]) => {
			expect(end.distanceTo(tip)).toBeLessThan(1e-9)
			return orbitAnchor(barb, center).elevation - start.elevation
		})
		expect(heights[0]).toBeGreaterThan(0)
		expect(heights[1]).toBeLessThan(0)
	})
})

describe('the orbit hint', () => {
	const hint = read('orbit-hint.tsx')
	const drawing = read('camera-limits-drawing.tsx')
	const viewer = read('../../vectreal-viewer.tsx')

	it('goes on the first drag, or after six seconds', () => {
		expect(ORBIT_HINT_MS).toBe(6000)
		expect(hint).toMatch(/if \(moved\) \{\s*setDone\(true\)/)
		expect(hint).toMatch(/setTimeout\(\(\) => setDone\(true\), ORBIT_HINT_MS\)/)
		// The drag reaches the effect, so it ends the hint at once.
		expect(hint).toMatch(/return \(\) => \{[^}]*\}\s*\}, \[done, moved\]\)/)
		expect(hint).toMatch(/if \(done\) latestDone\.current\(\)/)
		expect(hint).toMatch(/if \(done\) return null/)
	})

	it('counts its six seconds only while the page is in view', () => {
		expect(hint).toMatch(
			/timer = document\.hidden\s*\? undefined\s*: setTimeout\(\(\) => setDone\(true\), ORBIT_HINT_MS\)/
		)
		expect(hint).toMatch(/addEventListener\('visibilitychange', count\)/)
	})

	it('draws the arrow whole under reduced motion', () => {
		expect(hint).toMatch(
			/useState\(\(\) => \(prefersReducedMotion\(\) \? 1 : 0\)\)/
		)
	})

	it('keeps its tag from screen readers and the pointer', () => {
		expect(hint).toMatch(
			/<Html position=\{knob\} style=\{\{ pointerEvents: 'none' \}\}>/
		)
		expect(hint).toMatch(/aria-hidden="true"/)
	})

	it('is shown beside the camera knob only when the host asks, and a drag ends it', () => {
		expect(drawing).toMatch(
			/\{shown && handles && orbit && model && showHint && onHintDone && \(\s*<OrbitHint\s+center=\{shown\.pose\.target\}\s+knob=\{shown\.pose\.position\}\s+moved=\{moved\}\s+onDone=\{onHintDone\}/
		)
		expect(drawing).toMatch(/setMoved\(true\)\s*onOrbit\(anchor\)/)
		expect(drawing).toMatch(/onOrbit=\{orbit\}/)
		expect(viewer).toMatch(
			/showHint=\{showOrbitHint\}\s+onHintDone=\{onOrbitHintDone\}/
		)
	})
})
