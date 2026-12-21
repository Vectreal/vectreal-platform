// @vitest-environment jsdom
/**
 * When the editor view counts as moved off its camera: the camera changing
 * while the author's own input is under way, and nothing else. A moved view
 * has its own lens, eased in from the camera's.
 */
import { act, render } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { EventDispatcher, PerspectiveCamera } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EDITOR_VIEW_FOV } from '../../constants/viewer-defaults'
import {
	enterPreviewModeAtom,
	viewArrivedAtom,
	viewMovedAtom
} from '../../lib/stores/publisher-config-store'
import { lookThroughAtom } from '../../lib/stores/scene-settings-store'
import { EditorViewTracker, easeViewLens } from './publisher-editor-scene'

const three = vi.hoisted(() => ({
	state: null as null | Record<string, unknown>,
	frames: [] as Array<(state: unknown, deltaS: number) => void>
}))

vi.mock('@react-three/fiber', () => ({
	useThree: (select: (state: unknown) => unknown) => select(three.state),
	useFrame: (callback: (state: unknown, deltaS: number) => void) => {
		three.frames = [callback]
	}
}))
vi.mock('@react-three/drei', () => ({
	GizmoHelper: () => null,
	GizmoViewcube: () => null,
	TransformControls: () => null
}))

let reducedMotion = false
let camera: PerspectiveCamera
let controls: EventDispatcher<{ change: object }>
let canvas: HTMLCanvasElement
let viewerRoot: HTMLDivElement

beforeEach(() => {
	reducedMotion = false
	window.matchMedia = ((query: string) => ({
		matches: reducedMotion && query.includes('reduce')
	})) as unknown as typeof window.matchMedia
	camera = new PerspectiveCamera(50, 16 / 9)
	controls = new EventDispatcher()
	document.body.innerHTML = ''
	viewerRoot = document.createElement('div')
	canvas = document.createElement('canvas')
	viewerRoot.append(canvas)
	document.body.append(viewerRoot)
	three.state = {
		camera,
		controls,
		gl: { domElement: canvas },
		invalidate: () => undefined
	}
})

const mount = () => {
	const store = createStore()
	render(
		<Provider store={store}>
			<EditorViewTracker />
		</Provider>
	)
	return store
}

const change = () => act(() => controls.dispatchEvent({ type: 'change' }))

