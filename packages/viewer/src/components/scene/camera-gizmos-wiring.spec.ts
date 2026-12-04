/**
 * Every camera a host lists is drawn small in the scene, where the viewer
 * would put it, and a click on one selects it.
 *
 * A source guard, because the drawing needs a WebGL context this package's
 * runner does not have.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { pyramidLines } from './camera-gizmos'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, path), 'utf8')

const viewer = read('../../vectreal-viewer.tsx')
const gizmos = read('camera-gizmos.tsx')

describe('the cameras drawn small', () => {
	it('are drawn only for a host that lists them and listens for a pick', () => {
		expect(viewer).toMatch(
			/\{cameraGizmos && onCameraSelect && \(\s*<Suspense fallback=\{null\}>\s*<CameraGizmoDrawing\s+gizmos=\{cameraGizmos\}\s+cameras=\{aimedCameras\}/
		)
	})

	it('load apart from the viewer', () => {
		expect(viewer).toMatch(
			/const CameraGizmoDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/camera-gizmos'\)/
		)
		// The lazy import and a type import, nothing that pulls the chunk in.
		expect(viewer.match(/scene\/camera-gizmos'/g)).toHaveLength(2)
		expect(viewer).toMatch(
			/^import type \{[^}]*\} from '\.\/components\/scene\/camera-gizmos'/m
		)
	})

	it('stand where the viewer would put each camera, and draw none without a pose', () => {
		expect(gizmos).toMatch(
			/const pose = posedOnViewport\(\s*cameras,\s*cameraId,\s*camera,\s*controls,\s*openingPose\.current,\s*model\s*\)/
		)
		expect(gizmos).toMatch(/return pose && entry/)
	})

	it('keep their size on screen, the selected one larger and orange', () => {
		expect(gizmos).toMatch(
			/worldPerPixel\(state\.camera, position, viewportHeight\) \*\s*\(selected \? SELECTED_GIZMO_PX : GIZMO_PX\)/
		)
		expect(gizmos).toContain('const GIZMO_PX = 22')
		expect(gizmos).toContain('const SELECTED_GIZMO_PX = 34')
		expect(gizmos).toMatch(/color=\{selected \? COLOR : NEUTRAL\}/)
		expect(gizmos).toMatch(/group\.lookAt\(target\)/)
	})

	it('select a camera on a click, not on a press that orbited the view', () => {
		expect(gizmos).toMatch(
			/if \(event\.delta > CLICK_SLOP_PX\) return[\s\S]{0,160}?if \(event\.intersections\[0\]\?\.object !== pick\.current\) return\s*if \(behind\) return\s*event\.stopPropagation\(\)\s*onSelect\(cameraId\)/
		)
		// The selected one is moved by its knob, so it takes no pick.
		expect(gizmos).toMatch(
			/\{!selected && \(\s*<mesh\s+ref=\{pick\}\s+raycast=\{raycast\}/
		)
	})

	it('answer within 15 px of the camera, on the editor layer', () => {
		expect(gizmos).toMatch(
			/hitHandle\(\s*caster\.ray,\s*caster\.camera,\s*live\.current\.viewportHeight,\s*live\.current\.position,\s*PICK_RADIUS_PX\s*\)/
		)
		expect(gizmos).toContain('const PICK_RADIUS_PX = 15')
		expect(gizmos).toMatch(/useEditorLayerEvents\(\)/)
	})

	it('take no click through the model, and are hidden by it', () => {
		expect(gizmos).toMatch(/const behind = useBehind\(position, model\)/)
		expect(viewer).toMatch(
			/<CameraGizmoDrawing[^>]*cameras=\{aimedCameras\}\s+model=\{model\}/
		)
	})

	it('take no hover while a handle is dragged, and forget it once selected', () => {
		expect(gizmos).toMatch(
			/if \(isHandleDragging\(gl\.domElement\)\) return\s*setHovered\(true\)/
		)
		expect(gizmos).toMatch(/if \(selected\) setHovered\(false\)/)
		// Hovered by the first move once a drag ends on it.
		expect(gizmos).toMatch(
			/onPointerMove=\{\(\) => \{\s*if \(!hovered && !isHandleDragging\(gl\.domElement\)\) \{\s*setHovered\(true\)/
		)
	})

	it('keep a double-click on a camera from focusing the view', () => {
		// Kept by the drawing: the pick removes the camera's click target
		// before the browser sends the double-click.
		expect(gizmos).toMatch(
			/pickedAt\.current = performance\.now\(\)\s*onSelect\(cameraId\)/
		)
		expect(gizmos).toMatch(
			/if \(performance\.now\(\) - pickedAt\.current < DOUBLE_CLICK_MS\) \{\s*event\.stopImmediatePropagation\(\)/
		)
		expect(gizmos).toMatch(/onSelect=\{select\}/)
	})

	it('move with the opening pose and the orbit point', () => {
		expect(gizmos).toMatch(/setPoseInputs\(\(count\) => count \+ 1\)/)
		expect(gizmos).toMatch(/size,\s*poseInputs\s*\]/)
	})

	it('sit on the editor layer, inside the clip planes', () => {
		expect(gizmos).toMatch(
			/useEditorOverlay\(group, camera, points, clipExtents\)/
		)
	})

	it('name the camera under the pointer', () => {
		expect(gizmos).toMatch(/const pickable = !selected && !behind && hovered/)
		expect(gizmos).toMatch(/\{pickable && \(\s*<Html position=\{position\}/)
	})
})

describe('a camera drawn as its field of view', () => {
	/** The base's corners (the ends of the four edges from the eye). */
	const base = (lines: ReturnType<typeof pyramidLines>) =>
		[1, 3, 5, 7].map((index) => lines[index])

	it('is a pyramid from its eye to a base its lens and aspect shape', () => {
		const lines = pyramidLines(60, 1.5)
		// Four edges from the eye, each one unit long.
		for (const index of [0, 2, 4, 6]) {
			expect(lines[index].length()).toBe(0)
			expect(lines[index + 1].length()).toBeCloseTo(1)
		}
		// The base's shape is the lens's: its height over its depth is the
		// half angle's tangent, its width the height times the aspect.
		const halfHeight = Math.tan(Math.PI / 6)
		for (const corner of base(lines)) {
			expect(Math.abs(corner.y) / corner.z).toBeCloseTo(halfHeight)
			expect(Math.abs(corner.x) / Math.abs(corner.y)).toBeCloseTo(1.5)
		}
	})

	it('widens with a wider lens and narrows with a narrower one, never larger than its edges', () => {
		const spread = (fov: number) => {
			const corner = base(pyramidLines(fov, 1.5))[2]
			return corner.x / corner.z
		}
		expect(spread(90)).toBeGreaterThan(spread(45))
		expect(spread(20)).toBeLessThan(spread(45))
		// A 120° lens on a wide viewport stays within its unit edges.
		for (const corner of base(pyramidLines(120, 1.8))) {
			expect(Math.abs(corner.x)).toBeLessThan(1)
			expect(Math.abs(corner.y)).toBeLessThan(1)
		}
	})

	it('marks which way is up over the base’s top edge', () => {
		for (const fov of [20, 45, 120]) {
			const lines = pyramidLines(fov, 1.5)
			const top = base(lines)[2].y
			const tick = lines.slice(-4)
			expect(Math.min(...tick.map((point) => point.y))).toBeGreaterThan(top)
			// Tall enough to read, even on a narrow lens.
			expect(Math.max(...tick.map((point) => point.y)) - top).toBeGreaterThan(
				0.08
			)
		}
	})

	it('draws each camera with its own lens, the selected one larger', () => {
		expect(gizmos).toMatch(
			/const lines = useMemo\(\(\) => pyramidLines\(fov, aspect\), \[aspect, fov\]\)/
		)
		expect(gizmos).toMatch(/points=\{lines\}/)
		expect(gizmos).toMatch(
			/fov: pose\.fov,\s*aspect: viewportAspectOf\(camera\) \?\? camera\.aspect/
		)
		expect(gizmos).toMatch(/\(selected \? SELECTED_GIZMO_PX : GIZMO_PX\)/)
	})
})
