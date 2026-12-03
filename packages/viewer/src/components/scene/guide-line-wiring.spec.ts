/**
 * The editor's guides keep their shader program while they move.
 *
 * A source guard, like `scene-lights-wiring.spec.ts`: the line needs a WebGL
 * context and an R3F renderer this runner does not have. drei's `Line`
 * disposed its material whenever its points changed, which released the
 * program, so every guide that moved relinked one on the next frame: about
 * 90 synchronous links in a three-second drag of a light's knob.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const here = import.meta.dirname
const read = (file: string) => readFileSync(join(here, file), 'utf8')

const line = read('guide-line.tsx')

describe('GuideLine', () => {
	it('disposes its material only on unmount, and its geometry with each change', () => {
		expect(line).toMatch(
			/const \[material\] = useState\(\(\) => new LineMaterial\(\)\)\s*useEffect\(\(\) => \(\) => material\.dispose\(\), \[material\]\)/
		)
		expect(line).toMatch(
			/useEffect\(\(\) => \(\) => geometry\.dispose\(\), \[geometry\]\)/
		)
		// Exactly one place disposes the material.
		expect(line.match(/material\.dispose\(\)/g)).toHaveLength(1)
	})

	it('is what every editor drawing draws its lines with, never drei’s Line', () => {
		const sources = readdirSync(here).filter(
			(file) => file.endsWith('.tsx') && !file.includes('.spec.')
		)
		const drawers = sources.filter((file) => read(file).includes('<GuideLine'))
		expect(drawers.length).toBeGreaterThanOrEqual(8)
		for (const file of sources) {
			expect(read(file), file).not.toMatch(
				/import \{[^}]*\bLine\b[^}]*\} from '@react-three\/drei'/
			)
		}
	})
})
