// @vitest-environment jsdom
/**
 * The reason this component has a button in it.
 *
 * Radix's `TooltipTrigger` is a `Primitive.button` that adds no tabIndex of
 * its own, so under `asChild` it merges onto whatever it is handed. It used to
 * be handed the lucide `<svg>` directly, and an `<svg>` is not a tab stop:
 * every InfoTooltip in the app was unreachable by keyboard, and its content
 * never entered the accessibility tree, because Radix only sets
 * `aria-describedby` while the tooltip is open.
 */

import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { InfoTooltip } from './info-tooltip'

beforeAll(() => {
	// Radix's popper measures the trigger with a ResizeObserver, which jsdom
	// does not implement. Without this the content throws on open and React
	// unmounts the whole tree, so every assertion below reads an empty body.
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	}
})

const focusTrigger = async (trigger: HTMLElement) => {
	await act(async () => {
		trigger.focus()
	})
}

describe('InfoTooltip', () => {
	it('exposes a focusable trigger with an accessible name', async () => {
		render(<InfoTooltip content="Domains allowed to embed this scene." />)

		const trigger = screen.getByRole('button', { name: 'More information' })
		await focusTrigger(trigger)

		expect(document.activeElement).toBe(trigger)
		// A tab stop nobody can see is the same bug wearing a different hat.
		expect(trigger.className).toContain('focus-visible:ring-2')
	})

	it('describes the trigger with the tooltip content once focused', async () => {
		render(<InfoTooltip content="Domains allowed to embed this scene." />)

		const trigger = screen.getByRole('button', { name: 'More information' })
		await focusTrigger(trigger)

		const describedBy = trigger.getAttribute('aria-describedby')

		expect(describedBy).toBeTruthy()
		expect(document.getElementById(describedBy!)?.textContent).toBe(
			'Domains allowed to embed this scene.'
		)
	})

	it('keeps the icon out of the accessibility tree so the name is the button’s', () => {
		render(<InfoTooltip content="Help." className="size-3.5" />)

		const icon = screen
			.getByRole('button', { name: 'More information' })
			.querySelector('svg')!

		expect(icon).toHaveAttribute('aria-hidden', 'true')
		expect(icon.getAttribute('class')).toContain('size-3.5')
	})

	/*
	  Moritz, 29 Nov: explanations moved into these tips, so a phone has to
	  reach them. Radix opens a tooltip on hover and focus only, and its
	  trigger closes it on any press.
	*/
	describe('on touch', () => {
		const tap = (target: Element) => {
			fireEvent.pointerDown(target, { pointerType: 'touch', button: 0 })
			fireEvent.pointerUp(target, { pointerType: 'touch', button: 0 })
			fireEvent.click(target, { detail: 1 })
		}
		const trigger = () =>
			screen.getByRole('button', { name: 'More information' })
		const isOpen = () => trigger().getAttribute('data-state') !== 'closed'

		it('opens on a tap and closes on the next', async () => {
			render(<InfoTooltip content="Help." />)

			await act(async () => tap(trigger()))
			expect(isOpen()).toBe(true)
			expect(trigger()).toHaveAccessibleDescription('Help.')

			await act(async () => tap(trigger()))
			expect(isOpen()).toBe(false)
		})

		it('closes on a tap anywhere else', async () => {
			render(
				<>
					<InfoTooltip content="Help." />
					<p>Elsewhere</p>
				</>
			)

			await act(async () => tap(trigger()))
			expect(isOpen()).toBe(true)

			await act(async () => {
				fireEvent.pointerDown(screen.getByText('Elsewhere'), {
					pointerType: 'touch',
					button: 0
				})
			})
			expect(isOpen()).toBe(false)
		})

		it('leaves a mouse press to Radix, which never opens on a click', async () => {
			render(<InfoTooltip content="Help." />)

			await act(async () => {
				fireEvent.pointerDown(trigger(), { pointerType: 'mouse', button: 0 })
				fireEvent.click(trigger(), { detail: 1 })
			})
			expect(isOpen()).toBe(false)
		})

		it('opens on a tap even when the tap focuses the icon', async () => {
			render(<InfoTooltip content="Help." />)

			await act(async () => {
				fireEvent.pointerDown(trigger(), { pointerType: 'touch', button: 0 })
				trigger().focus()
				fireEvent.click(trigger(), { detail: 1 })
			})
			expect(isOpen()).toBe(true)
		})

		it('leaves a keyboard click to Radix after a touch that became a scroll', async () => {
			render(<InfoTooltip content="Help." />)

			await act(async () => {
				fireEvent.pointerDown(trigger(), { pointerType: 'touch', button: 0 })
				fireEvent.pointerCancel(trigger(), { pointerType: 'touch' })
			})
			// Enter on the focused icon: a click with no press, which Radix closes on.
			await focusTrigger(trigger())
			expect(isOpen()).toBe(true)
			await act(async () => {
				fireEvent.click(trigger(), { detail: 0 })
			})
			expect(isOpen()).toBe(false)
		})

		it('leaves focus and the keyboard to Radix once a press that never clicked has passed', async () => {
			render(<InfoTooltip content="Help." />)
			const now = vi.spyOn(Date, 'now').mockReturnValue(10_000)

			// A long press dragged off the icon: no click, and no cancel either.
			await act(async () => {
				fireEvent.pointerDown(trigger(), { pointerType: 'touch', button: 0 })
			})
			now.mockReturnValue(12_000)

			// Tab to it later: focus opens it, as it always has.
			await focusTrigger(trigger())
			expect(isOpen()).toBe(true)
			// Enter: a click with no press, which Radix closes on.
			await act(async () => {
				fireEvent.click(trigger(), { detail: 0 })
			})
			expect(isOpen()).toBe(false)
			now.mockRestore()
		})

		it('gives the icon a 24px target without moving what sits beside it', () => {
			render(<InfoTooltip content="Help." className="size-3.5" />)

			expect(trigger().className).toContain('after:size-6')
			expect(trigger().className).toContain('after:absolute')
		})
	})
})
