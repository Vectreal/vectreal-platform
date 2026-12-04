// @vitest-environment jsdom
/**
 * How far the phone's sheet opens. A compose tool leaves the model in view
 * above it; a task sheet (Publish, Optimize) opens taller, so its controls are
 * above the fold, and must not be cut back by the shared drawer's 80vh cap.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DynamicSidebar } from './dynamic-sidebar'

const renderSheet = (mobileSheet?: 'compose' | 'task') => {
	render(
		<DynamicSidebar
			open
			onOpenChange={vi.fn()}
			isMobile
			title="Lighting"
			description="Light the scene with an environment, then add up to three lights that cast its shadows."
			mobileSheet={mobileSheet}
		>
			<p>content</p>
		</DynamicSidebar>
	)
	return screen.getByRole('dialog').className.split(/\s+/)
}

describe('the phone sheet', () => {
	it('opens to the compose height by default, leaving the model in view', () => {
		const classes = renderSheet()

		expect(classes).toContain('h-[60svh]')
		expect(classes).not.toContain('h-[85svh]')
	})

	it('opens a task sheet taller, past the shared 80vh cap', () => {
		const classes = renderSheet('task')

		expect(classes).toContain('h-[85svh]')
		expect(classes).toContain(
			'data-[vaul-drawer-direction=bottom]:max-h-[85svh]'
		)
		expect(classes).not.toContain(
			'data-[vaul-drawer-direction=bottom]:max-h-[80vh]'
		)
	})

	it('keeps the description to one line, so the header leaves the controls room', () => {
		renderSheet()

		expect(
			screen.getByText(/Light the scene with an environment/).className
		).toContain('line-clamp-1')
	})
})