describe('EditorViewTracker', () => {
	it('counts a drag that turns the camera', () => {
		const store = mount()
		canvas.dispatchEvent(new Event('pointerdown'))
		change()
		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('ignores a press that turns nothing, and the damping after it', () => {
		const store = mount()
		canvas.dispatchEvent(new Event('pointerdown'))
		window.dispatchEvent(new Event('pointerup'))
		change()
		expect(store.get(viewMovedAtom)).toBe(false)
	})

	it('ignores a camera change with no input under way, such as a flight', () => {
		const store = mount()
		change()
		expect(store.get(viewMovedAtom)).toBe(false)
	})

	const keyOn = (target: EventTarget) =>
		target.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
		)

	it('counts a key on the viewer moving the view', () => {
		const store = mount()
		keyOn(viewerRoot)
		change()
		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('ignores a key aimed elsewhere, such as Enter on a sidebar button', () => {
		const store = mount()
		const button = document.createElement('button')
		document.body.append(button)
		keyOn(button)
		change()
		expect(store.get(viewMovedAtom)).toBe(false)
	})

	it('does not count the flight to a camera a key sent the view to', () => {
		const store = mount()
		keyOn(viewerRoot)
		// Home: the viewer arrives at the opening camera, then flies there.
		act(() => store.set(viewArrivedAtom, 'default'))
		change()
		expect(store.get(viewMovedAtom)).toBe(false)
	})

	it('counts the flight of a double-click focus', () => {
		const store = mount()
		canvas.dispatchEvent(new Event('dblclick'))
		change()
		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('counts a focus applied at once, under reduced motion', () => {
		const store = mount()
		// The viewer moves the camera inside its own dblclick listener.
		canvas.addEventListener('dblclick', () => change())
		canvas.dispatchEvent(new Event('dblclick'))
		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('does not count a double-click that sent the view home, whichever listener runs first', () => {
		// The viewer's listener, registered before the tracker's.
		let store: ReturnType<typeof mount> | null = null
		canvas.addEventListener('dblclick', () =>
			store?.set(viewArrivedAtom, 'default')
		)
		store = mount()
		canvas.dispatchEvent(new Event('dblclick'))
		change()
		expect(store.get(viewMovedAtom)).toBe(false)
	})

	it('counts the flight of a double-tap focus', () => {
		const store = mount()
		const touchUp = () =>
			canvas.dispatchEvent(
				Object.assign(new Event('pointerup', { bubbles: true }), {
					pointerType: 'touch'
				})
			)
		touchUp()
		touchUp()
		change()
		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('ignores a key pressed on the page itself', () => {
		const store = mount()
		keyOn(document.body)
		change()
		expect(store.get(viewMovedAtom)).toBe(false)
	})

	/** Draws `count` frames `deltaS` apart. */
	const frames = (count: number, deltaS = 1 / 60) => {
		for (let i = 0; i < count; i++) three.frames[0]?.({}, deltaS)
	}

	it("eases a moved view from the camera's lens to its own", () => {
		const store = mount()
		frames(5)
		// On the camera, the lens is the camera's.
		expect(camera.fov).toBe(50)

		act(() => store.set(viewMovedAtom, true))
		frames(1)
		expect(camera.fov).toBeGreaterThan(50)
		expect(camera.fov).toBeLessThan(EDITOR_VIEW_FOV)
		frames(60)
		expect(camera.fov).toBe(EDITOR_VIEW_FOV)
	})

	it('cuts to the lens under reduced motion', () => {
		reducedMotion = true
		const store = mount()
		act(() => store.set(viewMovedAtom, true))
		frames(1)
		expect(camera.fov).toBe(EDITOR_VIEW_FOV)
	})

	it('leaves the camera its lens while looking through it', () => {
		const store = mount()
		act(() => {
			store.set(lookThroughAtom, {
				cameraId: 'side',
				before: { cameraId: 'side', name: 'Side' },
				returnView: null,
				returnViewCameraId: 'default',
				returnViewMoved: false
			})
			store.set(viewMovedAtom, true)
		})
		frames(60)
		change()
		expect(camera.fov).toBe(50)
	})

	it('lets a camera looked through keep its lens after your view had its own', () => {
		const store = mount()
		act(() => store.set(viewMovedAtom, true))
		frames(60)
		expect(camera.fov).toBe(EDITOR_VIEW_FOV)
		// Look through, the flight there writing the camera's lens, and an
		// orbit before any arrival ends the move.
		act(() =>
			store.set(lookThroughAtom, {
				cameraId: 'side',
				before: { cameraId: 'side', name: 'Side' },
				returnView: null,
				returnViewCameraId: 'default',
				returnViewMoved: true
			})
		)
		camera.fov = 50
		change()
		expect(camera.fov).toBe(50)
	})

	it('leaves each camera its lens in Preview', () => {
		const store = mount()
		act(() => {
			store.set(enterPreviewModeAtom)
			store.set(viewMovedAtom, true)
		})
		frames(60)
		expect(camera.fov).toBe(50)
	})

	it('keeps its own lens over one the viewer writes while it is moved', () => {
		const store = mount()
		act(() => store.set(viewMovedAtom, true))
		frames(60)
		// A camera's new Field of view, applied by the viewer where the view is.
		camera.fov = 30
		frames(1)
		expect(camera.fov).toBe(EDITOR_VIEW_FOV)
	})

	it('keeps its own lens through a flight that carries another', () => {
		const store = mount()
		act(() => store.set(viewMovedAtom, true))
		frames(3)
		const easing = camera.fov
		// A double-click focus flight writes the lens it set off with, then
		// updates the controls, after this frame's ease.
		camera.fov = 50
		change()
		expect(camera.fov).toBe(easing)
	})

	it('lets go of the lens on arriving at a camera', () => {
		const store = mount()
		act(() => store.set(viewMovedAtom, true))
		frames(60)
		act(() => store.set(viewArrivedAtom, 'default'))
		// The flight there carries the camera's lens.
		camera.fov = 35
		frames(5)
		expect(camera.fov).toBe(35)
	})

	it('settles on the lens, from either side', () => {
		expect(easeViewLens(EDITOR_VIEW_FOV, 1 / 60)).toBe(EDITOR_VIEW_FOV)
		expect(easeViewLens(30, 10)).toBe(EDITOR_VIEW_FOV)
		expect(easeViewLens(90, 1 / 60)).toBeLessThan(90)
		expect(easeViewLens(90, 1 / 60)).toBeGreaterThan(EDITOR_VIEW_FOV)
	})
})
