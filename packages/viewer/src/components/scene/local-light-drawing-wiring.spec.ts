/**
 * A local light's handles load apart from the viewer, only for a host that
 * shows one, and report drags in stored values.
 *
 * A source guard, because the handles need a WebGL context this package's
 * runner does not have. `local-light-handles-geometry.spec.ts` proves where a
 * drag puts the light.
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
const drawing = read('components/scene/local-light-drawing.tsx')

describe('the local light handles', () => {
	it('load apart from the viewer, so a visitor’s page never fetches them', () => {
		expect(viewer).toMatch(
			/const LocalLightDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/local-light-drawing'\)/
		)
		// No module bundles them eagerly; a type-only import is erased.
		const eager = sources(SRC)
			.filter((file) =>
				/^\s*(?:(?:import|export)\s+(?!type\b)(?:[\w*\s,]+|[\w\s,]*\{(?![^}]*^\s*type\b)[^}]*\})\s*from\s+|import\s+)['"][^'"]*local-light-drawing['"]/m.test(
					readFileSync(file, 'utf8').replace(
						/import \{ type [^}]*\} from '[^']*local-light-drawing'/g,
						''
					)
				)
			)
			.map((file) => relative(SRC, file))
		expect(eager).toEqual([])
	})

	it('are drawn only for a shown light a host can store back', () => {
		expect(viewer).toMatch(
			/\{shownLocalLight && moveShownLocalLight && \(\s*<Suspense fallback=\{null\}>\s*<LocalLightDrawing/
		)
		expect(viewer).toMatch(
			/\(move: LocalLightMove\) =>\s*onShownLocalLightMove\(shownLocalLightId, move\)/
		)
	})

	it('share the editor layer and clip planes, and cast no shadow', () => {
		expect(drawing).toContain(
			'useEditorOverlay(group, camera, points, clipExtents)'
		)
		expect(drawing).not.toContain('castShadow')
	})

	it('hand each handle its own move', () => {
		// Each handle, from its label to its end, names its own drag.
		const handles = drawing
			.split('<EditorHandle')
			.slice(1)
			.map((handle) => handle.slice(0, handle.indexOf('/>')))
		const dragOf = (label: string) =>
			handles
				.find((handle) => handle.includes(label))
				?.match(/onDrag=\{(\w+)\}/)?.[1]
		expect(handles).toHaveLength(4)
		expect(dragOf('`Height:')).toBe('dragStem')
		expect(dragOf('`Reach:')).toBe('dragReach')
		expect(dragOf('"Aim:')).toBe('dragAim')
		expect(dragOf('"Move:')).toBe('dragBulb')
		for (const handle of handles) {
			expect(handle).toContain('onDragStart={start}')
			expect(handle).toContain('onDragEnd={end}')
		}
	})

	it('keep the stem and the ring off the bulb, and off a Spot’s aim point', () => {
		// A click places a Spot aiming at the stem's foot.
		expect(drawing).toMatch(
			/const dots = isSpot \? \[\{ position \}, \{ position: target \}\] : \{ position \}/
		)
		const paths = drawing.match(/kind: 'path'[^}]*?clearOf: dots/g) ?? []
		expect(paths).toHaveLength(2)
	})

	it('measures the stem again once any drag ends', () => {
		expect(drawing).toMatch(
			/const end = \(\) => \{\s*dragging\.current = false\s*setProbe\(\(count\) => count \+ 1\)/
		)
		expect(drawing).toMatch(/\}, \[model, position, probe\]\)/)
	})
})
