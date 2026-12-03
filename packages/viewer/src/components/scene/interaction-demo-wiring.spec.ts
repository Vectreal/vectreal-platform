/**
 * The demo runs inside the canvas's frame loop, which these tests do not
 * render, so its three promises are held to the source: it asks for its own
 * frames, it gives way to anything else that turns the camera, and stopped
 * by anything but the visitor it turns its own share back.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const source = readFileSync(
	join(import.meta.dirname, 'interaction-demo.tsx'),
	'utf8'
)
const frame = source.slice(source.indexOf('useFrame(() => {'))

describe('the hand demo', () => {
	it('asks for a frame each frame it plays, on a canvas that draws on demand', () => {
		expect(frame).toMatch(
			/if \(!playing \|\| !live\.current \|\| !element\) return\s*invalidate\(\)/
		)
	})

	it('ends, leaving the camera be, once something else has turned it', () => {
		expect(frame).toMatch(
			/if \(leftAt\.current !== null && movedSince\(controls, leftAt\.current\)\) \{[^}]*turnedBy\.current = 0[^}]*onEnd\(\)\s*return/
		)
		expect(frame).toContain('leftAt.current = cameraAzimuth(controls)')
	})

	it('turns its share back when stopped by anything but the visitor, if nothing else moved the camera', () => {
		expect(source).toMatch(
			/const stoppedBy = visitorActed[^]*?!stoppedBy\.current &&\s*controls &&\s*Math\.abs\(turnedBy\.current\) > 1e-6 &&\s*leftAt\.current !== null &&\s*!movedSince\(controls, leftAt\.current\)\s*\)\s*\{\s*turnCamera\(controls, -turnedBy\.current\)/
		)
	})
})
