// @vitest-environment jsdom
/**
 * The Materials tool lists the model's own materials and edits them. An edit
 * is one write to the scene's `materials` (one undo step, one derive), and
 * the value being dragged shows on the model before it.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { materialPreviewAtom } from '../../../../../lib/stores/publisher-config-store'
import {
	keptOriginalAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import { materialsAtom } from '../../../../../lib/stores/scene-settings-store'
import { COMPOSE_TOOL_DEFINITIONS } from '../compose-tools'
import MaterialsSettings from './materials-settings-panel'

import type { MaterialDescription } from '@vctrl/core/material-overrides'

const sourceMaterials = vi.hoisted(() => ({ current: [] as unknown[] }))
vi.mock('../../../use-source-materials', () => ({
	useSourceMaterials: () => sourceMaterials.current
}))

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const disc: MaterialDescription = {
	index: 0,
	name: 'BrakeDisc',
	fingerprint: 'a1',
	baseColor: [0.2, 0.2, 0.2],
	opacity: 1,
	metallic: 1,
	roughness: 0.13,
	emissive: [0, 0, 0],
	emissiveStrength: 1,
	clearcoat: 0,
	clearcoatRoughness: 0,
	alphaMode: 'OPAQUE',
	doubleSided: false,
	textures: {
		baseColor: false,
		metallicRoughness: false,
		normal: false,
		emissive: false,
		occlusion: false
	}
}
const unnamed: MaterialDescription = {
	...disc,
	index: 1,
	name: '',
	fingerprint: 'b2'
}

beforeEach(() => {
	sourceMaterials.current = [disc, unnamed]
})
afterEach(cleanup)

const renderPanel = (
	arrange?: (store: ReturnType<typeof createStore>) => void
) => {
	const store = createStore()
	arrange?.(store)
	render(
		<Provider store={store}>
			<MaterialsSettings />
		</Provider>
	)
	return store
}

const openDisc = async () => {
	fireEvent.click(screen.getByRole('button', { name: /BrakeDisc/ }))
	await screen.findByRole('heading', { name: 'BrakeDisc' })
}

describe('the Materials tool', () => {
	it('is a compose tool of its own', () => {
		expect(
			COMPOSE_TOOL_DEFINITIONS.find((tool) => tool.value === 'materials')
				?.component
		).toBe(MaterialsSettings)
	})

	it('lists each material, an unnamed one by its place', () => {
		renderPanel()
		expect(screen.getByRole('button', { name: /BrakeDisc/ })).toBeTruthy()
		expect(
			screen.getByRole('button', { name: /Unnamed material 2/ })
		).toBeTruthy()
	})

	it('shows a dragged value on the model, and writes it once, on release', async () => {
		const store = renderPanel()
		await openDisc()
		const metallic = screen.getByRole('slider', { name: 'Metallic' })

		fireEvent.keyDown(metallic, { key: 'ArrowLeft', shiftKey: true })

		expect(store.get(materialsAtom)).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0.9 }
		])
		expect(store.get(materialPreviewAtom)).toEqual({
			name: 'BrakeDisc',
			patch: { metallic: 0.9 },
			committed: true
		})
	})

	it("counts the edits on the row and resets a field to the model's value", async () => {
		const store = renderPanel((store) =>
			store.set(materialsAtom, [
				{
					name: 'BrakeDisc',
					index: 0,
					fingerprint: 'a1',
					metallic: 0,
					roughness: 0.6
				}
			])
		)
		expect(
			screen.getByRole('button', { name: /BrakeDisc/ }).textContent
		).toContain('2 edits')
		await openDisc()
		fireEvent.click(
			screen.getByRole('button', { name: /Reset metallic to 1\.00/ })
		)
		expect(store.get(materialsAtom)).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', roughness: 0.6 }
		])

		fireEvent.click(screen.getByRole('button', { name: 'Reset material' }))
		expect(store.get(materialsAtom)).toEqual([])
	})

	it('writes a switch at once', async () => {
		const store = renderPanel()
		await openDisc()
		fireEvent.click(screen.getByRole('switch', { name: /Casts shadows/ }))
		expect(store.get(materialsAtom)[0]).toMatchObject({ castShadow: false })
	})

	it('says when there is nothing to edit, and when an edit lost its material', () => {
		sourceMaterials.current = []
		renderPanel()
		expect(screen.getByText(/no materials of its own/)).toBeTruthy()
		cleanup()

		sourceMaterials.current = [disc]
		renderPanel((store) =>
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				unmatchedMaterials: [
					{ name: 'Spoiler', index: 4, fingerprint: 'c3', metallic: 0 }
				]
			}))
		)
		expect(
			screen.getByText(/no longer finds its material.*Spoiler/)
		).toBeTruthy()
	})

	it('waits for a kept original before listing', () => {
		renderPanel((store) =>
			store.set(keptOriginalAtom, (prev) => ({
				...prev,
				stored: {
					assetId: 'o1',
					url: '/o1',
					fileName: 'o.glb',
					mimeType: 'model/gltf-binary',
					byteSize: 3
				}
			}))
		)
		expect(screen.getByText(/Loading the original/)).toBeTruthy()
		expect(screen.queryByRole('button', { name: /BrakeDisc/ })).toBeNull()
	})
})
