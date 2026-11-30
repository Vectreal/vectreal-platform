/**
 * What a press on an editor handle hits, measured in pixels, and how the
 * handle takes a drag from the orbit controls. The drag itself needs a WebGL
 * context this package's runner does not have, so it is guarded by source.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PerspectiveCamera, Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import {
	hitHandle,
	POINTER_TARGET_RADIUS_PX,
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

describe('worldPerPixel', () => {
	it('is the view’s height at that distance over the viewport’s', () => {
		expect(unitsPerPixel).toBeCloseTo((2 * 10 * Math.tan(Math.PI / 8)) / 100)
	})
})

describe('hitHandle', () => {
	const dot = { kind: 'dot' } as const

	it('answers a mouse within 10 px of the dot, not past it', () => {
		const at = (px: number) =>
			hitHandle(rayAt(px), camera, HEIGHT, new Vector3(), dot, 10)
		expect(at(9)).not.toBeNull()
		expect(at(12)).toBeNull()
	})

	it('answers a finger within 22 px', () => {
		expect(TOUCH_TARGET_RADIUS_PX * 2).toBe(44)
		expect(POINTER_TARGET_RADIUS_PX * 2).toBe(20)
		expect(
			hitHandle(rayAt(20), camera, HEIGHT, new Vector3(), dot, 22)
		).not.toBeNull()
	})

	it('answers across a part bigger on screen than its target', () => {
		const body = { kind: 'dot', minRadius: 5 * unitsPerPixel * 4 } as const
		expect(
			hitHandle(rayAt(18), camera, HEIGHT, new Vector3(), body, 10)
		).not.toBeNull()
	})

	it('leaves a dot on the path to the dot', () => {
		const body = new Vector3(-1, 0, 0)
		const path = {
			kind: 'path',
			points: [new Vector3(-1, -1, 0), new Vector3(-1, 1, 0)],
			clearOf: { position: body }
		} as const
		const at = (y: number) =>
			hitHandle(
				new Ray(
					camera.position.clone(),
					new Vector3(-1, y * unitsPerPixel, 0).sub(camera.position).normalize()
				),
				camera,
				HEIGHT,
				new Vector3(),
				path,
				10
			)
		expect(at(4)).toBeNull()
		expect(at(-4)).toBeNull()
		expect(at(11)).not.toBeNull()
	})

	it('takes no press on a flat path seen edge-on, and takes one from above', () => {
		// A level ring around the origin, 2 across.
		const ring = Array.from({ length: 49 }, (_, index) => {
			const angle = (index / 48) * Math.PI * 2
			return new Vector3(Math.sin(angle), 0, Math.cos(angle))
		})
		const path = {
			kind: 'path',
			points: ring,
			planeNormal: new Vector3(0, 1, 0)
		} as const
		// From the camera at eye level onto the ring's near side.
		const level = new Ray(
			camera.position.clone(),
			new Vector3(0, 0, 1).sub(camera.position).normalize()
		)
		expect(hitHandle(level, camera, HEIGHT, new Vector3(), path, 10)).toBeNull()
		// Without the plane, the same press lands on it.
		expect(
			hitHandle(
				level,
				camera,
				HEIGHT,
				new Vector3(),
				{ ...path, planeNormal: undefined },
				10
			)
		).not.toBeNull()
		// From above at a slant, it does.
		const above = new Ray(
			new Vector3(0, 6, 8),
			new Vector3(0, 0, 1).sub(new Vector3(0, 6, 8)).normalize()
		)
		expect(
			hitHandle(above, camera, HEIGHT, new Vector3(), path, 10)
		).not.toBeNull()
	})

	it('leaves every dot on the path to its dot', () => {
		const dots = [0, 30].map((y) => ({
			position: new Vector3(-1, y * unitsPerPixel, 0)
		}))
		const path = {
			kind: 'path',
			points: [new Vector3(-1, -5, 0), new Vector3(-1, 5, 0)],
			clearOf: dots
		} as const
		const at = (y: number) =>
			hitHandle(
				new Ray(
					camera.position.clone(),
					new Vector3(-1, y * unitsPerPixel, 0).sub(camera.position).normalize()
				),
				camera,
				HEIGHT,
				new Vector3(),
				path,
				10
			)
		expect(at(4)).toBeNull()
		expect(at(26)).toBeNull()
		expect(at(15)).not.toBeNull()
		expect(at(45)).not.toBeNull()
	})

	it('meets the dot’s target with no gap beside it', () => {
		const body = new Vector3(-1, 0, 0)
		const path = {
			kind: 'path',
			points: [new Vector3(-1, -1, 0), new Vector3(-1, 1, 0)],
			clearOf: { position: body }
		} as const
		// 9 px off the path and 6 px along it: outside the dot's 10 px, so
		// the path takes it, though its nearest path point is inside.
		const beside = new Ray(
			camera.position.clone(),
			new Vector3(-1 + 9 * unitsPerPixel, 6 * unitsPerPixel, 0)
				.sub(camera.position)
				.normalize()
		)
		expect(
			hitHandle(beside, camera, HEIGHT, new Vector3(), path, 10)
		).not.toBeNull()
	})

	it('answers along a path, between its points', () => {
		const path = {
			kind: 'path',
			points: [new Vector3(-1, -1, 0), new Vector3(-1, 1, 0)]
		} as const
		const near = new Ray(
			camera.position.clone(),
			new Vector3(-1 + 5 * unitsPerPixel, 0.3, 0)
				.sub(camera.position)
				.normalize()
		)
		expect(
			hitHandle(near, camera, HEIGHT, new Vector3(), path, 10)
		).not.toBeNull()
		expect(hitHandle(rayAt(0), camera, HEIGHT, new Vector3(), path, 10)).toBe(
			null
		)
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

	it('tells a drawing when the pointer comes onto it and leaves', () => {
		expect(source).toMatch(
			/useEffect\(\(\) => \{\s*onHover\.current\?\.\(hovered\)\s*\}, \[hovered\]\)/
		)
		expect(source).toMatch(
			/useEffect\(\(\) => \(\) => onHover\.current\?\.\(false\), \[\]\)/
		)
	})

	it('draws its dot over the model, or hidden by it with a faint pass only where hidden', () => {
		const dot = source.slice(source.indexOf('export function ScreenDot'))
		const passes = dot.match(/<meshBasicMaterial[\s\S]*?\/>/g) ?? []
		expect(passes).toHaveLength(2)
		expect(passes[0]).toContain('depthTest={hideBehindModel}')
		expect(dot).toMatch(/\{hideBehindModel && \(\s*<mesh/)
		expect(passes[1]).toContain('depthFunc={GreaterDepth}')
		expect(passes[1]).toContain('opacity={opacity * HIDDEN_OPACITY}')
		// Over the model unless asked, as every dot was before the orbit knob.
		expect(source).toMatch(/hideBehindModel = false,\s*onHoverChange/)
	})

	it('hands each move’s ray to the caller', () => {
		expect(source).toMatch(
			/onDrag\(\{ ray: event\.ray, shiftKey: event\.shiftKey, altKey: event\.altKey \}\)/
		)
	})
})
