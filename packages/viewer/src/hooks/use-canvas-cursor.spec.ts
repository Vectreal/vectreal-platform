// @vitest-environment jsdom
/**
 * The canvas's cursor has one owner: each control claims it and releases
 * only its own claim, so a gizmo that stops being hovered leaves the cursor
 * another control still wants.
 */
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { claimCanvasCursor, useCanvasCursor } from './use-canvas-cursor'

const viewerCanvas = vi.hoisted(() => document.createElement('canvas'))
vi.mock('@react-three/fiber', () => ({
	useThree: (
		select: (state: { gl: { domElement: HTMLCanvasElement } }) => unknown
	) => select({ gl: { domElement: viewerCanvas } })
}))

/** Any write of a style's cursor: assigned, indexed, or set as a property. */
const CURSOR_WRITE =
	/style(?:\.cursor|\[['"]cursor['"]\])\s*=(?!=)|setProperty\(\s*['"]cursor['"]/

describe('claimCanvasCursor', () => {
	it("keeps another control's cursor when a gizmo lets go of its own", () => {
		const canvas = document.createElement('canvas')
		const releasePicker = claimCanvasCursor(canvas, 'pointer')
		const releaseHandle = claimCanvasCursor(canvas, 'grab')
		expect(canvas.style.cursor).toBe('grab')

		releaseHandle()
		expect(canvas.style.cursor).toBe('pointer')
		releasePicker()
		expect(canvas.style.cursor).toBe('')
	})

	it('shows the latest live claim whatever order they are released in', () => {
		const canvas = document.createElement('canvas')
		const releaseFirst = claimCanvasCursor(canvas, 'pointer')
		const releaseSecond = claimCanvasCursor(canvas, 'grabbing')

		releaseFirst()
		expect(canvas.style.cursor).toBe('grabbing')
		// A release runs once per claim; a second call takes nothing else back.
		releaseFirst()
		expect(canvas.style.cursor).toBe('grabbing')
		releaseSecond()
		expect(canvas.style.cursor).toBe('')
	})

	it('keeps each canvas apart', () => {
		const one = document.createElement('canvas')
		const two = document.createElement('canvas')
		claimCanvasCursor(one, 'pointer')
		const release = claimCanvasCursor(two, 'grab')
		release()
		expect(one.style.cursor).toBe('pointer')
		expect(two.style.cursor).toBe('')
	})
})

describe('useCanvasCursor', () => {
	it('follows its cursor as it changes, and claims nothing for null', () => {
		const handle = renderHook(
			({ cursor }: { cursor: string | null }) => useCanvasCursor(cursor),
			{ initialProps: { cursor: null as string | null } }
		)
		expect(viewerCanvas.style.cursor).toBe('')
		handle.rerender({ cursor: 'grab' })
		expect(viewerCanvas.style.cursor).toBe('grab')
		handle.rerender({ cursor: 'grabbing' })
		expect(viewerCanvas.style.cursor).toBe('grabbing')
		handle.rerender({ cursor: null })
		expect(viewerCanvas.style.cursor).toBe('')
		handle.unmount()
	})

	it("leaves another control's claim when its own ends", () => {
		const picker = renderHook(() => useCanvasCursor('pointer'))
		const handle = renderHook(
			({ cursor }: { cursor: string | null }) => useCanvasCursor(cursor),
			{ initialProps: { cursor: 'grab' as string | null } }
		)
		expect(viewerCanvas.style.cursor).toBe('grab')
		handle.rerender({ cursor: null })
		expect(viewerCanvas.style.cursor).toBe('pointer')
		handle.unmount()
		picker.unmount()
		expect(viewerCanvas.style.cursor).toBe('')
	})
})

describe('the canvas cursor', () => {
	it('is written nowhere in the viewer but by its owner', async () => {
		const { readdirSync, readFileSync } = await import('node:fs')
		const { join, relative } = await import('node:path')
		const root = join(import.meta.dirname, '..')
		const writers = readdirSync(root, { recursive: true, encoding: 'utf8' })
			.filter((path) => /\.tsx?$/.test(path) && !/\.spec\.tsx?$/.test(path))
			.filter((path) =>
				CURSOR_WRITE.test(readFileSync(join(root, path), 'utf8'))
			)
			.map((path) => relative(root, join(root, path)))
		expect(writers).toEqual(['hooks/use-canvas-cursor.ts'])
	})
})
