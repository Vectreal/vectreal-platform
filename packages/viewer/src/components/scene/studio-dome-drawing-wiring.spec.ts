/**
 * The studio dome: a knob per light on a half sphere over the model, on the
 * editor layer, loaded only by a host that draws it.
 *
 * A source guard, because the drawing needs a WebGL context this package's
 * runner does not have; `orbit-sphere-geometry.spec.ts` covers the catch.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, path), 'utf8')

const viewer = read('../../vectreal-viewer.tsx')
const dome = read('studio-dome-drawing.tsx')

describe('the studio dome', () => {
	it('is drawn only for a host that gives it and listens to it', () => {
		expect(viewer).toMatch(
			/\{studioDome &&\s*model &&\s*onStudioLightTurn &&\s*onStudioLightOpen && \(\s*<Suspense fallback=\{null\}>\s*<StudioDomeDrawing\s+dome=\{studioDome\}/
		)
	})

	it('loads apart from the viewer and the camera drawings', () => {
		expect(viewer).toMatch(
			/const StudioDomeDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/studio-dome-drawing'\)/
		)
		expect(viewer).not.toMatch(/^import [^t].*studio-dome-drawing'/m)
		expect(dome).toContain("from './editor-overlay'")
		expect(dome).not.toContain("from './camera-limits-drawing'")
	})

	it('sits on the editor layer, inside the clip planes', () => {
		expect(dome).toMatch(
			/useEditorOverlay\(group, camera, extent, clipExtents\)/
		)
	})

	it('keeps lights on the upper half, catching on the bright spots, not on level', () => {
		expect(dome).toMatch(/range=\{DOME\}/)
		expect(dome).toMatch(/heightDetents=\{NO_HEIGHTS\}/)
		expect(dome).toMatch(/places=\{places\}/)
		expect(dome).toMatch(/azimuth: \(spot\.azimuth \+ rotation\) \* RADIANS/)
	})

	it('shows the guides of the open light only, and a press opens a closed one', () => {
		expect(dome).toMatch(/isOpen=\{light\.role === openRole\}/)
		expect(dome).toMatch(/guides=\{isOpen\}/)
		expect(dome).toMatch(/if \(!isOpen\) onOpen\(role\)/)
		// Keyed by role, so the press that opened a light goes on dragging it.
		expect(dome).toMatch(/key=\{light\.role\}/)
	})

	it('reports angles as the scene stores them, before the environment’s turn', () => {
		expect(dome).toMatch(
			/azimuth: wrap\(anchor\.azimuth \/ RADIANS - rotation\),\s*elevation: anchor\.elevation/
		)
		expect(dome).toMatch(
			/\(light\.azimuth \+ rotation\) \* RADIANS,\s*light\.elevation/
		)
	})

	it('sits just outside the model, whatever its size', () => {
		expect(dome).toMatch(/radius: sphere\.radius \* DOME_RADIUS_FACTOR/)
	})
})
