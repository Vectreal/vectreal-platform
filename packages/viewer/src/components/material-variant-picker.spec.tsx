// @vitest-environment jsdom
/**
 * The material variant picker, read through its accessible names: a track of
 * segments while the variants fit one, the camera switcher's stepper when
 * they do not.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import MaterialVariantPicker, { fitsTrack } from './material-variant-picker'

const chair = ['Mango Velvet', 'Peacock Velvet']
const five = ['Oak', 'Walnut', 'Ash', 'Black', 'White']

function renderPicker(variants: readonly string[], shown: null | string) {
	const onSelect = vi.fn()
	const view = render(
		<MaterialVariantPicker
			variants={variants}
			shown={shown}
			onSelect={onSelect}
		/>
	)
	return { ...view, onSelect }
}

/** A layout in which the row is `room` wide and the track `track` wide. */
function stubLayout(room: number, track: number) {
	const resized: (() => void)[] = []
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				resized.push(callback)
			}
			observe() {}
			disconnect() {}
		}
	)
	const width = { room }
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
		() => width.room
	)
	vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(
		() => track
	)
	return {
		resizeTo(next: number) {
			width.room = next
			act(() => resized.forEach((callback) => callback()))
		}
	}
}

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('the material variant picker', () => {
	it('shows a segment per variant, the one on show checked', () => {
		renderPicker(chair, 'Peacock Velvet')

		const group = screen.getByRole('radiogroup', { name: 'Finishes' })
		const segments = screen.getAllByRole('radio')
		expect(group).toBeTruthy()
		expect(segments.map((segment) => segment.textContent)).toEqual(chair)
		expect(
			screen
				.getByRole('radio', { name: 'Peacock Velvet' })
				.getAttribute('data-state')
		).toBe('on')
		expect(
			screen
				.getByRole('radio', { name: 'Mango Velvet' })
				.getAttribute('aria-checked')
		).toBe('false')
	})

	it('chooses a variant with a press', () => {
		const { onSelect } = renderPicker(chair, 'Mango Velvet')

		fireEvent.click(screen.getByRole('radio', { name: 'Peacock Velvet' }))

		expect(onSelect).toHaveBeenCalledExactlyOnceWith('Peacock Velvet')
	})

	it('fills nothing while the model shows its own materials, and is still reachable', () => {
		renderPicker(chair, null)

		const segments = screen.getAllByRole('radio')
		expect(
			segments.every((segment) => segment.dataset['state'] === 'off')
		).toBe(true)
		expect(segments.map((segment) => segment.tabIndex)).toEqual([0, -1])
	})

	it('moves between segments with the arrow keys, wrapping', () => {
		renderPicker(chair, 'Mango Velvet')
		const [mango, peacock] = screen.getAllByRole('radio')
		mango.focus()

		fireEvent.keyDown(mango, { key: 'ArrowRight' })
		expect(document.activeElement).toBe(peacock)
		fireEvent.keyDown(peacock, { key: 'ArrowRight' })
		expect(document.activeElement).toBe(mango)
	})

	it('steps through more variants than a track holds, with a list', () => {
		const { onSelect } = renderPicker(five, 'Ash')

		expect(screen.queryByRole('radiogroup')).toBeNull()
		expect(screen.getByRole('group', { name: 'Finishes' })).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Next finish' }))
		expect(onSelect).toHaveBeenCalledWith('Black')
		expect(
			screen.getByRole('button', { name: 'Finish: Ash. Choose a finish' })
		).toBeTruthy()
	})

	it('names the model’s own materials in the stepper while no variant is on show', () => {
		renderPicker(five, null)

		expect(
			screen.getByRole('button', { name: 'Finish: Original. Choose a finish' })
		).toBeTruthy()
	})

	it('steps when the names are wider than the row, and goes back to the track once there is room', () => {
		const layout = stubLayout(120, 260)
		renderPicker(chair, 'Mango Velvet')

		expect(screen.queryByRole('radiogroup')).toBeNull()
		expect(screen.getByRole('button', { name: 'Next finish' })).toBeTruthy()

		layout.resizeTo(400)
		expect(screen.getByRole('radiogroup', { name: 'Finishes' })).toBeTruthy()
	})
})

describe('fitsTrack', () => {
	it('takes three variants at most, and only as wide as the row', () => {
		expect(fitsTrack(3, 200, 300)).toBe(true)
		expect(fitsTrack(4, 200, 300)).toBe(false)
		expect(fitsTrack(2, 301, 300)).toBe(false)
	})

	it('goes by the count alone before anything is measured', () => {
		expect(fitsTrack(3, null, 300)).toBe(true)
		expect(fitsTrack(3, 200, null)).toBe(true)
	})
})
