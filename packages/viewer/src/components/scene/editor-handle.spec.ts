/**
 * What a press on an editor handle hits, measured in pixels, and how the
 * handle takes a drag from the orbit controls. The drag itself needs a WebGL
 * context this package's runner does not have, so it is guarded by source.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Matrix4, PerspectiveCamera, Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	BARE_POINTER_TARGET_RADIUS_PX,
	hitHandle,
	POINTER_TARGET_RADIUS_PX,
	SECONDARY_POINTER_TARGET_RADIUS_PX,
	isOcclusionTestDue,
	offsetOnScreen,
	pointerScreenY,
	TOUCH_TARGET_RADIUS_PX,
	worldPerPixel
} from './editor-handle'
import { snapToPoint } from './shown-camera-handles'

/** A camera 10 units from the origin, 100 px tall: 10 px is ~0.83 units. */
const camera = new PerspectiveCamera(45, 1, 0.1, 100)
camera.position.set(0, 0, 10)
camera.updateMatrixWorld()
const HEIGHT = 100
const unitsPerPixel = worldPerPixel(camera, new Vector3(), HEIGHT)
/** A ray from the camera, `px` pixels right of the origin. */
const rayAt = (px: number) =>
	new Ray(
		camera.position.clone(),
		new Vector3(px * unitsPerPixel, 0, 0).sub(camera.position).normalize()
	)

describe('a handle riding under another on screen', () => {
	it('sits `offsetPx` below it, as the camera sees it', () => {
		const at = offsetOnScreen(new Vector3(), camera, HEIGHT, 26)
		expect(at.y).toBeCloseTo(-26 * unitsPerPixel)
		expect(at.x).toBeCloseTo(0)
		expect(offsetOnScreen(new Vector3(1, 2, 3), camera, HEIGHT, 0)).toEqual(
			new Vector3(1, 2, 3)
		)
	})

	it('sits exactly `offsetPx` below it on screen off the view’s middle too', () => {
		const corner = new Vector3(3, 3, -2)
		const toPx = (point: Vector3) => {
			const ndc = point.clone().project(camera)
			return { x: (ndc.x * HEIGHT) / 2, y: (-ndc.y * HEIGHT) / 2, z: ndc.z }
		}
		const from = toPx(corner)
		const to = toPx(offsetOnScreen(corner, camera, HEIGHT, 26))
		expect(to.y - from.y).toBeCloseTo(26)
		expect(to.x).toBeCloseTo(from.x)
		expect(to.z).toBeCloseTo(from.z)
	})

	it('reads the pointer’s height on screen, in px down from the middle', () => {
		const toward = (y: number) =>
			new Ray(
				camera.position.clone(),
				new Vector3(0, y * unitsPerPixel, 0).sub(camera.position).normalize()
			)
		expect(pointerScreenY(toward(-20), camera, HEIGHT)).toBeCloseTo(20)
		expect(pointerScreenY(toward(30), camera, HEIGHT)).toBeCloseTo(-30)
	})
})

describe('worldPerPixel', () => {
	it('is the view’s height at that distance over the viewport’s', () => {
		expect(unitsPerPixel).toBeCloseTo((2 * 10 * Math.tan(Math.PI / 8)) / 100)
	})
})

describe('hitHandle', () => {
	it('answers a mouse on its 22 px disc, not past it', () => {
		const at = (px: number) =>
			hitHandle(
				rayAt(px),
				camera,
				HEIGHT,
				new Vector3(),
				POINTER_TARGET_RADIUS_PX
			)
		expect(at(10)).not.toBeNull()
		expect(at(12)).toBeNull()
	})

	it('answers a finger within 22 px', () => {
		expect(TOUCH_TARGET_RADIUS_PX * 2).toBe(44)
		expect(POINTER_TARGET_RADIUS_PX * 2).toBe(22)
		expect(
			hitHandle(rayAt(20), camera, HEIGHT, new Vector3(), 22)
		).not.toBeNull()
	})
})

describe('snapToPoint', () => {
	it('lands exactly on a point the pointer passes within reach of', () => {
		const hotspot = new Vector3(0.001, -0.002, 0)
		expect(snapToPoint(rayAt(6), [hotspot], camera, HEIGHT, 10)).toBe(hotspot)
	})

	it('takes the point nearest the pointer of two in reach', () => {
		const first = new Vector3(-8 * unitsPerPixel, 0, 0)
		const second = new Vector3(6 * unitsPerPixel, 0, 0)
		expect(snapToPoint(rayAt(5), [first, second], camera, HEIGHT, 22)).toBe(
			second
		)
	})

	it('leaves out a point farther along than the surface the pointer is on', () => {
		const behind = new Vector3(0, 0, -2)
		expect(snapToPoint(rayAt(0), [behind], camera, HEIGHT, 10, 10)).toBe(
			undefined
		)
		expect(snapToPoint(rayAt(0), [behind], camera, HEIGHT, 10, 12.5)).toBe(
			behind
		)
	})

	it('leaves a point out of reach alone', () => {
		expect(
			snapToPoint(rayAt(14), [new Vector3()], camera, HEIGHT, 10)
		).toBeUndefined()
	})
})

