// @vitest-environment jsdom
/**
 * A panel that grows out of an element on the stage (`morph`): the sidebar
 * draws that element as the panel's collapsed state, in the same box the panel
 * opens in, so opening never slides a second surface in beside it. Without
 * `morph` the panel slides as it always has, and draws nothing while closed.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DynamicSidebar, type SidebarMorph } from './dynamic-sidebar'

const morph = (extra: Partial<SidebarMorph> = {}): SidebarMorph => ({
	collapsed: (
		<>
			<button type="button" data-morph-return>
				Publish
			</button>
			<button type="button">Optimize</button>
		</>
	),
	collapsedClassName: 'bottom-0 right-0 w-60',
	collapsedLayer: 'z-10',
	above: <div data-testid="above" />,
	media: <div data-testid="media" />,
	...extra
})

const renderSidebar = ({
	open,
	isMobile = false,
	withMorph = morph()
}: {
	open: boolean
	isMobile?: boolean
	withMorph?: SidebarMorph | null
}) => {
	const onOpenChange = vi.fn()
	const element = (next: boolean, nextMorph = withMorph) => (
		<DynamicSidebar
			open={next}
			onOpenChange={onOpenChange}
			isMobile={isMobile}
			direction="right"
			title="Scene Info & Publish"
			description="Save, publish, and embed your latest scene."
			showDesktopHeader
			zIndexClassName="z-40"
			morph={nextMorph ?? undefined}
		>
			<div data-testid="body" />
		</DynamicSidebar>
	)
	const view = render(element(open))
	return {
		onOpenChange,
		rerender: (next: boolean, nextMorph?: SidebarMorph) =>
			view.rerender(element(next, nextMorph ?? withMorph)),
		container: view.container
	}
}

/** The one box both states are drawn in. */
const box = () =>
	screen.getByRole('button', { name: 'Publish', hidden: true })
		.parentElement as HTMLElement

describe('a panel without morph', () => {
	it('draws nothing while closed, so no persistent container', () => {
		const { container } = renderSidebar({ open: false, withMorph: null })

		expect(container.querySelector('.shell-panel')).toBeNull()
		expect(screen.queryByTestId('body')).toBeNull()
	})

	it('slides in its own panel when open, with no collapsed state or media', () => {
		renderSidebar({ open: true, withMorph: null })

		expect(screen.getByTestId('body')).toBeTruthy()
		expect(screen.queryByTestId('media')).toBeNull()
		expect(screen.queryByTestId('above')).toBeNull()
	})
})

describe('a panel with morph', () => {
	it('draws its collapsed state while closed, with what floats above it', () => {
		renderSidebar({ open: false })

		expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy()
		expect(screen.getByTestId('above')).toBeTruthy()
		expect(screen.queryByTestId('body')).toBeNull()
	})

	it('grows the same box into the panel: media, header and body', () => {
		const { rerender } = renderSidebar({ open: false })
		const collapsedBox = box()

		rerender(true)

		expect(screen.getByTestId('body').closest('.w-detail-panel')).toBe(
			collapsedBox
		)
		expect(screen.getByTestId('media').closest('.w-detail-panel')).toBe(
			collapsedBox
		)
		expect(
			screen.getByRole('heading', { name: 'Scene Info & Publish' })
		).toBeTruthy()
		expect(screen.queryByRole('button', { name: 'Optimize' })).toBeNull()
		// What floats above stays mounted while the panel is open.
		expect(screen.getByTestId('above')).toBeTruthy()
	})

	/*
	  Moritz, 4 Dec: the header leads, as in every other panel, and what
	  travelled in sits directly under it.
	*/
	it('puts its header first and the travelled media directly under it', () => {
		renderSidebar({ open: true })

		const heading = screen.getByRole('heading', {
			name: 'Scene Info & Publish'
		})
		const media = screen.getByTestId('media')
		const body = screen.getByTestId('body')
		expect(
			heading.compareDocumentPosition(media) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
		expect(
			media.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy()
	})

	it('closes from its header', () => {
		const { onOpenChange } = renderSidebar({ open: true })

		screen.getByRole('button', { name: 'Close' }).click()

		expect(onOpenChange).toHaveBeenCalledWith(false)
	})

	it('moves focus to the title as it opens, and back to the collapsed control as it closes', () => {
		const { rerender } = renderSidebar({ open: false })
		screen.getByRole('button', { name: 'Publish' }).focus()

		rerender(true)
		expect(document.activeElement).toBe(
			screen.getByRole('heading', { name: 'Scene Info & Publish' })
		)

		rerender(false)
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Publish' })
		)
	})

	it('leaves focus where it went if it left the panel before it closed', () => {
		const { rerender } = renderSidebar({ open: true })
		const elsewhere = document.createElement('button')
		document.body.append(elsewhere)
		elsewhere.focus()

		rerender(false)

		expect(document.activeElement).toBe(elsewhere)
		elsewhere.remove()
	})

	it('returns no focus into a collapsed state that stepped aside', () => {
		const { rerender } = renderSidebar({ open: true })
		screen.getByRole('button', { name: 'Close' }).focus()

		rerender(false, morph({ hidden: true }))

		expect(document.activeElement).not.toBe(
			screen.getByRole('button', { name: 'Publish', hidden: true })
		)
	})

	it('steps the collapsed state aside, staying mounted', () => {
		const { rerender } = renderSidebar({ open: false })
		expect(box().getAttribute('aria-hidden')).toBeNull()

		rerender(false, morph({ hidden: true }))

		expect(box().getAttribute('aria-hidden')).toBe('true')
		expect(box().className).toContain('pointer-events-none')
	})

	it('never steps the open panel aside', () => {
		renderSidebar({ open: true, withMorph: morph({ hidden: true }) })

		const panel = screen
			.getByTestId('body')
			.closest('.w-detail-panel') as HTMLElement
		expect(panel.getAttribute('aria-hidden')).toBeNull()
	})

	it('stays collapsed on a phone, where the panel is the sheet', () => {
		renderSidebar({ open: true, isMobile: true })

		expect(
			screen.getByRole('button', { name: 'Publish', hidden: true })
		).toBeTruthy()
		expect(screen.queryByTestId('media')).toBeNull()
		expect(document.querySelector('.w-detail-panel')).toBeNull()
	})
})
