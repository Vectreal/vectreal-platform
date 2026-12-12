// @vitest-environment jsdom
/**
 * A click or tap on a drawn part of the model picks it; a drag, a press
 * that turned the view, a second finger, another button, the second click of
 * a focusing double-click, the background or a hidden part picks nothing.
 */
import { render } from '@testing-library/react'
import {
	BoxGeometry,
	EventDispatcher,
	Group,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera
} from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PICK_SLOP_PX } from './pick'
import ScenePick from './scene-pick'

const state = vi.hoisted(() => ({
	canvas: null as unknown as HTMLCanvasElement,
	camera: null as unknown,
	frame: () => {},
	invalidate: () => {},
	controls: null as unknown
}))

vi.mock('@react-three/fiber', () => ({
	useThree: (select: (value: unknown) => unknown) =>
		select({
			gl: { domElement: state.canvas },
			camera: state.camera,
			invalidate: state.invalidate,
			controls: state.controls
		}),
	// The latest render's subscriber, as r3f keeps it.
	useFrame: (callback: () => void) => {
		state.frame = callback
	}
}))

const SIZE = 200

/** A root holding a named part in front of another, both on the view axis. */
const model = () => {
	const root = new Group()
	root.name = 'Scene'
	const body = new Group()
	body.name = 'Body'
	const front = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())
	front.name = 'Door'
	front.position.z = 1
	const back = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())
	back.name = 'Seat'
	body.add(front)
	root.add(body, back)
	// The viewer's own centering and normalization groups sit above the root,
	// and are no part of the path.
	const centering = new Group()
	centering.name = 'Center'
	centering.add(root)
	centering.position.x = 10
	centering.updateMatrixWorld(true)
	return { root, front }
}

beforeEach(() => {
	state.canvas = document.createElement('canvas')
	state.canvas.getBoundingClientRect = () =>
		({ left: 0, top: 0, width: SIZE, height: SIZE }) as DOMRect
	document.body.replaceChildren(state.canvas)
	const camera = new PerspectiveCamera(50, 1, 0.1, 100)
	camera.position.set(10, 0, 5)
	camera.lookAt(10, 0, 0)
	camera.updateMatrixWorld()
	state.camera = camera
	state.frame = () => {}
	state.invalidate = vi.fn()
	state.controls = new EventDispatcher()
})

const mount = (root = model().root, doubleClickFocuses = false) => {
	const onPick = vi.fn()
	render(
		<ScenePick
			model={root}
			onPick={onPick}
			doubleClickFocuses={doubleClickFocuses}
		/>
	)
	return onPick
}

/** The controls turned the camera, as a drag or auto-rotate does. */
const turn = () =>
	(state.controls as EventDispatcher<{ change: object }>).dispatchEvent({
		type: 'change'
	})

const CENTER = { x: SIZE / 2, y: SIZE / 2 }
const CORNER = { x: 5, y: 5 }

const pointer = (
	type: 'pointerdown' | 'pointermove' | 'pointerup',
	at: { x: number; y: number },
	{
		pointerType = 'mouse',
		pointerId = 1,
		button = 0,
		timeStamp = 0,
		detail = 1
	}: {
		pointerType?: string
		pointerId?: number
		button?: number
		timeStamp?: number
		/** The system's click count, carried by the `click` after a release. */
		detail?: number
	} = {}
) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		clientX: at.x,
		clientY: at.y,
		button
	})
	Object.defineProperty(event, 'pointerType', { value: pointerType })
	Object.defineProperty(event, 'pointerId', { value: pointerId })
	Object.defineProperty(event, 'timeStamp', { value: timeStamp })
	state.canvas.dispatchEvent(event)
	// A browser follows a mouse or pen release with `click`; a finger's is
	// not relied on.
	if (type === 'pointerup' && pointerType !== 'touch' && button === 0)
		state.canvas.dispatchEvent(
			new MouseEvent('click', {
				bubbles: true,
				clientX: at.x,
				clientY: at.y,
				detail
			})
		)
}

