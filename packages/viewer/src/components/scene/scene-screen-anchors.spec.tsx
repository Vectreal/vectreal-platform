// @vitest-environment jsdom
/**
 * A host tracks a node or a model-space point and hears, from the frame
 * loop, where it is in the viewer and whether the model hides it.
 */
import { act, render } from '@testing-library/react'
import { useState } from 'react'
import {
	BoxGeometry,
	Group,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera
} from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { OCCLUSION_INTERVAL_SECONDS } from './hotspot-occlusion'
import * as query from './occlusion-raycast'
import SceneScreenAnchors from './scene-screen-anchors'

import type { ScreenAnchorTracker } from '../../types/viewer-types'

const state = vi.hoisted(() => ({
	frames: [] as ((state: unknown, delta: number) => void)[],
	invalidate: () => {}
}))

vi.mock('@react-three/fiber', () => ({
	useThree: (select: (value: unknown) => unknown) =>
		select({ invalidate: state.invalidate }),
	// The latest render's subscriber, as r3f keeps it.
	useFrame: (callback: (state: unknown, delta: number) => void) => {
		state.frames = [callback]
	}
}))

const SIZE = { width: 200, height: 100 }
const camera = new PerspectiveCamera(50, 2, 0.1, 100)
camera.position.set(0, 0, 10)
camera.lookAt(0, 0, 0)

/**
 * A model placed off the origin, so model space and world space differ: a
 * named part at its origin and, between it and the camera, a panel.
 */
const model = () => {
	const root = new Group()
	root.position.set(-5, 0, 0)
	const part = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())
	part.name = 'Wheel'
	part.position.set(5, 0, 0)
	const panel = new Mesh(new BoxGeometry(1, 1, 0.1), new MeshBasicMaterial())
	panel.name = 'Panel'
	panel.position.set(5, 0, 3)
	root.add(part, panel)
	root.updateMatrixWorld(true)
	return { root, part, panel }
}

const frame = (delta = 0) => {
	for (const callback of state.frames) callback({ camera, size: SIZE }, delta)
}

const mount = (root: Group) => {
	let tracker: null | ScreenAnchorTracker = null
	const onTrackerReady = vi.fn((next: null | ScreenAnchorTracker) => {
		tracker = next
	})
	const view = render(
		<SceneScreenAnchors model={root} onTrackerReady={onTrackerReady} />
	)
	return { tracker: () => tracker as unknown as ScreenAnchorTracker, view }
}

/** Lets the on-demand query load, then draws a frame that tests. */
const loaded = async () => {
	await import('./occlusion-raycast')
	await Promise.resolve()
	// The tree build is budgeted by the wall clock, so on a slow runner it can
	// spill into a second frame. A clock held still builds every tree in this one.
	const now = vi.spyOn(performance, 'now').mockReturnValue(0)
	frame()
	now.mockRestore()
}

beforeEach(() => {
	state.frames = []
	state.invalidate = vi.fn()
})
afterEach(() => vi.restoreAllMocks())

