// @vitest-environment jsdom
/**
 * The first-time hint appears once the scene is ready, worded for the
 * visitor's input, and goes for good on their first move and not before. Its
 * hand plays once, a moment later, where the scene can turn.
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEMO_DELAY_MS } from '../components/interaction-demo-timeline'
import { useInteractionHint } from './use-interaction-hint'

let container: HTMLDivElement
let coarse: boolean

beforeEach(() => {
	vi.useFakeTimers()
	coarse = false
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches: coarse && query === '(pointer: coarse)'
	}))
	container = document.createElement('div')
	container.tabIndex = 0
	document.body.replaceChildren(container)
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

const mount = (
	props: { enabled?: boolean; ready?: boolean; demo?: boolean } = {}
) =>
	renderHook(
		({ enabled, ready, demo }) =>
			useInteractionHint({ enabled, ready, container, demo }),
		{ initialProps: { enabled: true, ready: true, demo: true, ...props } }
	)

describe('useInteractionHint', () => {
	it('waits for the scene to be ready', () => {
		const { result, rerender } = mount({ ready: false })
		expect(result.current.visible).toBe(false)
		rerender({ enabled: true, ready: true, demo: true })
		expect(result.current.visible).toBe(true)
	})

	it('words it for a mouse, or for touch on a coarse pointer', () => {
		expect(mount().result.current.input).toBe('mouse')
		coarse = true
		expect(mount().result.current.input).toBe('touch')
	})

	it('words it for keys once the viewer is reached from the keyboard', () => {
		const { result } = mount()
		vi.spyOn(container, 'matches').mockReturnValue(true)
		act(() => container.dispatchEvent(new FocusEvent('focus')))
		expect(result.current.input).toBe('keys')
	})

	it.each([
		['a press', () => new MouseEvent('pointerdown')],
		['a scroll', () => new WheelEvent('wheel')],
		['a key', () => new KeyboardEvent('keydown', { key: 'ArrowLeft' })]
	])('goes for good on %s', (_, event) => {
		const { result, rerender } = mount()
		act(() => container.dispatchEvent(event()))
		expect(result.current.visible).toBe(false)
		rerender({ enabled: true, ready: true, demo: true })
		expect(result.current.visible).toBe(false)
	})

	it('stays until the visitor moves, however long that takes', () => {
		const { result } = mount()
		act(() => vi.advanceTimersByTime(10 * 60 * 1000))
		expect(result.current.visible).toBe(true)
	})

	it('shows once per page view, even when turned off and on again', () => {
		const { result, rerender } = mount()
		rerender({ enabled: false, ready: true, demo: true })
		expect(result.current.visible).toBe(false)
		rerender({ enabled: true, ready: true, demo: true })
		expect(result.current.visible).toBe(false)
	})

	it('never shows where it is off', () => {
		expect(mount({ enabled: false }).result.current.visible).toBe(false)
	})

	describe('the hand', () => {
		it('plays once the visitor has done nothing for a moment, until the frame loop ends it', () => {
			const { result } = mount()
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS - 1))
			expect(result.current.demo.playing).toBe(false)
			act(() => vi.advanceTimersByTime(1))
			expect(result.current.demo.playing).toBe(true)
			expect(result.current.demo.live.current).toBe(true)
			// No clock of its own: frames that come late keep it playing.
			act(() => vi.advanceTimersByTime(60_000))
			expect(result.current.demo.playing).toBe(true)
			act(() => result.current.demo.end())
			expect(result.current.demo.playing).toBe(false)
			expect(result.current.demo.live.current).toBe(false)
			// Once: the line stays, the hand does not come back.
			act(() => vi.advanceTimersByTime(60_000))
			expect(result.current.visible).toBe(true)
			expect(result.current.demo.playing).toBe(false)
		})

		it('stops in the event of the first press, before a render', () => {
			const { result } = mount()
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			const live = result.current.demo.live
			let liveInTheEvent: boolean | null = null
			// On the canvas inside, not bubbling: only a capture listener on the
			// container hears it before the controls on the canvas do.
			const canvas = container.appendChild(document.createElement('canvas'))
			act(() => {
				canvas.dispatchEvent(new MouseEvent('pointerdown'))
				// Read by the frame loop, which may run before React renders.
				liveInTheEvent = live.current
			})
			expect(liveInTheEvent).toBe(false)
			expect(result.current.demo.visitorActed.current).toBe(true)
			expect(result.current.demo.playing).toBe(false)
		})

		it('never plays before the visitor has had a moment, if they act first', () => {
			const { result } = mount()
			act(() => container.dispatchEvent(new WheelEvent('wheel')))
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS * 10))
			expect(result.current.demo.playing).toBe(false)
		})

		it('not where the scene cannot turn, or turns by itself', () => {
			const { result } = mount({ demo: false })
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			expect(result.current.visible).toBe(true)
			expect(result.current.demo.playing).toBe(false)
		})

		it('not for a visitor who reached the viewer from the keyboard', () => {
			const { result } = mount()
			vi.spyOn(container, 'matches').mockReturnValue(true)
			act(() => container.dispatchEvent(new FocusEvent('focus')))
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			expect(result.current.demo.playing).toBe(false)
		})

		it('not where hints are off', () => {
			const { result } = mount({ enabled: false })
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			expect(result.current.demo.playing).toBe(false)
		})

		it('plays out once started, though a keyboard arrival or the host would stop the next one', () => {
			const { result, rerender } = mount()
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			vi.spyOn(container, 'matches').mockReturnValue(true)
			act(() => container.dispatchEvent(new FocusEvent('focus')))
			rerender({ enabled: true, ready: true, demo: false })
			expect(result.current.demo.playing).toBe(true)
			expect(result.current.demo.live.current).toBe(true)
		})

		it('ends once the scene stops being ready, its framing owning the camera', () => {
			const { result, rerender } = mount()
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			rerender({ enabled: true, ready: false, demo: true })
			expect(result.current.demo.visitorActed.current).toBe(false)
			expect(result.current.demo.playing).toBe(false)
			expect(result.current.demo.live.current).toBe(false)
		})
	})

	describe("in an authoring preview ('whileEnabled')", () => {
		const preview = () =>
			renderHook(
				({ enabled }) =>
					useInteractionHint({
						enabled,
						ready: true,
						container,
						demo: true,
						mode: 'whileEnabled'
					}),
				{ initialProps: { enabled: true } }
			)

		it('stays through a press, and the press still stops the hand', () => {
			const { result } = preview()
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			expect(result.current.demo.playing).toBe(true)
			act(() => container.dispatchEvent(new MouseEvent('pointerdown')))
			expect(result.current.visible).toBe(true)
			expect(result.current.demo.playing).toBe(false)
			expect(result.current.demo.visitorActed.current).toBe(true)
		})

		it('shows again, hand and all, once turned off and on after a press', () => {
			const { result, rerender } = preview()
			act(() => container.dispatchEvent(new MouseEvent('pointerdown')))
			rerender({ enabled: false })
			expect(result.current.visible).toBe(false)
			rerender({ enabled: true })
			expect(result.current.visible).toBe(true)
			expect(result.current.demo.visitorActed.current).toBe(false)
			act(() => vi.advanceTimersByTime(DEMO_DELAY_MS))
			expect(result.current.demo.playing).toBe(true)
		})
	})
})
