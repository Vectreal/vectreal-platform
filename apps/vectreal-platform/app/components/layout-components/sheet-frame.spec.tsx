// @vitest-environment jsdom
/**
 * The home page's sections are tall, so its sheet gives each band more room
 * (`sheet-frame.module.css`, `data-spacious`); every other marketing page
 * keeps the frame's usual padding. And the sheet never clips itself, which
 * makes iOS Safari jitter whatever is sticky inside it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { Band, SheetFrame } from './sheet-frame'

// A band reveals its blocks on scroll; jsdom has neither media queries nor intersections.
beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({ matches: true }))
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			observe() {}
			disconnect() {}
		}
	)
})
afterEach(() => vi.unstubAllGlobals())

const sheet = (spacious?: boolean) =>
	render(
		<SheetFrame spacious={spacious}>
			<Band aria-label="Section">Content</Band>
		</SheetFrame>
	).container.querySelector('section')?.parentElement

it('gives a spacious sheet its bands’ larger padding', () => {
	expect(sheet(true)?.hasAttribute('data-spacious')).toBe(true)
})

it('keeps every other sheet at the frame’s usual padding', () => {
	expect(sheet()?.hasAttribute('data-spacious')).toBe(false)
})

it('runs a band that is one ruled row from its own rule to the next', () => {
	const cell = (flush: boolean | 'both') =>
		render(
			<SheetFrame>
				<Band aria-label="Row" flush={flush}>
					Cells
				</Band>
			</SheetFrame>
		).container.querySelector('section')?.lastElementChild
	expect(cell('both')?.getAttribute('data-flush')).toBe('both')
	expect(cell(true)?.getAttribute('data-flush')).toBe('')
	expect(cell(false)?.hasAttribute('data-flush')).toBe(false)
})

it('clips on a box that is not a stacking context, so sticky children hold still on iOS', () => {
	const css = readFileSync(
		join(import.meta.dirname, 'sheet-frame.module.css'),
		'utf8'
	)
	const rule = (name: string) =>
		css.match(new RegExp(`^\\.${name} \\{([^}]*)\\}`, 'm'))?.[1] ?? ''
	expect(rule('clip').trim()).toBe('overflow-x: clip;')
	expect(rule('sheet')).toContain('isolation: isolate')
	expect(rule('sheet')).not.toContain('overflow')
	expect(sheet()?.parentElement?.className).toContain('clip')
})
