/**
 * The light balloon loads apart from the viewer, only for a host that edits
 * the lighting, and its knobs and grips write what the scene stores.
 *
 * A source guard, because the balloon needs a WebGL context this package's
 * runner does not have; `light-balloon-geometry.spec.ts` covers the math.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '..', '..')

const sources = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const file = join(dir, name)
		if (statSync(file).isDirectory()) return sources(file)
		return /\.tsx?$/.test(name) && !/\.(spec|stories)\.tsx?$/.test(name)
			? [file]
			: []
	})

const read = (file: string) => readFileSync(join(SRC, file), 'utf8')
const viewer = read('vectreal-viewer.tsx')
const balloon = read('components/scene/light-balloon-drawing.tsx')

describe('the light balloon', () => {
	it('loads apart from the viewer, so a visitor’s page never fetches it', () => {
		expect(viewer).toMatch(
			/const LightBalloonDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/light-balloon-drawing'\)/
		)
		// No module bundles it eagerly; an import of types alone is erased.
		const eager = sources(SRC)
			.filter((file) =>
				/^\s*(?:import|export)\s+(?!type\b)(?:(?!\b(?:import|export)\b)[\s\S])*?from\s+['"][^'"]*light-balloon-drawing['"]/m.test(
					readFileSync(file, 'utf8').replace(
						/import \{(?:\s*type \w+\s*,?)+\s*\} from '[^']*light-balloon-drawing'/g,
						''
					)
				)
			)
			.map((file) => relative(SRC, file))
		expect(eager).toEqual([])
	})

	it('is drawn only with a host to report every knob and grip to', () => {
		expect(viewer).toMatch(
			/\{lightBalloon &&\s*model &&\s*onBalloonLightTurn &&\s*onBalloonLightOpen &&\s*onBalloonTurn && \(\s*<Suspense fallback=\{null\}>\s*<LightBalloonDrawing/
		)
	})

	it('keeps its studio lights on the dome, writing their angles before the turn', () => {
		expect(balloon).toMatch(
			/orbitAtRay\(ray, center, position, \{\s*snap: false,\s*range: BALLOON_RANGE\s*\}\)/
		)
		expect(balloon).toMatch(
			/onLightTurn\(\s*role,\s*lightTurnAt\(held\.current \?\? next, rotation, shiftKey, TURN_SNAP_DEGREES\)\s*\)/
		)
	})

	it('catches a knob on the bright spots and its setup’s places, unless Shift steps it', () => {
		expect(balloon).toMatch(
			/\.\.\.spots,\s*\.\.\.\(setupPlaces\[light\.role\] \?\? \[\]\)/
		)
		expect(balloon).toMatch(/if \(!shiftKey\) \{[\s\S]*?caughtPlace\(/)
		expect(balloon).toMatch(/\$\{caught \? ` · \$\{caught\.name\}` : ''\}/)
	})

	it('opens a light from its knob, and a click moves nothing', () => {
		expect(balloon).toMatch(/if \(!isOpen\) onLightOpen\(role\)/)
		expect(balloon).toMatch(
			/if \(!isMoving\.current\) \{[\s\S]*?if \(movedPx < CLICK_SLOP_PX\) return/
		)
	})

	it('turns everything by how far a grip is dragged round', () => {
		expect(balloon).toMatch(
			/start\.current\.rotation \+ wrapDegrees\(pointer - start\.current\.pointer\)/
		)
	})

	it('takes presses on its knobs and grips only, never on a line', () => {
		expect(balloon).not.toMatch(/kind: 'path'/)
		expect(balloon.match(/<EditorHandle/g)).toHaveLength(2)
	})

	it('sits on the editor layer, inside the clip planes', () => {
		expect(balloon).toContain(
			'useEditorOverlay(group, camera, extent, clipExtents)'
		)
	})
})
