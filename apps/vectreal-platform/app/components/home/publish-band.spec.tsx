// @vitest-environment jsdom
/**
 * Change it once, every page follows: one control changes the scene, and
 * every page that embeds it shows the change at once, saying so to a reader
 * who cannot see the pictures. The pages are outlines tagged as a demo, with
 * nothing that reads as a link.
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { FABRIC_STILLS } from './product-page-sketch'
import { PublishBand } from './publish-band'

const COPY = HOME_PAGE_COPY.publish

/** The still each picture shows, the scene's first, then each page's. */
const shown = (container: HTMLElement) =>
	[...container.querySelectorAll('img.opacity-100')].map((img) =>
		img.getAttribute('src')
	)

const renderBand = () =>
	render(
		<MemoryRouter>
			<PublishBand />
		</MemoryRouter>
	).container

it('changes the scene and every page with it, from the one control', () => {
	const container = renderBand()
	expect(shown(container)).toEqual(Array(4).fill(FABRIC_STILLS.mango))

	const control = screen.getByRole('radiogroup', { name: COPY.control })
	fireEvent.click(
		within(control).getByRole('radio', { name: COPY.fabrics.peacock })
	)
	expect(shown(container)).toEqual(Array(4).fill(FABRIC_STILLS.peacock))
	expect(
		screen.getByText(`${COPY.showing} ${COPY.fabrics.peacock}.`)
	).toBeTruthy()
})

it('draws each page by its own address and tags it as a demo', () => {
	renderBand()
	for (const address of Object.values(COPY.pages)) {
		expect(screen.getByText(address)).toBeTruthy()
	}
	expect(screen.getAllByText('Demo')).toHaveLength(
		Object.keys(COPY.pages).length
	)
})

it('draws nothing that reads as a link: no link, and no underlined words', () => {
	const container = renderBand()
	expect(screen.queryAllByRole('link')).toHaveLength(0)
	expect(container.querySelector('.underline')).toBeNull()
})