const click = (
	at = CENTER,
	options?: Parameters<typeof pointer>[2],
	upAt = at
) => {
	pointer('pointerdown', at, options)
	pointer('pointerup', upAt, options)
}

/** Lets the on-demand query load and answer. */
const settle = () => import('./occlusion-raycast').then(() => undefined)

describe('ScenePick', () => {
	it('names the part under a click, its path, and the point in model space', async () => {
		const onPick = mount()
		click()
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
		const event = onPick.mock.calls[0][0]
		expect(event).toMatchObject({
			type: 'node_picked',
			node: 'Door',
			path: ['Scene', 'Body', 'Door']
		})
		// The door's front face, in the root's coordinates, not the world's.
		expect(event.point[0]).toBeCloseTo(0)
		expect(event.point[2]).toBeCloseTo(1.5)
	})

	it('picks nothing on the background', async () => {
		const onPick = mount()
		click(CORNER)
		await settle()
		expect(onPick).not.toHaveBeenCalled()
	})

	it('picks nothing for a drag', async () => {
		const onPick = mount()
		click(CENTER, {}, { x: CENTER.x + PICK_SLOP_PX + 1, y: CENTER.y })
		await settle()
		expect(onPick).not.toHaveBeenCalled()
	})

	it('still picks for a click that jittered', async () => {
		const onPick = mount()
		click(CENTER, {}, { x: CENTER.x + PICK_SLOP_PX, y: CENTER.y })
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
	})

	it('picks nothing for a button other than the main one', async () => {
		const onPick = mount()
		click(CENTER, { button: 2 })
		await settle()
		expect(onPick).not.toHaveBeenCalled()
	})

	it('picks nothing for a two-finger gesture', async () => {
		const onPick = mount()
		const touch = { pointerType: 'touch' }
		pointer('pointerdown', CENTER, { ...touch, pointerId: 1 })
		pointer('pointerdown', CENTER, { ...touch, pointerId: 2 })
		pointer('pointerup', CENTER, { ...touch, pointerId: 2 })
		pointer('pointerup', CENTER, { ...touch, pointerId: 1 })
		await settle()
		expect(onPick).not.toHaveBeenCalled()
	})

	it('holds a finger to a tap: blunter than a mouse, and lifted soon', async () => {
		const onPick = mount()
		const nudged = { x: CENTER.x + PICK_SLOP_PX * 3, y: CENTER.y }
		click(CENTER, { pointerType: 'touch' }, nudged)
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())

		pointer('pointerdown', CENTER, { pointerType: 'touch', timeStamp: 0 })
		pointer('pointerup', CENTER, { pointerType: 'touch', timeStamp: 1000 })
		await settle()
		expect(onPick).toHaveBeenCalledOnce()
	})

	it('passes through a part that is not drawn', async () => {
		const { root, front } = model()
		front.visible = false
		const onPick = mount(root)
		click()
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
		expect(onPick.mock.calls[0][0].node).toBe('Seat')
	})

	it('answers a click before the trees are built without building them then', async () => {
		// Building every tree inside the click is the stall the budgeted build
		// exists to avoid; three's own raycast answers the meshes without one.
		const three = vi.spyOn(Mesh.prototype, 'raycast')
		const onPick = mount()
		click()
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
		expect(three).toHaveBeenCalled()
		three.mockRestore()
	})

	it('picks nothing for a flick that turned the view inside a tap', async () => {
		const onPick = mount()
		const touch = { pointerType: 'touch' }
		const nudged = { x: CENTER.x + 10, y: CENTER.y }
		pointer('pointerdown', CENTER, touch)
		pointer('pointermove', nudged, touch)
		turn()
		pointer('pointerup', nudged, touch)
		await settle()
		expect(onPick).not.toHaveBeenCalled()
	})

	it('still picks while auto-rotate turns the view under a still pointer', async () => {
		const onPick = mount()
		pointer('pointerdown', CENTER)
		turn()
		pointer('pointerup', CENTER)
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
	})

	it('picks once for a mouse double-click that focuses, however slow the system counts it', async () => {
		const onPick = mount(model().root, true)
		click(CENTER, { timeStamp: 0 })
		click(CENTER, { timeStamp: 400, detail: 2 })
		await settle()
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
		// A third click starts over.
		click(CENTER, { timeStamp: 600 })
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledTimes(2))
	})

	it('picks both of two quick clicks the system does not count as a double-click', async () => {
		const onPick = mount(model().root, true)
		click(CENTER, { timeStamp: 0 })
		click(CENTER, { timeStamp: 150 })
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledTimes(2))
	})

	it('picks once for a double-tap that focuses the view', async () => {
		const onPick = mount(model().root, true)
		const touch = { pointerType: 'touch' }
		click(CENTER, { ...touch, timeStamp: 0 })
		click(CENTER, { ...touch, timeStamp: 150 })
		await settle()
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
	})

	it('picks each click of a double-click where it does not focus', async () => {
		const onPick = mount(model().root, false)
		click(CENTER, { timeStamp: 0 })
		click(CENTER, { timeStamp: 150, detail: 2 })
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledTimes(2))
	})

	it('drops a pick still waiting on the query once picking stops', async () => {
		const root = model().root
		const onPick = vi.fn()
		const view = render(
			<ScenePick model={root} onPick={onPick} doubleClickFocuses={false} />
		)
		click()
		view.unmount()
		await settle()
		await settle()
		expect(onPick).not.toHaveBeenCalled()
	})

	it('drops a pick still waiting on the query once the model is swapped', async () => {
		const onPick = vi.fn()
		const view = render(
			<ScenePick
				model={model().root}
				onPick={onPick}
				doubleClickFocuses={false}
			/>
		)
		click()
		view.rerender(
			<ScenePick
				model={model().root}
				onPick={onPick}
				doubleClickFocuses={false}
			/>
		)
		await settle()
		await settle()
		expect(onPick).not.toHaveBeenCalled()
		// The model now shown picks as before.
		click()
		await vi.waitFor(() => expect(onPick).toHaveBeenCalledOnce())
	})

	it('keeps a press across a host re-render, and reports to the latest handler', async () => {
		const root = model().root
		const first = vi.fn()
		const second = vi.fn()
		const view = render(
			<ScenePick model={root} onPick={first} doubleClickFocuses={false} />
		)
		const touch = { pointerType: 'touch' }
		pointer('pointerdown', CENTER, { ...touch, pointerId: 1 })
		pointer('pointerdown', CENTER, { ...touch, pointerId: 2 })
		view.rerender(
			<ScenePick model={root} onPick={second} doubleClickFocuses={false} />
		)
		// Still the same two-finger gesture: lifting it picks nothing.
		pointer('pointerup', CENTER, { ...touch, pointerId: 2 })
		pointer('pointerup', CENTER, { ...touch, pointerId: 1 })
		await settle()
		expect(second).not.toHaveBeenCalled()

		// A press the host re-rendered under still picks, for the latest handler.
		const third = vi.fn()
		pointer('pointerdown', CENTER)
		view.rerender(
			<ScenePick model={root} onPick={third} doubleClickFocuses={false} />
		)
		pointer('pointerup', CENTER)
		await vi.waitFor(() => expect(third).toHaveBeenCalledOnce())
		expect(first).not.toHaveBeenCalled()
		expect(second).not.toHaveBeenCalled()
	})

	it("builds a model's trees once, a frame at a time, asking for frames until done", async () => {
		mount()
		pointer('pointerdown', CENTER)
		await settle()
		vi.mocked(state.invalidate).mockClear()
		const query = await import('./occlusion-raycast')
		const spy = vi
			.spyOn(query, 'buildTrees')
			.mockReturnValueOnce(false)
			.mockReturnValueOnce(true)
		// A build left unfinished asks for the next frame; a finished one asks
		// for none.
		state.frame()
		expect(state.invalidate).toHaveBeenCalledOnce()
		state.frame()
		expect(state.invalidate).toHaveBeenCalledOnce()
		// Later presses and frames walk the model no more.
		pointer('pointerup', CENTER)
		pointer('pointerdown', CENTER)
		state.frame()
		expect(spy).toHaveBeenCalledTimes(2)
		spy.mockRestore()
	})
})
