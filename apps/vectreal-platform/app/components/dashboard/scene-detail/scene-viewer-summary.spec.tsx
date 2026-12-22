// @vitest-environment jsdom
/**
 * Scene detail reads the Viewer settings and leaves changing them to the
 * Publisher, which owns all of them.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { SceneViewerSummary } from './scene-viewer-summary'

import type { ScenePresentationSettings } from '@vctrl/core'

function renderSummary(
	presentation: ScenePresentationSettings | null,
	thumbnailUrl: string | null = '/thumb.webp'
) {
	return render(
		<SceneViewerSummary
			presentation={presentation}
			thumbnailUrl={thumbnailUrl}
			publisherPath="/publisher/scene-1"
		/>,
		{ wrapper: MemoryRouter }
	)
}

describe('the Viewer summary on scene detail', () => {
	it('says when the scene loads and which buttons it draws', () => {
		renderSummary({ interactionStart: 'tap', showFullscreenButton: true })

		expect(
			screen.getByText('Loads on click · Info button · Full screen')
		).not.toBeNull()
	})

	it('names the zoom and turn buttons when the scene draws them', () => {
		renderSummary({ showViewButtons: true })

		expect(
			screen.getByText('Loads right away · Info button · Zoom and turn buttons')
		).not.toBeNull()
	})

	it('reads a scene with nothing stored as loading right away with its info button', () => {
		renderSummary({})

		expect(screen.getByText('Loads right away · Info button')).not.toBeNull()
	})

	it('names the thumbnail behind the loader when a scene loading right away shows it', () => {
		renderSummary({ showLoadingThumbnail: true })

		expect(
			screen.getByText(
				'Loads right away · Thumbnail while loading · Info button'
			)
		).not.toBeNull()
	})

	it('claims no thumbnail behind the loader of a scene that loads on click', () => {
		// Its thumbnail is the poster, not something shown while it loads.
		renderSummary({ interactionStart: 'tap', showLoadingThumbnail: true })

		expect(screen.getByText('Loads on click · Info button')).not.toBeNull()
	})

	it('claims no thumbnail while loading for a scene that has none saved', () => {
		renderSummary({ showLoadingThumbnail: true }, null)

		expect(screen.getByText('Loads right away · Info button')).not.toBeNull()
	})

	it('is titled Viewer, in the drawer outline', () => {
		renderSummary({})

		expect(screen.getByRole('heading', { name: 'Viewer' })).not.toBeNull()
	})

	it('leaves out a button the scene does not draw', () => {
		renderSummary({ showInfoPopover: false })

		expect(screen.getByText('Loads right away')).not.toBeNull()
		expect(screen.queryByText(/Info button/)).toBeNull()
	})

	it('changes nothing here, and links to the Publisher to change it', () => {
		renderSummary({})

		expect(screen.queryByRole('switch')).toBeNull()
		expect(
			screen
				.getByRole('link', { name: /Edit in Publisher/ })
				.getAttribute('href')
		).toBe('/publisher/scene-1')
	})

	it('shows the poster of a scene that loads on click', () => {
		const { container } = renderSummary({ interactionStart: 'tap' })

		expect(container.querySelector('img')?.getAttribute('src')).toBe(
			'/thumb.webp'
		)
		expect(
			screen.getByText('Visitors see this until they click.')
		).not.toBeNull()
	})

	it('shows no poster for a scene that loads right away, or one without a thumbnail', () => {
		const loadsAtOnce = renderSummary({ interactionStart: 'immediate' })
		expect(loadsAtOnce.container.querySelector('img')).toBeNull()
		loadsAtOnce.unmount()

		const withoutThumbnail = renderSummary({ interactionStart: 'tap' }, null)
		expect(withoutThumbnail.container.querySelector('img')).toBeNull()
	})

	it('says so when the settings could not be read, rather than describing defaults', () => {
		renderSummary(null)

		expect(
			screen.getByText("The viewer's settings couldn't be loaded.")
		).not.toBeNull()
		expect(screen.queryByText(/Loads right away/)).toBeNull()
	})
})
