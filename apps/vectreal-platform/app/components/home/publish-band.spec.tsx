// @vitest-environment jsdom
/**
 * Change it once, every page follows: the one button changes the scene in
 * both pages together, and says so to a reader who cannot see the pictures.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { exampleSceneById } from '../../lib/samples/example-scenes'
import { PublishBand } from './publish-band'

const COPY = HOME_PAGE_COPY.publish

const shown = (container: HTMLElement) =>
	[...container.querySelectorAll('img.opacity-100')].map((img) =>
		img.getAttribute('src')
	)

it('shows one saved view in both pages, and Republish moves both to the other', () => {
	const { container } = render(
		<MemoryRouter>
			<PublishBand />
		</MemoryRouter>
	)
	const telephoto = exampleSceneById('camera-fov-telephoto')?.previewUrl
	const wide = exampleSceneById('camera-fov-wide')?.previewUrl
	expect(shown(container)).toEqual([telephoto, telephoto])

	fireEvent.click(screen.getByRole('button', { name: COPY.republish }))
	expect(shown(container)).toEqual([wide, wide])
	expect(screen.getByText(`${COPY.showing} ${COPY.views.wide}.`)).toBeTruthy()

	fireEvent.click(screen.getByRole('button', { name: COPY.republish }))
	expect(shown(container)).toEqual([telephoto, telephoto])
})

it('draws both pages by their own address and captions the drawing as one', () => {
	render(
		<MemoryRouter>
			<PublishBand />
		</MemoryRouter>
	)
	expect(screen.getByText(COPY.pages.product)).toBeTruthy()
	expect(screen.getByText(COPY.pages.campaign)).toBeTruthy()
	expect(screen.getByText(COPY.caption)).toBeTruthy()
})
