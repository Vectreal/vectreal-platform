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
			/const SceneLightsDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/local-light-drawing'\)/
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

	it('are drawn for every light the host shows, or its open one, when it can store them back', () => {
		expect(viewer).toMatch(
			/sceneLightsShown\s*\?\s*resolvedLighting\.localLights\s*:\s*resolvedLighting\.localLights\.filter\(\s*\(light\) => light\.id === shownLocalLightId/
		)
		expect(viewer).toMatch(
			/\{drawnLocalLights\.length > 0 && onShownLocalLightMove && \(\s*<Suspense fallback=\{null\}>\s*<SceneLightsDrawing/
		)
		expect(viewer).toMatch(
			/openId=\{shownLocalLightId\}[\s\S]*?onMove=\{onShownLocalLightMove\}\s*onOpen=\{onSceneLightOpen\}/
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
		expect(handles).toHaveLength(3)
		expect(dragOf('drag across the floor')).toBe('slide')
		expect(dragOf('`Reach:')).toBe('dragReach')
		expect(dragOf('"Aims at"')).toBe('dragAim')
		expect(drawing).toMatch(
			/<DistanceGrip\s+knob=\{position\}\s+center=\{landing\}\s+distance=\{height\}\s+limits=\{heightLimits\}[\s\S]*?onDistance=\{raiseTo\}/
		)
	})

	it('draw each lamp as a square chip, faint through the model, that opens its light', () => {
		const chip = drawing.slice(
			drawing.indexOf('icon={LampIcon}') - 200,
			drawing.indexOf('onDrag={slide}')
		)
		expect(chip).toContain('square')
		expect(chip).toContain('occluder={model}')
		expect(chip).toMatch(/if \(!isOpen\) onOpen\(\)/)
	})

	it('slide a lamp across the floor at its own height, near the model', () => {
		expect(drawing).toMatch(
			/const crossing = floorPointAtRay\(ray, position\.y\)/
		)
		expect(drawing).toMatch(
			/slidOnFloor\(\s*crossing,\s*grab\.current,\s*stage\.center,\s*farthest\.current,\s*position\.y\s*\)/
		)
	})

	it('raise a lamp from the ground the model stands on', () => {
		expect(drawing).toMatch(/ground: bounds\.isEmpty\(\) \? 0 : bounds\.min\.y/)
		expect(drawing).toMatch(
			/onMove\(\{ position: \[position\.x, floor \+ next, position\.z\] \}\)/
		)
		expect(drawing).toMatch(
			/closest: HEIGHT_SHARE\.min \* radius,\s*farthest: held\.current\.farthest/
		)
	})

	it('drop a line to the ground and ring where it lands', () => {
		expect(drawing).toMatch(/points=\{\[position, landing\]\}/)
		expect(drawing).toMatch(
			/const landingOf = \(position: Vector3, floor: number\) =>\s*new Vector3\(position\.x, floor, position\.z\)/
		)
	})

	it('draw the open lamp\u2019s lines from the light, fading, a cone without its rim', () => {
		// Whole while the aim it reaches is dragged.
		expect(drawing).toMatch(
			/<FadingLine\s+path=\{\[position, target\]\}\s+reach=\{reach\}\s+color=\{NEUTRAL\}\s+whole=\{dragged === 'aim'\}\s*\/>/
		)
		for (const key of ['reach', 'height', 'aim']) {
			expect(drawing).toContain(`onDraggingChange={reportDrag('${key}')}`)
		}
		expect(drawing).toMatch(
			/cone\.slice\(1\)\.map\(\(edge, index\) => \(\s*<FadingLine/
		)
		expect(drawing).toMatch(/const reach = lit \? FADE_LIT : FADE_REST/)
		for (const key of ['reach', 'aim']) {
			expect(drawing).toContain(`onActiveChange={report('${key}')}`)
		}
		expect(drawing).toContain("const reportHeight = report('height')")
		expect(drawing).toMatch(
			/onActiveChange=\{light\.id === openId \? report\('chip'\) : undefined\}/
		)
	})

	it('aim a Spot as a camera looks at, with the surface query on demand', () => {
		expect(drawing).toMatch(/const aimed = aimAtRay\(ray, \{/)
		expect(drawing).toMatch(
			/import\('\.\/occlusion-raycast'\)\.then\(\s*\(\{ nearestHit \}\) => \{\s*findHit\.current = nearestHit/
		)
	})

	it('set the reach by a dot on the ring, away from the model', () => {
		expect(drawing).toMatch(
			/const outward = position\.clone\(\)\.sub\(stage\.center\)\.setY\(0\)/
		)
		expect(drawing).toMatch(
			/<EditorHandle\s+position=\{reachHandle\}\s+label=\{`Reach: \$\{share\(light\.reach\)\}`\}\s+secondary\s+onDrag=\{dragReach\}/
		)
		// The ring is only a guide: no path takes presses here.
		expect(drawing).not.toMatch(/kind: 'path'/)
	})
})
