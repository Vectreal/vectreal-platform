// @vitest-environment jsdom
/**
 * The top of Materials on a model with variants: the one on the stage, chosen
 * here and always the one this says, and whether the scene opens on it. The
 * viewer's picker, where it is on, always has a variant to open on.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	materialVariantPreviewAtom,
	stageMaterialVariantsAtom
} from '../../../../../lib/stores/publisher-config-store'
import { presentationAtom } from '../../../../../lib/stores/scene-settings-store'
import { COMPOSE_TOOL_DEFINITIONS } from '../compose-tools'
import { VariantChoice } from './variant-choice'

import type { ScenePresentationSettings } from '@vctrl/core'

const viewer = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../../../publisher-viewer-capture-context', () => ({
	usePublisherViewerCapture: () => ({
		commandExecutor: { current: { execute: viewer.execute } }
	})
}))
beforeEach(() => viewer.execute.mockClear())

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

afterEach(cleanup)

function renderChoice(
	variants: string[],
	presentation: Partial<ScenePresentationSettings> = {},
	onStage: string | null = null
) {
	const store = createStore()
	store.set(stageMaterialVariantsAtom, { variant: onStage, variants })
	store.set(presentationAtom, (previous) => ({ ...previous, ...presentation }))
	render(
		<Provider store={store}>
			<VariantChoice />
		</Provider>
	)
	return store
}

const segment = (name: string) => screen.getByRole('radio', { name })
const opensTheScene = () =>
	screen.getByRole('switch', { name: 'Opens the scene' })

describe('choosing a material variant in Materials', () => {
	it('is no tool of its own', () => {
		expect(COMPOSE_TOOL_DEFINITIONS.map(({ value }) => value)).not.toContain(
			'variants'
		)
	})

	it('shows nothing for a model without variants', () => {
		renderChoice([])
		expect(screen.queryByRole('group', { name: 'On the stage' })).toBeNull()
		expect(screen.queryByRole('switch')).toBeNull()
	})

	it('says which variant the stage shows, the model’s own materials first', () => {
		renderChoice(['Mango', 'Peacock'], {}, 'Mango')

		expect(
			screen.getAllByRole('radio').map((radio) => radio.textContent)
		).toEqual(['Original', 'Mango', 'Peacock'])
		expect(segment('Mango').getAttribute('data-state')).toBe('on')
	})

	it('follows the stage when a visitor’s picker there chooses another', () => {
		const store = renderChoice(['Mango', 'Peacock'])

		act(() =>
			store.set(stageMaterialVariantsAtom, {
				variant: 'Peacock',
				variants: ['Mango', 'Peacock']
			})
		)

		expect(segment('Peacock').getAttribute('data-state')).toBe('on')
	})

	it('shows a chosen variant on the stage, unsaved', () => {
		const store = renderChoice(['Mango', 'Peacock'])

		fireEvent.click(segment('Peacock'))

		expect(store.get(materialVariantPreviewAtom)).toEqual({
			variant: 'Peacock'
		})
		// Told to the viewer too, past a choice a visitor's picker holds there.
		expect(viewer.execute).toHaveBeenCalledWith({
			type: 'set_material_variant',
			variant: 'Peacock'
		})
		expect(store.get(presentationAtom).materialVariant).toBeUndefined()
	})

	it('goes to a select past three choices or a long name', () => {
		renderChoice(['Mango', 'Peacock', 'Walnut'])
		expect(screen.queryByRole('radio')).toBeNull()
		expect(screen.getByRole('combobox', { name: 'On the stage' })).toBeTruthy()
		cleanup()

		renderChoice(['Brushed aluminium'])
		expect(screen.queryByRole('radio')).toBeNull()
	})

	it('saves the variant on the stage as the one the scene opens on, and the stage keeps it', () => {
		const store = renderChoice(['Mango', 'Peacock'], {}, 'Peacock')

		fireEvent.click(opensTheScene())

		expect(store.get(presentationAtom).materialVariant).toBe('Peacock')
		expect(store.get(materialVariantPreviewAtom)).toBeNull()

		fireEvent.click(opensTheScene())
		expect(store.get(presentationAtom)).not.toHaveProperty('materialVariant')
	})

	it('opens on the model’s own materials when the saved variant is not in the model', () => {
		renderChoice(['Mango'], { materialVariant: 'Walnut' })
		expect(opensTheScene().getAttribute('aria-checked')).toBe('true')
	})

	it('keeps a variant the picker opens on: the own materials cannot, and the chosen one stays', () => {
		const picker = {
			materialVariant: 'Peacock',
			showMaterialVariantPicker: true
		}

		renderChoice(['Mango', 'Peacock'], picker, 'Peacock')
		expect(opensTheScene()).toHaveProperty('disabled', true)
		cleanup()

		renderChoice(['Mango', 'Peacock'], picker, null)
		expect(opensTheScene()).toHaveProperty('disabled', true)
		cleanup()

		renderChoice(['Mango', 'Peacock'], picker, 'Mango')
		expect(opensTheScene()).toHaveProperty('disabled', false)
	})

	it('asks nothing of a picker saved on for a model with one variant', () => {
		renderChoice(
			['Mango'],
			{ materialVariant: 'Mango', showMaterialVariantPicker: true },
			null
		)
		expect(opensTheScene()).toHaveProperty('disabled', false)
	})
})