const source = readFileSync(
	join(import.meta.dirname, 'editor-handle.tsx'),
	'utf8'
)

describe('a drag on a handle', () => {
	it('leaves a faint ghost of its disc where it started, at rest, until it lets go', () => {
		expect(source).toMatch(
			/draggingPointer\.set\(gl\.domElement, event\.pointerId\)\s*setDragFrom\(position\.clone\(\)\)/
		)
		expect(source).toMatch(/isDragging\.current = false\s*setDragFrom\(null\)/)
		expect(source).toMatch(
			/\{dragFrom && !bare && \([\s\S]*?<Html\s+position=\{dragFrom\}[\s\S]*?<div data-drag-ghost className="vv:opacity-30">\s*\{disc\(false\)\}/
		)
		// The ghost carries no ring and no faded look behind the model.
		expect(source).toMatch(/live && active && 'vv:ring-orange/)
		expect(source).toMatch(/live && behind && 'vv:border-dashed/)
		expect(source).toMatch(/\{disc\(true\)\}/)
	})

	it('tells when a drag starts and ends, and that it ended if it goes mid-drag', () => {
		expect(source).toMatch(/onDraggingNow\.current\?\.\(dragging\)/)
		expect(source).toMatch(
			/useEffect\(\(\) => \(\) => onDraggingNow\.current\?\.\(false\), \[\]\)/
		)
	})

	it('wins over orbiting: the press stops there and the controls pause until it lets go', () => {
		expect(source).toMatch(
			/handlePointerDown[\s\S]*?event\.stopPropagation\(\)[\s\S]*?setPointerCapture\(event\.pointerId\)[\s\S]*?controls\.enabled = false/
		)
		// Given back as they were before the press.
		expect(source).toMatch(/controlsWereEnabled\.current = controls\?\.enabled/)
		expect(source).toMatch(
			/const end = [\s\S]*?controls\.enabled = controlsWereEnabled\.current/
		)
		// Let go or cancelled anywhere on the page, from the press on, or cut
		// short by the drawing going away.
		expect(source).toMatch(
			/handlePointerDown[\s\S]*?window\.addEventListener\('pointerup', finish\)\s*window\.addEventListener\('pointercancel', finish\)/
		)
		expect(source).toMatch(
			/useEffect\(\(\) => \(\) => endOnUnmount\.current\(\), \[\]\)/
		)
	})

	it('reaches the handle on the editor layer, given back once the last handle goes', () => {
		expect(source).toMatch(/raycaster\.layers\.enable\(CAMERA_LIMITS_LAYER\)/)
		expect(source).toMatch(
			/if \(users === 0\) raycaster\.layers\.disable\(CAMERA_LIMITS_LAYER\)/
		)
	})

	it('is one drag at a time, owned by the pointer that pressed it', () => {
		expect(source).toMatch(
			/if \(draggingPointer\.has\(gl\.domElement\)\) return\s*event\.stopPropagation\(\)/
		)
		// Only that pointer's moves and its release count.
		expect(source).toMatch(
			/if \(up\.pointerId === pointerId\.current\) endOnUnmount\.current\(\)/
		)
		expect(source).toMatch(
			/if \(!isDragging\.current \|\| event\.pointerId !== pointerId\.current\) return/
		)
		expect(source).toMatch(/draggingPointer\.delete\(gl\.domElement\)/)
	})

	it('takes no hover while another handle is dragged across it', () => {
		expect(source).toMatch(
			/onPointerOver=\{\(event\) => \{\s*event\.stopPropagation\(\)[\s\S]*?if \(draggingPointer\.has\(gl\.domElement\)\) return\s*setHovered\(true\)/
		)
	})

	it('keeps a double-click on it from focusing the view', () => {
		expect(source).toMatch(
			/const keep = \(event: MouseEvent\) => event\.stopImmediatePropagation\(\)\s*canvas\.addEventListener\('dblclick', keep, \{ capture: true \}\)/
		)
	})

	it('tells a drawing when it becomes active (hovered or dragged) and stops', () => {
		expect(source).toMatch(/const active = hovered \|\| dragging/)
		expect(source).toMatch(
			/useEffect\(\(\) => \{\s*onActive\.current\?\.\(active\)\s*\}, \[active\]\)/
		)
		expect(source).toMatch(
			/useEffect\(\(\) => \(\) => onActive\.current\?\.\(false\), \[\]\)/
		)
	})

	it('rides `offsetPx` under its position, answering and drawn there', () => {
		expect(source).toMatch(
			/offsetOnScreen\(position, seenBy, height, offsetPx\)/
		)
		expect(source).toMatch(/transform: `translateY\(\$\{offsetPx\}px\)`/)
		expect(source.match(/<div style=\{offsetStyle\}>/g)).toHaveLength(2)
	})

	it('looks like a control: a disc in the button surface, ringed orange under the pointer', () => {
		expect(source).toMatch(
			/'vv:bg-primary vv:text-primary-foreground vv:border-background\/60/
		)
		expect(source).toMatch(
			/active && 'vv:ring-orange vv:scale-\[1\.12\] vv:ring-2'/
		)
		expect(source).toContain("secondary ? 'vv:size-4' : 'vv:size-[22px]'")
		// The disc never takes the pointer: the press is the canvas's.
		expect(source).toMatch(
			/<Html\s+position=\{position\}\s+center\s+zIndexRange=\{HANDLE_Z_INDEX_RANGE\}\s+style=\{\{ pointerEvents: 'none' \}\}/
		)
	})

	it('goes faint and dashed behind the model it is given', () => {
		expect(source).toMatch(/const behind = useBehind\(position, occluder\)/)
		expect(source).toMatch(
			/behind && 'vv:border-dashed vv:opacity-45 vv:shadow-none'/
		)
		expect(source).toMatch(
			/if \(!isOcclusionTestDue\(last, camera\.matrixWorld, position\)\) return/
		)
		expect(source).toMatch(/if \(last\) last\.elapsed \+= delta/)
		// Along the line of sight through the handle on screen.
		expect(source).toMatch(
			/raycaster\.setFromCamera\(ndc\.set\(handleOnScreen\.x, handleOnScreen\.y\), camera\)/
		)
		// Where the model stands this frame, on every test.
		expect(source).toMatch(
			/position\)\) return\s*\/\/[^\n]*\n(\s*\/\/[^\n]*\n)*\s*occluder\.updateWorldMatrix\(true, true\)/
		)
		expect(source).toMatch(/setBehind\(blocked\(occluder, raycaster\)\)/)
		// What it found reaches the disc, for a handle given a model only.
		expect(source).toMatch(/return Boolean\(occluder\) && behind\n\}/)
		// The bounds tree loads on demand, as it does for hotspots.
		expect(source).toMatch(/import\('\.\/occlusion-raycast'\)/)
		expect(source).not.toMatch(
			/^import \{[^}]*\} from '\.\/occlusion-raycast'/m
		)
	})

	it('hands each move’s ray to the caller', () => {
		expect(source).toMatch(
			/onDrag\(\{ ray: event\.ray, shiftKey: event\.shiftKey, altKey: event\.altKey \}\)/
		)
	})
})

describe('isOcclusionTestDue', () => {
	const view = new Matrix4()
	const at = new Vector3(1, 2, 3)
	const last = (elapsed = 0) => ({
		view: view.clone(),
		at: at.clone(),
		elapsed
	})

	it('tests the first frame, and again once the view or the handle moved', () => {
		expect(isOcclusionTestDue(null, view, at)).toBe(true)
		expect(isOcclusionTestDue(last(), view, at)).toBe(false)
		expect(
			isOcclusionTestDue(last(), new Matrix4().makeTranslation(0, 0, 1), at)
		).toBe(true)
		expect(isOcclusionTestDue(last(), view, new Vector3(1, 2, 4))).toBe(true)
	})

	it('tests again 15 times a second while frames are drawn, for a model that moves', () => {
		expect(isOcclusionTestDue(last(1 / 30), view, at)).toBe(false)
		expect(isOcclusionTestDue(last(1 / 15), view, at)).toBe(true)
	})
})

describe('a secondary handle', () => {
	it('answers a mouse on its 16 px disc, a finger at 44 px', () => {
		expect(SECONDARY_POINTER_TARGET_RADIUS_PX * 2).toBe(16)
		expect(source).toMatch(
			/const radiusPx = useMemo\(\s*\(\) => handleTargetRadiusPx\(secondary, bare\),\s*\[bare, secondary\]\s*\)/
		)
		expect(source).toMatch(
			/isCoarsePointer\(\)\s*\? TOUCH_TARGET_RADIUS_PX\s*: bare\s*\? BARE_POINTER_TARGET_RADIUS_PX\s*: secondary\s*\? SECONDARY_POINTER_TARGET_RADIUS_PX\s*: POINTER_TARGET_RADIUS_PX/
		)
	})
})

describe('a bare handle', () => {
	it('draws no disc and leaves no ghost, pressed on the 34 px drawing under it', () => {
		expect(BARE_POINTER_TARGET_RADIUS_PX * 2).toBe(34)
		expect(source).toMatch(
			/\{!bare && \(\s*<Html[\s\S]*?\{disc\(true\)\}\s*<\/Html>\s*\)\}/
		)
		expect(source).toMatch(/\{dragFrom && !bare && \(/)
	})
})
