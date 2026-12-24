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

function renderPicker(
	variants: readonly string[],
	shown: null | string,
	swatches?: Record<string, string>
) {
	const onSelect = vi.fn()
	const view = render(
		<MaterialVariantPicker
			variants={variants}
			shown={shown}
			swatches={swatches}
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
	const natural = { track }
	vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(
		() => natural.track
	)
	const notify = () => act(() => resized.forEach((callback) => callback()))
	return {
		resizeTo(next: number) {
			width.room = next
			notify()
		},
		trackTo(next: number) {
			natural.track = next
			notify()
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

		const group = screen.getByRole('group', { name: 'Finishes' })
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

	it('takes presses on the control alone, so a drag beside it reaches the scene', () => {
		const { container } = renderPicker(chair, 'Mango Velvet')
		const row = container.firstElementChild as HTMLElement

		expect(row.className).toContain('vv:pointer-events-none')
		expect(screen.getByRole('group', { name: 'Finishes' }).className).toContain(
			'vv:pointer-events-auto'
		)
	})

	it('measures again once a hidden viewer is laid out', () => {
		const layout = stubLayout(0, 0)
		renderPicker(chair, 'Mango Velvet')
		expect(screen.getAllByRole('radio')).toHaveLength(2)

		layout.resizeTo(120)
		layout.trackTo(260)
		expect(screen.queryAllByRole('radio')).toEqual([])
	})

	it('takes a row of no width for no measurement, as a viewer laid out hidden reports', () => {
		stubLayout(0, 200)
		renderPicker(chair, 'Mango Velvet')

		expect(screen.getAllByRole('radio')).toHaveLength(2)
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

		expect(screen.queryAllByRole('radio')).toEqual([])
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

		expect(screen.queryAllByRole('radio')).toEqual([])
		expect(screen.getByRole('button', { name: 'Next finish' })).toBeTruthy()

		layout.resizeTo(400)
		expect(screen.getAllByRole('radio')).toHaveLength(2)
	})
})

describe('the picker’s swatches', () => {
	const swatchOf = (element: HTMLElement) =>
		element.querySelector<HTMLElement>('[aria-hidden="true"]')

	it('leads each segment with its swatch, the name still the segment’s name', () => {
		renderPicker(chair, 'Mango Velvet', {
			'Mango Velvet': 'data:mango',
			'Peacock Velvet': 'data:peacock'
		})

		const peacock = screen.getByRole('radio', { name: 'Peacock Velvet' })
		expect(swatchOf(peacock)?.style.backgroundImage).toBe('url("data:peacock")')
	})

	it('holds a neutral spot for a swatch not drawn yet, and none without swatches', () => {
		renderPicker(chair, 'Mango Velvet', {})
		const spot = swatchOf(screen.getByRole('radio', { name: 'Mango Velvet' }))
		expect(spot).toBeTruthy()
		expect(spot?.style.backgroundImage).toBe('')
	})

	it('shows no swatch when a host gives none', () => {
		renderPicker(chair, 'Mango Velvet')
		expect(
			swatchOf(screen.getByRole('radio', { name: 'Mango Velvet' }))
		).toBeNull()
	})

	it('shows the chosen variant’s swatch beside its name in the stepper, and no other', () => {
		const { container } = renderPicker(five, 'Ash', {
			Ash: 'data:ash',
			Oak: 'data:oak'
		})
		const spots = container.querySelectorAll<HTMLElement>(
			'span[aria-hidden="true"]'
		)
		expect(spots).toHaveLength(1)
		expect(spots[0].style.backgroundImage).toBe('url("data:ash")')
		expect(spots[0].nextElementSibling?.textContent).toBe('Ash')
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
