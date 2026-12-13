// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { Provider, createStore } from 'jotai'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { lightingAtom } from '../../../../../lib/stores/scene-settings-store'
import { useLightingDraft } from './use-lighting-draft'

import type { LightingSettings } from '@vctrl/core'

const withRotation =
	(rotation: number) =>
	(lighting: LightingSettings): LightingSettings => ({
		...lighting,
		environment: { ...lighting.environment!, rotation }
	})

function render() {
	const store = createStore()
	const wrapper = ({ children }: { children: ReactNode }) =>
		createElement(Provider, { store }, children)
	const hook = renderHook(() => useLightingDraft(), { wrapper })
	const scene = () => store.get(lightingAtom).environment?.rotation
	return { ...hook, scene, store }
}

describe('useLightingDraft', () => {
	let frames: Array<FrameRequestCallback>
	const nextFrame = () =>
		act(() => {
			const due = frames
			frames = []
			for (const frame of due) frame(performance.now())
		})

	beforeEach(() => {
		frames = []
		vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
			frames.push(frame)
			return frames.length
		})
		vi.stubGlobal('cancelAnimationFrame', () => {
			frames = []
		})
	})
	afterEach(() => vi.unstubAllGlobals())

	it('brings a drag to the scene on the next frame, with its last edit', () => {
		const { result, scene } = render()
		const before = scene()
		act(() => result.current.preview(withRotation(10)))
		act(() => result.current.preview(withRotation(20)))
		expect(result.current.lighting.environment?.rotation).toBe(20)
		expect(scene()).toBe(before)
		expect(frames).toHaveLength(1)
		nextFrame()
		expect(scene()).toBe(20)
	})

	it('keeps bringing a drag that never pauses, once per frame', () => {
		const { result, scene } = render()
		for (const rotation of [10, 20, 30]) {
			act(() => result.current.preview(withRotation(rotation)))
			nextFrame()
			expect(scene()).toBe(rotation)
		}
	})

	it('brings a click at once, and drops the frame a drag had asked for', () => {
		const { result, scene } = render()
		act(() => result.current.preview(withRotation(10)))
		act(() => result.current.commit(withRotation(40)))
		expect(scene()).toBe(40)
		expect(frames).toHaveLength(0)
	})

	it('keeps an edit made after the frame it wrote, when that write comes back', () => {
		const { result, scene } = render()
		act(() => {
			result.current.preview(withRotation(10))
			// The frame writes 10, and the drag moves on before React has told
			// the panel the lighting changed.
			const due = frames
			frames = []
			for (const frame of due) frame(performance.now())
			result.current.preview(withRotation(20))
		})
		nextFrame()
		expect(scene()).toBe(20)
		expect(result.current.lighting.environment?.rotation).toBe(20)
	})

	it('lets another writer win over the frame a drag holds', () => {
		const { result, scene, store } = render()
		act(() => {
			result.current.preview(withRotation(10))
			// An undo, or a setup picked elsewhere, lands before that frame, and
			// the frame runs before React tells the panel.
			store.set(lightingAtom, withRotation(90)(store.get(lightingAtom)))
			const due = frames
			frames = []
			for (const frame of due) frame(performance.now())
		})
		expect(scene()).toBe(90)
		expect(result.current.lighting.environment?.rotation).toBe(90)
	})

	it("builds a click on another writer's change the panel has not rendered yet", () => {
		const { result, scene, store } = render()
		act(() => {
			const before = store.get(lightingAtom)
			store.set(lightingAtom, {
				...before,
				environment: { ...before.environment!, intensity: 3 }
			})
			result.current.commit(withRotation(40))
		})
		expect(scene()).toBe(40)
		expect(store.get(lightingAtom).environment?.intensity).toBe(3)
	})

	it('drops the edit a drag holds when another writer got there first, as the panel goes', () => {
		const { result, scene, store, unmount } = render()
		act(() => result.current.preview(withRotation(10)))
		// In one commit: the panel goes before it has rendered the change.
		act(() => {
			store.set(lightingAtom, withRotation(90)(store.get(lightingAtom)))
			unmount()
		})
		expect(scene()).toBe(90)
	})

	it('writes the edit a drag holds when the panel goes', () => {
		const { result, scene, unmount } = render()
		act(() => result.current.preview(withRotation(15)))
		unmount()
		expect(scene()).toBe(15)
	})
})
