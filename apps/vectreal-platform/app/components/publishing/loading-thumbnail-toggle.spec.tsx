// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
	LoadingThumbnailToggle,
	THUMBNAIL_INFO
} from './loading-thumbnail-toggle'

// Radix's popper measures an open tooltip's trigger with a ResizeObserver,
// which jsdom does not implement.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const toggle = () =>
	screen.getByRole('switch', { name: /show thumbnail while loading/i })

describe('the loading thumbnail toggle', () => {
	it('reports the choice it is handed', () => {
		render(<LoadingThumbnailToggle checked onCheckedChange={vi.fn()} />)

		expect(toggle().getAttribute('aria-checked')).toBe('true')
	})

	it('hands a change to its owner', () => {
		const onCheckedChange = vi.fn()
		render(
			<LoadingThumbnailToggle
				checked={false}
				onCheckedChange={onCheckedChange}
			/>
		)

		fireEvent.click(toggle())

		expect(onCheckedChange).toHaveBeenCalledWith(true)
	})

	const info = () =>
		screen.getByRole('button', { name: 'About Show thumbnail while loading' })

	it('cannot be changed, and says why, when unavailable', async () => {
		const onCheckedChange = vi.fn()
		render(
			<LoadingThumbnailToggle
				checked={false}
				onCheckedChange={onCheckedChange}
				unavailableReason="Not yours to change."
			/>
		)

		fireEvent.click(toggle())

		expect(toggle()).toHaveProperty('disabled', true)
		expect(onCheckedChange).not.toHaveBeenCalled()
		// Said on the switch too, where a screen reader lands.
		expect(toggle()).toHaveAccessibleDescription('Not yours to change.')
		await act(async () => info().focus())
		expect(info()).toHaveAccessibleDescription(/Not yours to change\./)
	})

	it('says what it does in its tooltip, not under the row', async () => {
		render(<LoadingThumbnailToggle checked={false} onCheckedChange={vi.fn()} />)

		expect(document.body.textContent).not.toContain(THUMBNAIL_INFO)
		await act(async () => info().focus())
		expect(info()).toHaveAccessibleDescription(THUMBNAIL_INFO)
	})
})
