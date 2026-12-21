// @vitest-environment jsdom
/**
 * Compose › Variants: the model's material variants, as the stage's viewer
 * reports them. A press shows one on the stage; the scene opens on the one
 * marked so, and the viewer's picker, where it is on, always has one to open
 * on.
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
import VariantSettingsPanel from './variant-settings-panel'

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

function renderPanel(
	variants: string[],
	presentation: Partial<ScenePresentationSettings> = {}
) {
	const store = createStore()
	store.set(stageMaterialVariantsAtom, { variant: null, variants })
	store.set(presentationAtom, (previous) => ({ ...previous, ...presentation }))
	render(
		<Provider store={store}>
			<VariantSettingsPanel />
		</Provider>
	)
	return store
}

const rowOf = (name: string) =>
	screen.getByRole('button', { name: new RegExp(`^${name}`) })

async function open(name: string) {
	// After a Back, the list is there once the view has gone.
	fireEvent.click(
		await screen.findByRole('button', { name: new RegExp(`^${name}`) })
	)
	await screen.findByRole('heading', { name })
}

describe('the Variants tool', () => {
	it('is a compose tool of its own', () => {
		expect(
			COMPOSE_TOOL_DEFINITIONS.find((tool) => tool.value === 'variants')
				?.component
		).toBe(VariantSettingsPanel)
	})

	it('says so for a model without variants', () => {
		renderPanel([])
		expect(screen.getByText(/has no material variants/)).toBeTruthy()
		expect(screen.queryByRole('switch')).toBeNull()
	})

	it('lists the model’s own materials, then each variant, and says which opens the scene', () => {
		renderPanel(['Mango', 'Peacock'], { materialVariant: 'Peacock' })

		expect(rowOf('Original')).toBeTruthy()
		expect(rowOf('Mango')).toBeTruthy()
		expect(rowOf('Peacock').textContent).toContain('Opens the scene')
		expect(rowOf('Original').textContent).not.toContain('Opens the scene')
	})

	it('opens on the model’s own materials when the saved variant is not in the model', () => {
		renderPanel(['Mango'], { materialVariant: 'Walnut' })
		expect(rowOf('Original').textContent).toContain('Opens the scene')
	})

	it('shows a pressed variant on the stage, unsaved', async () => {
		const store = renderPanel(['Mango', 'Peacock'])

		await open('Peacock')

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

	it('saves the variant the scene opens on, and the stage then shows it', async () => {
		const store = renderPanel(['Mango', 'Peacock'])
		await open('Peacock')

		fireEvent.click(screen.getByRole('switch', { name: 'Opens the scene' }))

		expect(store.get(presentationAtom).materialVariant).toBe('Peacock')
		expect(store.get(materialVariantPreviewAtom)).toBeNull()

		fireEvent.click(screen.getByRole('switch', { name: 'Opens the scene' }))
		expect(store.get(presentationAtom)).not.toHaveProperty('materialVariant')
	})

	it('offers the visitor picker once there are two variants, opening it on the first', () => {
		renderPanel(['Mango'])
		expect(
			screen.getByRole('switch', { name: 'Visitor picker' })
		).toHaveProperty('disabled', true)
		cleanup()

		const store = renderPanel(['Mango', 'Peacock'])
		fireEvent.click(screen.getByRole('switch', { name: 'Visitor picker' }))

		expect(store.get(presentationAtom)).toMatchObject({
			showMaterialVariantPicker: true,
			materialVariant: 'Mango'
		})
	})

	it('keeps a variant the picker opens on: the own materials cannot, and the chosen one stays', async () => {
		renderPanel(['Mango', 'Peacock'], {
			materialVariant: 'Peacock',
			showMaterialVariantPicker: true
		})

		await open('Peacock')
		expect(
			screen.getByRole('switch', { name: 'Opens the scene' })
		).toHaveProperty('disabled', true)

		fireEvent.click(screen.getByRole('button', { name: /^Back to/ }))
		await open('Original')
		expect(
			screen.getByRole('switch', { name: 'Opens the scene' })
		).toHaveProperty('disabled', true)

		fireEvent.click(screen.getByRole('button', { name: /^Back to/ }))
		await open('Mango')
		expect(
			screen.getByRole('switch', { name: 'Opens the scene' })
		).toHaveProperty('disabled', false)
	})

	it('says which variant the stage shows while it is not the opening one', async () => {
		const store = renderPanel(['Mango', 'Peacock'])
		act(() =>
			store.set(stageMaterialVariantsAtom, {
				variant: 'Mango',
				variants: ['Mango', 'Peacock']
			})
		)
		expect(rowOf('Mango').textContent).toContain('On the stage')
	})

	it('lets a picker saved on for a model with one variant be turned off, and asks nothing of it', async () => {
		const store = renderPanel(['Mango'], {
			materialVariant: 'Mango',
			showMaterialVariantPicker: true
		})
		await open('Original')
		expect(
			screen.getByRole('switch', { name: 'Opens the scene' })
		).toHaveProperty('disabled', false)

		fireEvent.click(screen.getByRole('button', { name: /^Back to/ }))
		fireEvent.click(
			await screen.findByRole('switch', { name: 'Visitor picker' })
		)
		expect(store.get(presentationAtom).showMaterialVariantPicker).toBe(false)
	})

	it('moves the stage to the variant the picker opens on, past a visitor’s choice there', () => {
		renderPanel(['Mango', 'Peacock'])
		fireEvent.click(screen.getByRole('switch', { name: 'Visitor picker' }))

		expect(viewer.execute).toHaveBeenLastCalledWith({
			type: 'set_material_variant',
			variant: 'Mango'
		})
	})

	it('keeps the picker switch on a model that lost its variants, so it can be turned off', () => {
		const store = renderPanel([], { showMaterialVariantPicker: true })

		fireEvent.click(screen.getByRole('switch', { name: 'Visitor picker' }))

		expect(store.get(presentationAtom).showMaterialVariantPicker).toBe(false)
		expect(screen.queryByRole('switch')).toBeNull()
	})
})