describe('SceneScreenAnchors', () => {
	it('places a model-space point in viewer pixels', () => {
		const { root } = model()
		const { tracker } = mount(root)
		const listener = vi.fn()
		// The world origin, at the center of the view.
		tracker().track({ point: [5, 0, 0] }, listener)
		frame()
		expect(listener).toHaveBeenCalledOnce()
		const anchor = listener.mock.calls[0][0]
		expect(anchor.x).toBeCloseTo(100)
		expect(anchor.y).toBeCloseTo(50)
		expect(anchor.onScreen).toBe(true)
	})

	it('places a node at the center of its bounds', () => {
		const { root, part } = model()
		part.position.set(6, 0, 0)
		root.updateMatrixWorld(true)
		const { tracker } = mount(root)
		const listener = vi.fn()
		tracker().track({ node: 'Wheel' }, listener)
		frame()
		expect(listener.mock.calls[0][0].x).toBeGreaterThan(100)
		expect(listener.mock.calls[0][0].y).toBeCloseTo(50)
	})

	it('says null, once, for a node the model does not have', () => {
		const { tracker } = mount(model().root)
		const listener = vi.fn()
		tracker().track({ node: 'Spoiler' }, listener)
		frame()
		frame()
		expect(listener).toHaveBeenCalledExactlyOnceWith(null)
	})

	it('stays quiet while nothing moved, and speaks when it does', () => {
		const { root } = model()
		const { tracker } = mount(root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 0] }, listener)
		frame()
		frame()
		expect(listener).toHaveBeenCalledOnce()
		root.position.x += 1
		frame()
		expect(listener).toHaveBeenCalledTimes(2)
	})

	it('reads the model where it will be drawn, not where the last frame left it', () => {
		const { root } = model()
		const { tracker } = mount(root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 0] }, listener)
		// Moved without updating its matrices, as an animation does mid-frame.
		root.position.x = -4
		frame()
		expect(listener.mock.calls[0][0].x).toBeGreaterThan(100)
	})

	it('is off screen behind the camera', () => {
		const { tracker } = mount(model().root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 20] }, listener)
		frame()
		expect(listener.mock.calls[0][0].onScreen).toBe(false)
	})

	it('hides a point behind a part, once the trees are built', async () => {
		const { tracker } = mount(model().root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 0.5] }, listener)
		await loaded()
		expect(listener.mock.lastCall?.[0].occluded).toBe(true)
	})

	it('does not hide a point behind a part that is not drawn', async () => {
		const { root, panel } = model()
		panel.visible = false
		const { tracker } = mount(root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 0.5] }, listener)
		await loaded()
		expect(listener.mock.lastCall?.[0].occluded).toBe(false)
	})

	it('does not let a node hide itself, but lets another part hide it', async () => {
		const { root, panel } = model()
		const { tracker } = mount(root)
		const listener = vi.fn()
		tracker().track({ node: 'Wheel' }, listener)
		await loaded()
		expect(listener.mock.lastCall?.[0].occluded).toBe(true)

		panel.visible = false
		frame(OCCLUSION_INTERVAL_SECONDS)
		expect(listener.mock.lastCall?.[0].occluded).toBe(false)
	})

	it('tests occlusion at the hotspot cadence, not every frame', async () => {
		const { root, panel } = model()
		panel.visible = false
		const { tracker } = mount(root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 0.5] }, listener)
		await loaded()
		panel.visible = true
		frame(OCCLUSION_INTERVAL_SECONDS / 2)
		expect(listener.mock.lastCall?.[0].occluded).toBe(false)
		frame(OCCLUSION_INTERVAL_SECONDS / 2)
		expect(listener.mock.lastCall?.[0].occluded).toBe(true)
	})

	it('casts nothing until the trees are built, and asks for frames meanwhile', async () => {
		const build = vi.spyOn(query, 'buildTrees').mockReturnValue(false)
		const cast = vi.spyOn(query, 'isRayBlocked')
		const { tracker } = mount(model().root)
		const listener = vi.fn()
		tracker().track({ point: [5, 0, 0.5] }, listener)
		await loaded()
		vi.mocked(state.invalidate).mockClear()
		frame(OCCLUSION_INTERVAL_SECONDS)

		expect(build).toHaveBeenCalled()
		expect(cast).not.toHaveBeenCalled()
		expect(listener.mock.lastCall?.[0].occluded).toBe(false)
		expect(state.invalidate).toHaveBeenCalled()
	})

	it('stops on unsubscribe, and hands null over on teardown', () => {
		const { root } = model()
		const { tracker, view } = mount(root)
		const listener = vi.fn()
		const stop = tracker().track({ point: [5, 0, 0] }, listener)
		stop()
		frame()
		expect(listener).not.toHaveBeenCalled()
		view.unmount()
		expect(tracker()).toBeNull()
	})

	it('keeps its tracks across renders of a host passing an inline callback', () => {
		const { root } = model()
		let renders = 0
		let current: null | ScreenAnchorTracker = null
		let rerender = () => {}
		const Host = () => {
			const [tracker, setTracker] = useState<null | ScreenAnchorTracker>(null)
			const [, setTick] = useState(0)
			renders++
			current = tracker
			rerender = () => setTick((tick) => tick + 1)
			return (
				<SceneScreenAnchors
					model={root}
					// Bounded, so a callback that loops fails here, not out of memory.
					onTrackerReady={(next) => renders < 20 && setTracker(next)}
				/>
			)
		}
		render(<Host />)
		expect(renders).toBeLessThan(5)

		const listener = vi.fn()
		;(current as unknown as ScreenAnchorTracker).track(
			{ point: [5, 0, 0] },
			listener
		)
		act(() => rerender())
		frame()
		expect(listener).toHaveBeenCalledOnce()
		expect(renders).toBeLessThan(6)
	})

	it('starts over on a new model, and says null once the model is gone', async () => {
		const first = model()
		const second = model()
		second.panel.visible = false
		let tracker: null | ScreenAnchorTracker = null
		const onTrackerReady = (next: null | ScreenAnchorTracker) => {
			tracker = next
		}
		const view = render(
			<SceneScreenAnchors model={first.root} onTrackerReady={onTrackerReady} />
		)
		const listener = vi.fn()
		;(tracker as unknown as ScreenAnchorTracker).track(
			{ point: [5, 0, 0.5] },
			listener
		)
		await loaded()
		expect(listener.mock.lastCall?.[0].occluded).toBe(true)

		// The new model's trees are still building: unknown reads as visible.
		const build = vi.spyOn(query, 'buildTrees').mockReturnValue(false)
		view.rerender(
			<SceneScreenAnchors model={second.root} onTrackerReady={onTrackerReady} />
		)
		frame()
		expect(listener.mock.lastCall?.[0].occluded).toBe(false)
		build.mockRestore()

		const heard = listener.mock.calls.length
		view.rerender(
			<SceneScreenAnchors model={null} onTrackerReady={onTrackerReady} />
		)
		frame()
		frame()
		expect(listener).toHaveBeenCalledTimes(heard + 1)
		expect(listener.mock.lastCall?.[0]).toBeNull()
	})

	it("reads a new model's occlusion the frame its trees are built", async () => {
		const first = model()
		first.panel.visible = false
		const second = model()
		let tracker: null | ScreenAnchorTracker = null
		const onTrackerReady = (next: null | ScreenAnchorTracker) => {
			tracker = next
		}
		const view = render(
			<SceneScreenAnchors model={first.root} onTrackerReady={onTrackerReady} />
		)
		const listener = vi.fn()
		;(tracker as unknown as ScreenAnchorTracker).track(
			{ point: [5, 0, 0.5] },
			listener
		)
		await loaded()
		expect(listener.mock.lastCall?.[0].occluded).toBe(false)

		const build = vi.spyOn(query, 'buildTrees').mockReturnValue(false)
		view.rerender(
			<SceneScreenAnchors model={second.root} onTrackerReady={onTrackerReady} />
		)
		frame()
		build.mockRestore()
		frame()
		expect(listener.mock.lastCall?.[0].occluded).toBe(true)
	})

	it("walks a model's trees no more once they are built", async () => {
		const { tracker } = mount(model().root)
		tracker().track({ point: [5, 0, 0] }, vi.fn())
		await loaded()
		const build = vi.spyOn(query, 'buildTrees')
		frame(OCCLUSION_INTERVAL_SECONDS)
		frame(OCCLUSION_INTERVAL_SECONDS)
		expect(build).not.toHaveBeenCalled()
	})

	it('casts nothing for an anchor off screen', async () => {
		const { tracker } = mount(model().root)
		tracker().track({ point: [5, 0, 20] }, vi.fn())
		const cast = vi.spyOn(query, 'isRayBlocked')
		await loaded()
		frame(OCCLUSION_INTERVAL_SECONDS)
		expect(cast).not.toHaveBeenCalled()
	})

	it('updates only what it follows on a frame that casts nothing', async () => {
		const { root, panel } = model()
		const { tracker } = mount(root)
		tracker().track({ point: [5, 0, 0] }, vi.fn())
		await loaded()
		const before = panel.matrixWorld.clone()
		panel.position.x += 1
		frame(0)
		expect(panel.matrixWorld.equals(before)).toBe(true)
		// A pass that casts reads the whole model as drawn.
		frame(OCCLUSION_INTERVAL_SECONDS)
		expect(panel.matrixWorld.equals(before)).toBe(false)
	})
})
