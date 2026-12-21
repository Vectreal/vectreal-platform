// @vitest-environment jsdom
/**
 * Change it once, every page follows: the product page's swatches switch
 * that page only, and Republish changes the scene in both pages, saying so to
 * a reader who cannot see the pictures.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'

import { HOME_PAGE_COPY } from '../../constants/product-copy'
import { FABRIC_STILLS } from './product-page-sketch'
import { PublishBand } from './publish-band'

const COPY = HOME_PAGE_COPY.publish

/** The still each page shows, product page first. */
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

it('opens both pages on the published fabric, and Republish moves both to the other', () => {
	const container = renderBand()
	expect(shown(container)).toEqual([FABRIC_STILLS.mango, FABRIC_STILLS.mango])

	fireEvent.click(screen.getByRole('button', { name: COPY.republish }))
	expect(shown(container)).toEqual([
		FABRIC_STILLS.peacock,
		FABRIC_STILLS.peacock
	])
	expect(
		screen.getByText(`${COPY.showing} ${COPY.fabrics.peacock}.`)
	).toBeTruthy()
})

it('lets a swatch switch the product page alone, until the next republish', () => {
	const container = renderBand()

	fireEvent.click(screen.getByRole('radio', { name: COPY.fabrics.peacock }))
	expect(shown(container)).toEqual([FABRIC_STILLS.peacock, FABRIC_STILLS.mango])
	expect(
		screen
			.getByRole('radio', { name: COPY.fabrics.peacock })
			.getAttribute('aria-checked')
	).toBe('true')

	// The store republishes: every page follows, the shopper's pick included.
	fireEvent.click(screen.getByRole('button', { name: COPY.republish }))
	expect(shown(container)).toEqual([
		FABRIC_STILLS.peacock,
		FABRIC_STILLS.peacock
	])
	fireEvent.click(screen.getByRole('button', { name: COPY.republish }))
	expect(shown(container)).toEqual([FABRIC_STILLS.mango, FABRIC_STILLS.mango])
})

it('draws both pages by their own address, tags them as a demo and captions the drawing as one', () => {
	renderBand()
	expect(screen.getByText(COPY.pages.product)).toBeTruthy()
	expect(screen.getByText(COPY.pages.campaign)).toBeTruthy()
	expect(screen.getAllByText('Demo')).toHaveLength(2)
	expect(screen.getByText(COPY.caption)).toBeTruthy()
})

it('draws nothing that reads as a link: no link, and no underlined words', () => {
	const container = renderBand()
	expect(screen.queryAllByRole('link')).toHaveLength(0)
	expect(container.querySelector('.underline')).toBeNull()
})
