// @vitest-environment jsdom
/**
 * The material under the pointer while the Materials tool is open: looked up
 * once a frame, reported only when it changes, kept through a plain press,
 * cleared by a drag that orbits the view, and looked up again when asked.
 */
import { describe, expect, it, vi } from 'vitest'

import { trackMaterialHover } from './material-hover'

function setUp(placeAt: (x: number, y: number) => number | null) {
	const canvas = document.createElement('canvas')
	const frames: Array<(() => void) | null> = []
	const onChange = vi.fn()
	const lookUp = vi.fn(placeAt)
	const cancel = vi.fn((frame: number) => {
		frames[frame - 1] = null
	})
	const hover = trackMaterialHover(canvas, {
		placeAt: lookUp,
		onChange,
		schedule: (run) => frames.push(run),
		cancel
	})
	const pointer = (type: string, x: number, init: PointerEventInit = {}) =>
		canvas.dispatchEvent(
			new PointerEvent(type, {
				clientX: x,
				clientY: 0,
				pointerType: 'mouse',
				...init
			})
		)
	const move = (x: number, init: PointerEventInit = {}) =>
		pointer('pointermove', x, init)
	/** The frames asked for and not cancelled. */
	const live = () => frames.filter(Boolean)
	const flush = () => frames.splice(0).forEach((run) => run?.())
	return { canvas, live, cancel, onChange, lookUp, hover, pointer, move, flush }
}

/** Place 0 left of x = 100, place 1 from there on. */
const twoParts = (x: number) => (x < 100 ? 0 : 1)

describe('trackMaterialHover', () => {
	it('looks up once a frame, at the last point the pointer reached', () => {
		const { live, lookUp, onChange, move, flush } = setUp(twoParts)
		move(10)
		move(20)
		move(150)
		// One frame asked for, however many moves arrive before it.
		expect(live()).toHaveLength(1)
		flush()
		expect(lookUp).toHaveBeenCalledTimes(1)
		expect(lookUp).toHaveBeenCalledWith(150, 0)
		expect(onChange.mock.calls).toEqual([[1]])
	})

	it('reports a material once, however long the pointer stays on it', () => {
		const { onChange, move, flush } = setUp(twoParts)
		for (const x of [10, 20, 30, 150, 160]) {
			move(x)
			flush()
		}
		expect(onChange.mock.calls).toEqual([[0], [1]])
	})

	it('clears when the pointer leaves the canvas', () => {
		const { canvas, onChange, move, flush } = setUp(twoParts)
		move(10)
		flush()
		canvas.dispatchEvent(new PointerEvent('pointerleave'))
		expect(onChange.mock.calls).toEqual([[0], [null]])
	})

	it('keeps the glow through a plain press, so a click does not flicker', () => {
		const { onChange, pointer, move, flush } = setUp(twoParts)
		move(10)
		flush()
		pointer('pointerdown', 10, { buttons: 1 })
		window.dispatchEvent(new PointerEvent('pointerup'))
		flush()
		expect(onChange.mock.calls).toEqual([[0]])
	})

	it('shows nothing while a drag orbits the view, and comes back on the next plain move', () => {
		const { lookUp, onChange, pointer, move, flush } = setUp(twoParts)
		move(10)
		flush()
		pointer('pointerdown', 10, { buttons: 1 })
		move(150, { buttons: 1 })
		flush()
		expect(onChange.mock.calls).toEqual([[0], [null]])
		expect(lookUp).toHaveBeenCalledTimes(1)
		move(150)
		flush()
		expect(onChange.mock.calls).toEqual([[0], [null], [1]])
	})

	it('cancels a lookup a press arrives before', () => {
		const { live, cancel, lookUp, pointer, move, flush } = setUp(twoParts)
		move(10)
		pointer('pointerdown', 10, { buttons: 1 })
		expect(cancel).toHaveBeenCalledWith(1)
		expect(live()).toHaveLength(0)
		flush()
		expect(lookUp).not.toHaveBeenCalled()
	})

	it('ignores a finger, which has no hover', () => {
		const { lookUp, move, flush } = setUp(twoParts)
		move(10, { pointerType: 'touch' })
		flush()
		expect(lookUp).not.toHaveBeenCalled()
	})

	it('looks again where the pointer rests when asked, as after a zoom', () => {
		let parts = twoParts
		const { hover, onChange, move, flush } = setUp((x) => parts(x))
		move(10)
		flush()
		// The view zooms under the still pointer: another part is there now.
		parts = () => 1
		hover.refresh()
		flush()
		expect(onChange.mock.calls).toEqual([[0], [1]])
	})

	it('asks nothing on a refresh with the pointer off the canvas', () => {
		const { canvas, hover, live, move, flush } = setUp(twoParts)
		hover.refresh()
		expect(live()).toHaveLength(0)
		move(10)
		flush()
		canvas.dispatchEvent(new PointerEvent('pointerleave'))
		hover.refresh()
		expect(live()).toHaveLength(0)
	})

	it('clears when the view moves during a press, an orbit whose moves the canvas never sees', () => {
		const { hover, live, onChange, pointer, move, flush } = setUp(twoParts)
		move(10)
		flush()
		pointer('pointerdown', 10, { buttons: 1 })
		hover.refresh()
		expect(live()).toHaveLength(0)
		expect(onChange.mock.calls).toEqual([[0], [null]])
		window.dispatchEvent(new PointerEvent('pointerup'))
		move(150)
		flush()
		expect(onChange.mock.calls).toEqual([[0], [null], [1]])
	})

	it('clears and stops listening when stopped', () => {
		const { hover, lookUp, onChange, move, flush } = setUp(twoParts)
		move(10)
		flush()
		hover.stop()
		move(150)
		flush()
		expect(onChange.mock.calls).toEqual([[0], [null]])
		expect(lookUp).toHaveBeenCalledTimes(1)
	})
})
