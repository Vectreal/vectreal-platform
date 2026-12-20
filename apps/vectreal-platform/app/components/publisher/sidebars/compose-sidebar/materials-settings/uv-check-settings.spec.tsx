// @vitest-environment jsdom
/**
 * Check UVs in the Materials tool: one switch puts a checker on the model,
 * and a segmented control picks what it measures. The Finish checker is
 * offered only while a studio finish is on screen.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	materialHighlightAtom,
	uvCheckAtom
} from '../../../../../lib/stores/publisher-config-store'
import { UvCheckSettings } from './uv-check-settings'

const finish = vi.hoisted(() => ({ shown: false }))
vi.mock('../lighting-settings/use-bake-preview', () => ({
	useCurrentPreview: () => null,
	isFinishShown: () => finish.shown
}))

beforeEach(() => {
	finish.shown = false
})
afterEach(cleanup)

const renderSettings = (
	arrange?: (store: ReturnType<typeof createStore>) => void
) => {
	const store = createStore()
	arrange?.(store)
	const view = render(
		<Provider store={store}>
			<UvCheckSettings />
		</Provider>
	)
	return { store, view }
}

describe('Check UVs', () => {
	it('turns the layout checker on and off, and puts out a pointed-at part', () => {
		const { store } = renderSettings((store) =>
			store.set(materialHighlightAtom, 2)
		)
		const toggle = screen.getByRole('switch', { name: 'Check UVs' })
		expect(toggle).toHaveAttribute('aria-checked', 'false')
		expect(screen.queryByRole('group', { name: 'Checker' })).toBeNull()

		fireEvent.click(toggle)
		expect(store.get(uvCheckAtom)).toBe('layout')
		expect(store.get(materialHighlightAtom)).toBeNull()
		expect(toggle).toHaveAttribute('aria-checked', 'true')
		expect(screen.getByText('Turn off Check UVs to edit.')).toBeInTheDocument()

		fireEvent.click(toggle)
		expect(store.get(uvCheckAtom)).toBeNull()
	})

	it('picks what the checker measures, each with its sentence', () => {
		const { store } = renderSettings((store) =>
			store.set(uvCheckAtom, 'layout')
		)
		fireEvent.click(screen.getByRole('radio', { name: 'Density' }))
		expect(store.get(uvCheckAtom)).toBe('density')
		expect(screen.getByText(/sized by each color image/)).toBeInTheDocument()
	})

	it('offers the Finish checker only while a studio finish is shown', () => {
		renderSettings((store) => store.set(uvCheckAtom, 'layout'))
		expect(screen.queryByRole('radio', { name: 'Finish' })).toBeNull()
		cleanup()

		finish.shown = true
		const { store } = renderSettings((store) =>
			store.set(uvCheckAtom, 'layout')
		)
		fireEvent.click(screen.getByRole('radio', { name: 'Finish' }))
		expect(store.get(uvCheckAtom)).toBe('finish')
	})

	it('falls back to the layout checker once the finish leaves the screen', () => {
		finish.shown = true
		const { store, view } = renderSettings((store) =>
			store.set(uvCheckAtom, 'finish')
		)
		finish.shown = false
		act(() =>
			view.rerender(
				<Provider store={store}>
					<UvCheckSettings />
				</Provider>
			)
		)
		expect(store.get(uvCheckAtom)).toBe('layout')
		expect(screen.getByRole('radio', { name: 'Layout' })).toHaveAttribute(
			'aria-checked',
			'true'
		)
	})
})
