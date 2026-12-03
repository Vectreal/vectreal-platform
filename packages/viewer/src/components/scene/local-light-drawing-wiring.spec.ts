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
						// Only an import whose every name is a type.
						/import \{(?:\s*type \w+\s*,?)+\s*\} from '[^']*local-light-drawing'/g,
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
		expect(handles).toHaveLength(2)
		expect(dragOf('`Reach:')).toBe('dragReach')
		expect(dragOf('"Aims at"')).toBe('dragAim')
		expect(drawing).toMatch(
			/<DistanceGrip\s+knob=\{position\}\s+center=\{center\}\s+distance=\{distance\}\s+limits=\{limits\}[\s\S]*?onDistance=\{moveTo\}/
		)
	})

	it('move the light on the orbit sphere around the model’s center', () => {
		expect(drawing).toMatch(
			/<OrbitKnobHandles\s+center=\{center\}\s+position=\{position\}[\s\S]*?onAnchor=\{placeAt\}/
		)
		expect(drawing).toMatch(
			/pointOnSphere\(center, anchor\.distance, anchor\.azimuth, anchor\.elevation\)/
		)
		expect(drawing).toMatch(
			/const center = useMemo\(\(\) => bounds\.getCenter\(new Vector3\(\)\), \[bounds\]\)/
		)
	})

	it('show the knob faintly through the model', () => {
		const knob = drawing.slice(
			drawing.indexOf('<OrbitKnobHandles'),
			drawing.indexOf('/>', drawing.indexOf('<OrbitKnobHandles'))
		)
		expect(knob).toContain('occluder={model}')
	})

	it('keep the whole orbit sphere inside the clip planes', () => {
		expect(drawing).toMatch(
			/new Vector3\(x, y, z\)\.multiplyScalar\(distance \* 1\.04\)/
		)
	})

	it('bring the light in along its line, never onto the center', () => {
		expect(drawing).toMatch(
			/closest: MIN_LIGHT_SHARE \* radius,\s*farthest: MAX_DISTANCE_SHARE \* radius/
		)
		expect(drawing).toMatch(
			/center\.clone\(\)\.addScaledVector\(direction, next\)/
		)
	})

	it('draw their lines from the light, fading, a Spot\u2019s cone without its rim', () => {
		// Each whole while the handle that moves along it is dragged.
		expect(drawing).toMatch(
			/<FadingLine\s+path=\{\[position, center\]\}\s+reach=\{reach\}\s+color=\{NEUTRAL\}\s+whole=\{dragged === 'distance'\}\s*\/>/
		)
		expect(drawing).toMatch(
			/<FadingLine\s+path=\{\[position, target\]\}\s+reach=\{reach\}\s+color=\{NEUTRAL\}\s+whole=\{dragged === 'aim'\}\s*\/>/
		)
		expect(drawing).toMatch(
			/cone\.slice\(1\)\.map\(\(edge, index\) => \(\s*<FadingLine/
		)
		expect(drawing).not.toMatch(/dashed/)
		expect(drawing).toMatch(/const reach = lit \? FADE_LIT : FADE_REST/)
		for (const key of ['knob', 'reach', 'distance', 'aim']) {
			expect(drawing).toContain(`onActiveChange={report('${key}')}`)
		}
		for (const key of ['knob', 'distance', 'aim']) {
			expect(drawing).toContain(`onDraggingChange={reportDrag('${key}')}`)
		}
	})

	it('aim a Spot as a camera looks at, with the surface query on demand', () => {
		expect(drawing).toMatch(/const aimed = aimAtRay\(ray, \{/)
		expect(drawing).toMatch(
			/import\('\.\/occlusion-raycast'\)\.then\(\s*\(\{ nearestHit \}\) => \{\s*findHit\.current = nearestHit/
		)
	})

	it('set the reach by a dot on the ring, away from the model', () => {
		expect(drawing).toMatch(
			/const outward = position\.clone\(\)\.sub\(center\)\.setY\(0\)/
		)
		expect(drawing).toMatch(
			/<EditorHandle\s+position=\{reachHandle\}\s+label=\{`Reach: \$\{share\(light\.reach\)\}`\}\s+secondary\s+onDrag=\{dragReach\}/
		)
		// The ring is only a guide: no path takes presses here.
		expect(drawing).not.toMatch(/kind: 'path'/)
	})
})
