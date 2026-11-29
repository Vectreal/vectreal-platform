// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { LoadingThumbnailToggle } from './loading-thumbnail-toggle'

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

	it('cannot be changed, and says why, when unavailable', () => {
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
		expect(document.body.textContent).toContain('Not yours to change.')
	})

	it('says what it does, and leaves when it applies to its section', () => {
		render(<LoadingThumbnailToggle checked={false} onCheckedChange={vi.fn()} />)

		expect(document.body.textContent).toContain(
			"Embeds show this scene's saved thumbnail behind the loader until the 3D scene is ready."
		)
		expect(document.body.textContent).not.toMatch(/Applies|undefined/)
	})
})
