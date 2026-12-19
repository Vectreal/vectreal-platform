// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Slider } from './slider'

afterEach(cleanup)

// jsdom has no layout; Radix measures the thumb.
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
