// @vitest-environment jsdom
/**
 * The view buttons press the viewer's own keys, each with a name a screen
 * reader reads, and draw only the groups the camera in view allows.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import ViewControls, { COLUMN_PX, TWO_COLUMNS_PX } from './view-controls'

const ALL = { zoom: true, rotate: true, home: true }

describe('ViewControls', () => {
	it('draws zoom, then turn, then reset, top to bottom, as one named group', () => {
		render(<ViewControls keys={ALL} onPress={vi.fn()} stage={null} />)
		expect(screen.getByRole('group', { name: 'Zoom and turn' })).toBeTruthy()
		expect(
			screen.getAllByRole('button').map((button) => button.ariaLabel)
		).toEqual([
			'Zoom in',
			'Zoom out',
			'Turn up',
			'Turn left',
			'Turn right',
			'Turn down',
			'Reset view'
		])
	})

	it('presses the key the viewer answers for each button', () => {
		const onPress = vi.fn()
		render(<ViewControls keys={ALL} onPress={onPress} stage={null} />)
		for (const name of [
			'Zoom in',
			'Zoom out',
			'Turn up',
			'Turn left',
			'Turn right',
			'Turn down',
			'Reset view'
		]) {
			fireEvent.click(screen.getByRole('button', { name }))
		}
		expect(onPress.mock.calls.map(([key]) => key)).toEqual([
			'+',
			'-',
			'ArrowUp',
			'ArrowLeft',
			'ArrowRight',
			'ArrowDown',
			'Home'
		])
	})

	it('leaves out what the camera does not allow', () => {
		render(
			<ViewControls
				keys={{ zoom: false, rotate: true, home: false }}
				onPress={vi.fn()}
				stage={null}
			/>
		)
		expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull()
		expect(screen.queryByRole('button', { name: 'Reset view' })).toBeNull()
		expect(screen.getByRole('button', { name: 'Turn left' })).toBeTruthy()
	})

	it('draws nothing when the camera allows neither zoom nor turning', () => {
		const { container } = render(
			<ViewControls
				keys={{ zoom: false, rotate: false, home: true }}
				onPress={vi.fn()}
				stage={null}
			/>
		)
		expect(container.firstChild).toBeNull()
	})

	it('takes one column where the stage has room, two where it is short, and 24px buttons where it is shorter', () => {
		let remeasure: () => void = () => undefined
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: () => void) {
					remeasure = callback
				}
				observe() {}
				disconnect() {}
			}
		)
		const stage = document.createElement('div')
		let height = 480
		Object.defineProperty(stage, 'clientHeight', { get: () => height })
		try {
			render(<ViewControls keys={ALL} onPress={vi.fn()} stage={stage} />)
			const group = screen.getByRole('group', { name: 'Zoom and turn' })
			const reset = screen.getByRole('button', { name: 'Reset view' })
			expect(group.className).toContain('vv:flex-col')

			// The stack's two margins come off the stage's height.
			height = COLUMN_PX + 15
			act(remeasure)
			expect(group.className).toContain('vv:grid')
			expect(reset.className).toContain('vv:h-7')

			height = TWO_COLUMNS_PX + 15
			act(remeasure)
			expect(reset.className).toContain('vv:h-6')

			// The same element throughout, so a focused button keeps its focus.
			expect(screen.getByRole('button', { name: 'Reset view' })).toBe(reset)

			height = COLUMN_PX + 16
			act(remeasure)
			expect(group.className).toContain('vv:flex-col')
		} finally {
			vi.unstubAllGlobals()
		}
	})
})
