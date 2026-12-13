// @vitest-environment jsdom
/**
 * The published viewer's info popover holds the scene's name and description
 * and nothing else: how to move the scene is the hints' job, whether or not
 * the author left them on.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import SceneEmbedInfoPopover from '../app/components/scene-embed/scene-embed-info-popover'

vi.mock('@vctrl/viewer', async (importOriginal) => ({
	...(await importOriginal<typeof import('@vctrl/viewer')>()),
	// Outside a viewer the real block draws nothing, so it is stood in for by
	// a marker that would show if the popover rendered it.
	InfoPopoverHowToMove: () => <p>How to move</p>
}))

function openPopover(props: { title?: string; description?: string }) {
	render(<SceneEmbedInfoPopover {...props} />)
	fireEvent.click(screen.getByRole('button', { expanded: false }))
}

afterEach(cleanup)

describe('the info popover', () => {
	it("shows the scene's name and description only", () => {
		openPopover({ title: 'Chair', description: 'Oak, hand finished.' })
		expect(screen.getByText('Chair')).toBeTruthy()
		expect(screen.getByText('Oak, hand finished.')).toBeTruthy()
		expect(screen.queryByText('How to move')).toBeNull()
	})

	it('says so when the scene has no description', () => {
		openPopover({ title: 'Chair' })
		expect(
			screen.getByText('No description provided for this scene.')
		).toBeTruthy()
		expect(screen.queryByText('How to move')).toBeNull()
	})
})
