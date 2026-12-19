// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Slider } from './slider'

afterEach(cleanup)

// jsdom has no layout; Radix measures the thumb.
// jsdom has no pointer capture; Radix takes the pointer on a press.
Element.prototype.setPointerCapture ??= () => undefined
Element.prototype.releasePointerCapture ??= () => undefined
Element.prototype.hasPointerCapture ??= () => false

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

function Harness({ onCommit }: { onCommit: (value: number) => void }) {
	const [value, setValue] = useState(0.5)
	return (
		<Slider
			label="Roughness"
			value={value}
			onValueChange={setValue}
			onValueCommit={onCommit}
			min={0}
			max={1}
			step={0.01}
		/>
	)
}

describe('Slider onValueCommit', () => {
	it('ends each key step on the value it stepped to', () => {
		const onCommit = vi.fn()
		render(<Harness onCommit={onCommit} />)
		const thumb = screen.getByRole('slider', { name: 'Roughness' })

		fireEvent.keyDown(thumb, { key: 'ArrowRight' })
		fireEvent.keyDown(thumb, { key: 'ArrowLeft', shiftKey: true })

		expect(onCommit.mock.calls).toEqual([[0.51], [0.41]])
	})

	it('ends a typed entry on the value entered, and a reverted one on the old', () => {
		const onCommit = vi.fn()
		render(<Harness onCommit={onCommit} />)
		const thumb = screen.getByRole('slider', { name: 'Roughness' })

		fireEvent.keyDown(thumb, { key: 'Enter' })
		const field = screen.getByRole('textbox', { name: 'Roughness value' })
		fireEvent.change(field, { target: { value: '0.25' } })
		fireEvent.keyDown(field, { key: 'Enter' })
		expect(onCommit).toHaveBeenLastCalledWith(0.25)

		fireEvent.keyDown(thumb, { key: 'Enter' })
		const again = screen.getByRole('textbox', { name: 'Roughness value' })
		fireEvent.change(again, { target: { value: '0.9' } })
		fireEvent.keyDown(again, { key: 'Escape' })
		expect(onCommit).toHaveBeenLastCalledWith(0.25)
	})
})

describe('Slider double-click', () => {
	it('opens no entry when the press that began it was made where entry was off', () => {
		function Mixed() {
			const [value, setValue] = useState(0.5)
			const [mixed, setMixed] = useState(true)
			return (
				<Slider
					label="Roughness"
					value={value}
					onValueChange={setValue}
					onValueCommit={() => setMixed(false)}
					editable={!mixed}
					min={0}
					max={1}
					step={0.01}
				/>
			)
		}
		render(<Mixed />)
		const root = screen
			.getByRole('slider', { name: 'Roughness' })
			.closest('[data-slot="slider"]') as Element
		fireEvent.pointerDown(root)
		// The first press commits, which makes the caller allow entry.
		fireEvent.keyDown(screen.getByRole('slider', { name: 'Roughness' }), {
			key: 'ArrowRight'
		})
		fireEvent.pointerDown(root)
		fireEvent.doubleClick(root)
		expect(
			screen.queryByRole('textbox', { name: 'Roughness value' })
		).toBeNull()
	})
})
