// @vitest-environment jsdom
/**
 * A switch of material variant fades: the frame on screen is copied before
 * the switch shows, laid over the canvas and faded out. The copy itself is
 * `LastFrameCapture`'s, stood in for here by one that hands a canvas over
 * when the test says the frame was drawn.
 */
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { VariantFadeCapture, type VariantFade } from './variant-fade'

const frames = vi.hoisted(() => ({
	captures: [] as ((frame: HTMLCanvasElement | null) => void)[],
	reduced: false
}))
vi.mock('./last-frame', () => ({
	LastFrameCapture: ({
		onCapture
	}: {
		onCapture: (frame: HTMLCanvasElement | null) => void
	}) => {
		frames.captures.push(onCapture)
		return null
	}
}))
vi.mock('./scene/reduced-motion', () => ({
	prefersReducedMotion: () => frames.reduced
}))

const drawn: [number, HTMLCanvasElement][] = []
const animations: { finish: () => void; onfinish: (() => void) | null }[] = []

beforeEach(() => {
	// jsdom draws nothing and animates nothing: record what would be.
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		function (this: HTMLCanvasElement) {
			const context = {
				globalAlpha: 1,
				drawImage: (source: HTMLCanvasElement) =>
					drawn.push([context.globalAlpha, source])
			}
			return context as unknown as CanvasRenderingContext2D
		} as never
	)
	HTMLCanvasElement.prototype.animate = function () {
		const animation = {
			onfinish: null as (() => void) | null,
			finish: () => animation.onfinish?.()
		}
		animations.push(animation)
		return animation as unknown as Animation
	}
})
afterEach(() => {
	vi.restoreAllMocks()
	frames.captures.length = 0
	frames.reduced = false
	drawn.length = 0
	animations.length = 0
	document.body.replaceChildren()
})

function arrange() {
	const fade: { current: VariantFade | null } = { current: null }
	const viewer = document.createElement('div')
	const scene = document.createElement('canvas')
	const holder = document.createElement('div')
	viewer.append(scene, holder)
	document.body.append(viewer)
	render(<VariantFadeCapture fade={fade} holder={{ current: holder }} />)
	const show = vi.fn()
	const switchTo = () => act(() => fade.current?.(show))
	const copy = () => {
		const frame = document.createElement('canvas')
		act(() => frames.captures.at(-1)?.(frame))
		return frame
	}
	return { viewer, scene, holder, show, switchTo, copy }
}

it('shows the switch once the frame it replaces is laid over the canvas', () => {
	const { holder, show, switchTo, copy } = arrange()
	switchTo()
	expect(show).not.toHaveBeenCalled()

	const frame = copy()
	expect(show).toHaveBeenCalledOnce()
	expect(holder.contains(frame)).toBe(true)

	act(() => animations[0].finish())
	expect(holder.contains(frame)).toBe(false)
})

it('shows the switch at once under reduced motion, with nothing laid over', () => {
	frames.reduced = true
	const { holder, show, switchTo } = arrange()
	switchTo()
	expect(show).toHaveBeenCalledOnce()
	expect(frames.captures).toHaveLength(0)
	expect(holder.childElementCount).toBe(0)
})

it('lets the latest switch take the copy, and drops one taken for an earlier', () => {
	const { show, switchTo } = arrange()
	switchTo()
	const stale = frames.captures.at(-1)
	switchTo()
	act(() => stale?.(document.createElement('canvas')))
	expect(show).not.toHaveBeenCalled()

	act(() => frames.captures.at(-1)?.(document.createElement('canvas')))
	expect(show).toHaveBeenCalledOnce()
})

it('starts a switch made mid-fade from the screen, the fading copy drawn in as it stands', () => {
	const { holder, switchTo, copy } = arrange()
	switchTo()
	const first = copy()
	first.style.opacity = '0.4'

	switchTo()
	const second = copy()
	expect(drawn).toEqual([[0.4, first]])
	expect(holder.contains(first)).toBe(false)
	expect(holder.contains(second)).toBe(true)
})

it('ends the fade for a hand on the scene, and fades on through the picker', () => {
	const { viewer, scene, holder, switchTo, copy } = arrange()
	const picker = document.createElement('button')
	viewer.append(picker)
	switchTo()
	const frame = copy()

	picker.dispatchEvent(new Event('pointerdown', { bubbles: true }))
	expect(holder.contains(frame)).toBe(true)
	scene.dispatchEvent(new Event('pointerdown', { bubbles: true }))
	expect(holder.contains(frame)).toBe(false)
})
