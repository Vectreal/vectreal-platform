// @vitest-environment jsdom
/**
 * The Materials tool lists the model's own materials and edits them. An edit
 * is one write to the scene's `materials` (one undo step, one derive), and
 * the value being dragged shows on the model before it.
 */
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MATERIAL_FIELD_LABELS } from '../../../../../lib/domain/scene/material-edit'
import {
	materialClipboardAtom,
	materialHighlightAtom,
	materialPickAtom,
	materialPreviewAtom,
	materialVariantPreviewAtom,
	stageMaterialVariantsAtom,
	uvCheckAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	keptOriginalAtom,
	optimizationRuntimeAtom
} from '../../../../../lib/stores/scene-optimization-store'
import {
	lightingAtom,
	materialsAtom
} from '../../../../../lib/stores/scene-settings-store'
import { COMPOSE_TOOL_DEFINITIONS } from '../compose-tools'
import MaterialsSettings from './materials-settings-panel'

import type { MaterialOverride } from '@vctrl/core'
import type {
	GlbMaterialVariants,
	MaterialDescription,
	MaterialTextureInfo
} from '@vctrl/core/material-overrides'

const sourceMaterials = vi.hoisted(() => ({
	current: [] as unknown[],
	textures: [] as MaterialTextureInfo[],
	byFingerprint: true,
	variants: null as GlbMaterialVariants | null
}))
vi.mock('../../../use-source-materials', () => ({
	useSourceMaterials: () => ({
		materials: sourceMaterials.current,
		textures: sourceMaterials.textures,
		source: null,
		byFingerprint: sourceMaterials.byFingerprint
	}),
	useSourceMaterialVariants: () => sourceMaterials.variants
}))
const viewer = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../../../publisher-viewer-capture-context', () => ({
	usePublisherViewerCapture: () => ({
		commandExecutor: { current: { execute: viewer.execute } }
	})
}))
/** Image 0 is a PNG drawn as a thumbnail; image 1 a KTX2, which draws none. */
vi.mock('../../../use-texture-thumbs', () => ({
	useThumbCache: () => null,
	useTextureThumb: (_cache: unknown, image: number) =>
		image === 1
			? {
					url: null,
					size: { width: 1024, height: 1024 },
					mimeType: 'image/ktx2'
				}
			: {
					url: `blob:${image}`,
					size: { width: 2048, height: 2048 },
					mimeType: 'image/png'
				}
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
	alphaCutoff: 0.5,
	transmission: 0,
	doubleSided: false,
	castShadow: true,
	receiveShadow: true,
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
	sourceMaterials.textures = []
	sourceMaterials.current = [disc, unnamed]
	sourceMaterials.byFingerprint = true
	sourceMaterials.variants = null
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
		// The edit shows on the model from here on; the drag is over.
		expect(store.get(materialPreviewAtom)).toBeNull()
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

	it('shows a picked color on the model, and makes the one it closes on an edit', async () => {
		const store = renderPanel()
		await openDisc()
		const color = screen.getByLabelText('Base color')

		fireEvent.input(color, { target: { value: '#ff0000' } })
		expect(store.get(materialPreviewAtom)).toEqual({
			materials: [{ index: 0, name: 'BrakeDisc' }],
			patch: { baseColor: [1, 0, 0] }
		})
		expect(store.get(materialsAtom)).toEqual([])

		fireEvent.change(color, { target: { value: '#ff0000' } })
		expect(store.get(materialsAtom)).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', baseColor: [1, 0, 0] }
		])
		expect(store.get(materialPreviewAtom)).toBeNull()
	})

	it('ends a drag the editor closes on, and one released where it began', async () => {
		const store = renderPanel()
		await openDisc()
		fireEvent.input(screen.getByLabelText('Base color'), {
			target: { value: '#00ff00' }
		})
		fireEvent.blur(screen.getByLabelText('Base color'))
		expect(store.get(materialPreviewAtom)).toBeNull()

		fireEvent.input(screen.getByLabelText('Base color'), {
			target: { value: '#0000ff' }
		})
		fireEvent.click(screen.getByRole('button', { name: 'Back to Materials' }))
		await screen.findByRole('button', { name: /BrakeDisc/ })
		expect(store.get(materialPreviewAtom)).toBeNull()
		expect(store.get(materialsAtom)).toEqual([])
	})

	it('says when the model could not be updated with the edits', async () => {
		const edits = [
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0 }
		]
		renderPanel((store) => {
			store.set(materialsAtom, edits)
			store.set(optimizationRuntimeAtom, (prev) => ({
				...prev,
				failedMaterials: edits
			}))
		})
		expect(
			screen.getByText(/could not be updated with these edits/)
		).toBeTruthy()
		await openDisc()
		expect(screen.getByRole('status').textContent).toMatch(/Not on the model/)
	})

	it("refuses a material a saved source's edits cannot tell apart", async () => {
		sourceMaterials.byFingerprint = false
		sourceMaterials.current = [disc, { ...disc, index: 1, fingerprint: 'c3' }]
		renderPanel((store) =>
			store.set(materialsAtom, [
				{ name: 'BrakeDisc', index: 7, fingerprint: 'a1', metallic: 0 }
			])
		)
		expect(screen.getByText(/keeps no original/)).toBeTruthy()
		// The pass applies the edit to neither, so no row claims it.
		expect(
			screen.getAllByRole('button', { name: /BrakeDisc/ })[0].textContent
		).not.toContain('edit')
		// Nothing to check where nothing can be edited.
		expect(
			screen.getAllByRole('button', { name: /BrakeDisc/ })[0].textContent
		).not.toContain('to check')
		// Nor can it be ticked to edit with others.
		expect(
			screen
				.getAllByRole('checkbox', { name: 'Select BrakeDisc' })[0]
				.hasAttribute('disabled')
		).toBe(true)
		fireEvent.click(screen.getAllByRole('button', { name: /BrakeDisc/ })[0])
		expect(await screen.findByText(/shares its name/)).toBeTruthy()
		expect(screen.queryByRole('slider')).toBeNull()
		cleanup()

		// Two edits for one material in a saved model: neither applies.
		sourceMaterials.current = [disc]
		renderPanel((store) =>
			store.set(materialsAtom, [
				{ name: 'BrakeDisc', index: 0, fingerprint: '', metallic: 0 },
				{ name: 'BrakeDisc', index: 2, fingerprint: '', roughness: 1 }
			])
		)
		await openDisc()
		expect(screen.getByText(/shares its name/)).toBeTruthy()
	})

	it("edits a saved source's edit where the pass recorded it", async () => {
		sourceMaterials.byFingerprint = false
		sourceMaterials.current = [disc]
		const store = renderPanel((store) =>
			store.set(materialsAtom, [
				{ name: 'BrakeDisc', index: 7, fingerprint: 'a1', metallic: 0 }
			])
		)
		await openDisc()
		fireEvent.click(screen.getByRole('button', { name: /Reset metallic/ }))
		expect(store.get(materialsAtom)).toEqual([])
	})

	it('refuses a first edit on a saved source by a name that repeats', async () => {
		sourceMaterials.byFingerprint = false
		sourceMaterials.current = [disc, { ...disc, index: 1, fingerprint: 'c3' }]
		renderPanel()
		fireEvent.click(screen.getAllByRole('button', { name: /BrakeDisc/ })[0])
		expect(await screen.findByText(/shares its name/)).toBeTruthy()
	})

	it("points a row's material out on the model while the row is pointed at", () => {
		const store = renderPanel()
		const row = screen.getByRole('button', { name: /Unnamed material 2/ })
		fireEvent.pointerEnter(row.parentElement as Element)
		expect(store.get(materialHighlightAtom)).toBe(1)
		fireEvent.pointerLeave(row.parentElement?.parentElement as Element)
		expect(store.get(materialHighlightAtom)).toBeNull()
		fireEvent.focus(row)
		expect(store.get(materialHighlightAtom)).toBe(1)
	})

	it('opens a material picked on the model', async () => {
		const store = renderPanel()
		act(() => store.set(materialPickAtom, { place: 0 }))
		expect(
			await screen.findByRole('heading', { name: 'BrakeDisc' })
		).toBeTruthy()
		// Taken, so the tool does not open it again when reopened.
		expect(store.get(materialPickAtom)).toBeNull()
	})

	it('opens a material picked before the tool opened', async () => {
		const store = renderPanel((store) =>
			store.set(materialPickAtom, { place: 0 })
		)
		expect(
			await screen.findByRole('heading', { name: 'BrakeDisc' })
		).toBeTruthy()
		expect(store.get(materialPickAtom)).toBeNull()
	})

	it("clears the ticks when the source's materials change", () => {
		const { rerender } = render(
			<Provider store={createStore()}>
				<MaterialsSettings />
			</Provider>
		)
		fireEvent.click(screen.getByRole('checkbox', { name: 'Select BrakeDisc' }))
		expect(screen.getByText('1 selected')).toBeTruthy()
		sourceMaterials.current = [disc, { ...unnamed, fingerprint: 'c3' }]
		rerender(
			<Provider store={createStore()}>
				<MaterialsSettings />
			</Provider>
		)
		expect(screen.queryByText('1 selected')).toBeNull()
	})

	it("puts out a row's light when the row opens its material", async () => {
		const store = renderPanel()
		const row = screen.getByRole('button', { name: /BrakeDisc/ })
		fireEvent.focus(row)
		expect(store.get(materialHighlightAtom)).toBe(0)
		await openDisc()
		expect(store.get(materialHighlightAtom)).toBeNull()
	})

	it('says which values look wrong, and applies a fix as one edit', async () => {
		const store = renderPanel()
		// The disc is a dark metal, as the F40's files have it.
		expect(
			screen.getByRole('button', { name: /BrakeDisc/ }).textContent
		).toContain('1 to check')
		await openDisc()
		expect(screen.getByText(/Too dark for a metal/)).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Make it non-metal' }))
		expect(store.get(materialsAtom)).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0 }
		])
		expect(screen.queryByText(/Too dark for a metal/)).toBeNull()
	})

	it('edits ticked materials together: mixed values, one write for all', async () => {
		const tire = {
			...disc,
			index: 1,
			name: 'Tires',
			fingerprint: 'b2',
			metallic: 0.76
		}
		sourceMaterials.current = [disc, tire]
		const store = renderPanel()
		fireEvent.click(screen.getByRole('checkbox', { name: 'Select BrakeDisc' }))
		fireEvent.click(screen.getByRole('checkbox', { name: 'Select Tires' }))
		expect(screen.getByText('2 selected')).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
		await screen.findByRole('heading', { name: '2 materials' })

		const metallic = screen.getByRole('slider', { name: 'Metallic' })
		expect(metallic.getAttribute('aria-valuetext')).toBe('Mixed')
		const writes: unknown[] = []
		store.sub(materialsAtom, () => writes.push(store.get(materialsAtom)))
		// One change, both materials, one write (one undo step).
		fireEvent.keyDown(metallic, { key: 'Home' })
		expect(writes).toHaveLength(1)
		expect(store.get(materialsAtom)).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', metallic: 0 },
			{ name: 'Tires', index: 1, fingerprint: 'b2', metallic: 0 }
		])
		// A preset is a partial edit on each, in one write too.
		fireEvent.click(screen.getByRole('button', { name: 'Rubber' }))
		expect(writes).toHaveLength(2)
		expect(store.get(materialsAtom)).toEqual([
			{
				name: 'BrakeDisc',
				index: 0,
				fingerprint: 'a1',
				metallic: 0,
				roughness: 0.9
			},
			{
				name: 'Tires',
				index: 1,
				fingerprint: 'b2',
				metallic: 0,
				roughness: 0.9
			}
		])
	})

	it("copies one material's edits and pastes them on others", async () => {
		const tire = { ...disc, index: 1, name: 'Tires', fingerprint: 'b2' }
		sourceMaterials.current = [disc, tire]
		const store = renderPanel((store) =>
			store.set(materialsAtom, [
				{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', roughness: 0.6 }
			])
		)
		await openDisc()
		fireEvent.click(screen.getByRole('button', { name: 'Copy edits' }))
		expect(store.get(materialClipboardAtom)).toEqual({ roughness: 0.6 })
		fireEvent.click(screen.getByRole('button', { name: 'Back to Materials' }))
		fireEvent.click(
			await screen.findByRole('checkbox', { name: 'Select Tires' })
		)
		fireEvent.click(screen.getByRole('button', { name: 'Paste edits' }))
		expect(store.get(materialsAtom)).toEqual([
			{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', roughness: 0.6 },
			{ name: 'Tires', index: 1, fingerprint: 'b2', roughness: 0.6 }
		])
	})

	it('says where ticked materials differ, and opens no typed entry on a mixed value', async () => {
		const tire = {
			...disc,
			index: 1,
			name: 'Tires',
			fingerprint: 'b2',
			metallic: 0.76,
			doubleSided: true
		}
		sourceMaterials.current = [disc, tire]
		renderPanel()
		fireEvent.click(screen.getByRole('checkbox', { name: 'Select BrakeDisc' }))
		fireEvent.click(screen.getByRole('checkbox', { name: 'Select Tires' }))
		fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
		await screen.findByRole('heading', { name: '2 materials' })
		fireEvent.keyDown(screen.getByRole('slider', { name: 'Metallic' }), {
			key: 'Enter'
		})
		expect(screen.queryByRole('textbox', { name: 'Metallic value' })).toBeNull()
		expect(
			screen.getByText(/Mixed: a change sets it on every one/)
		).toBeTruthy()
	})

	it('replaces one preset with another rather than stacking them', async () => {
		const store = renderPanel()
		await openDisc()
		fireEvent.click(screen.getByRole('button', { name: 'Glass' }))
		fireEvent.click(screen.getByRole('button', { name: 'Rubber' }))
		expect(store.get(materialsAtom)).toEqual([
			{
				name: 'BrakeDisc',
				index: 0,
				fingerprint: 'a1',
				metallic: 0,
				roughness: 0.9
			}
		])
	})

	it('moves between rows with the arrow keys from a checkbox too', () => {
		renderPanel()
		fireEvent.keyDown(
			screen.getByRole('checkbox', { name: 'Select BrakeDisc' }),
			{
				key: 'ArrowDown'
			}
		)
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: /Unnamed material 2/ })
		)
	})

	it('counts a tick for nothing once its row can no longer be edited', () => {
		const store = renderPanel()
		fireEvent.click(screen.getByRole('checkbox', { name: 'Select BrakeDisc' }))
		expect(screen.getByText('1 selected')).toBeTruthy()
		// Two edits now claim the disc, so neither applies and it is refused.
		act(() =>
			store.set(materialsAtom, [
				{ name: 'BrakeDisc', index: 0, fingerprint: '', metallic: 0 },
				{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', roughness: 1 }
			])
		)
		expect(screen.queryByText('1 selected')).toBeNull()
	})

	it('says a preset sets its fields and hands the rest back to the model', async () => {
		const store = renderPanel((store) =>
			store.set(materialsAtom, [
				{
					name: 'BrakeDisc',
					index: 0,
					fingerprint: 'a1',
					alphaMode: 'BLEND',
					opacity: 0.5
				}
			])
		)
		await openDisc()
		expect(screen.getByText(/goes back to the model's/)).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Rubber' }))
		expect(store.get(materialsAtom)).toEqual([
			{
				name: 'BrakeDisc',
				index: 0,
				fingerprint: 'a1',
				metallic: 0,
				roughness: 0.9
			}
		])
	})

	describe('the preset grid', () => {
		const pressed = () =>
			within(screen.getByRole('group', { name: 'Presets' }))
				.getAllByRole('button')
				.filter((button) => button.getAttribute('aria-pressed') === 'true')
				.map((button) => button.textContent)

		it('shows each preset as its sphere, and marks the one the values are', async () => {
			renderPanel()
			await openDisc()
			const group = screen.getByRole('group', { name: 'Presets' })
			expect(within(group).getAllByRole('button')).toHaveLength(6)
			expect(group.querySelector('img')?.getAttribute('src')).toMatch(
				/presets\/rubber\.webp/
			)
			expect(pressed()).toEqual([])
			fireEvent.click(within(group).getByRole('button', { name: 'Car paint' }))
			expect(pressed()).toEqual(['Car paint'])
			// Moved off the preset, it is no longer the current one.
			fireEvent.keyDown(screen.getByRole('slider', { name: 'Roughness' }), {
				key: 'ArrowRight'
			})
			expect(pressed()).toEqual([])
		})

		it('marks a preset for several materials only when every one is it', async () => {
			const store = renderPanel((store) =>
				store.set(materialsAtom, [
					{
						name: 'BrakeDisc',
						index: 0,
						fingerprint: 'a1',
						metallic: 0,
						roughness: 0.4
					}
				])
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select BrakeDisc' })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select Unnamed material 2' })
			)
			fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
			await screen.findByRole('heading', { name: '2 materials' })
			expect(pressed()).toEqual([])
			fireEvent.click(screen.getByRole('button', { name: 'Plastic' }))
			expect(pressed()).toEqual(['Plastic'])
			expect(store.get(materialsAtom)).toHaveLength(2)
		})
	})

	describe('sections', () => {
		const follows = (node: Node, selector: string) =>
			[...document.querySelectorAll(selector)].filter(
				(other) =>
					node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING
			)
		const precedes = (node: Node, selector: string) =>
			[...document.querySelectorAll(selector)].filter(
				(other) =>
					node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING
			)
		/** The field a warning sits above, and the section it sits in. */
		const placeOf = (reason: RegExp) => {
			const notice = screen.getByText(reason)
			return [
				precedes(notice, 'h3').at(-1)?.textContent,
				follows(notice, 'label')[0]?.textContent
			]
		}
		const headings = () =>
			screen
				.getAllByRole('heading', { level: 3 })
				.filter((h) => !h.hasAttribute('data-drill-down-heading'))
				.map((h) => h.textContent)
		const edit =
			(patch: Partial<MaterialOverride>) =>
			(store: ReturnType<typeof createStore>) =>
				store.set(materialsAtom, [
					{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', ...patch }
				])

		it('groups the values by what they drive, coating and emission only once used', async () => {
			renderPanel()
			await openDisc()
			expect(headings()).toEqual([
				'Look',
				'Surface',
				'Transparency',
				'Shadows and sides'
			])
			expect(screen.queryByRole('slider', { name: 'Clearcoat' })).toBeNull()
			expect(screen.queryByLabelText('Emission')).toBeNull()
			expect(screen.getByRole('button', { name: 'Add coating' })).toBeTruthy()
			expect(screen.getByRole('button', { name: 'Add emission' })).toBeTruthy()
		})

		it('shows coating and emission for a material that uses them', async () => {
			sourceMaterials.current = [
				{ ...disc, clearcoat: 0.5, emissive: [1, 0, 0] },
				unnamed
			]
			renderPanel()
			await openDisc()
			expect(headings()).toEqual([
				'Look',
				'Surface',
				'Coating',
				'Transparency',
				'Emission',
				'Shadows and sides'
			])
			expect(screen.queryByRole('button', { name: /^Add / })).toBeNull()
		})

		it('shows a section a texture drives, even at a factor of 0', async () => {
			sourceMaterials.textures = [
				{
					clearcoat: {
						image: 0,
						texCoord: 0,
						mimeType: 'image/png',
						name: 'c'
					},
					emissive: { image: 0, texCoord: 0, mimeType: 'image/png', name: 'e' }
				}
			]
			renderPanel()
			await openDisc()
			expect(headings()).toContain('Coating')
			expect(headings()).toContain('Emission')
		})

		it('opens an added section without writing an edit', async () => {
			const store = renderPanel()
			await openDisc()
			fireEvent.click(screen.getByRole('button', { name: 'Add coating' }))
			fireEvent.click(screen.getByRole('button', { name: 'Add emission' }))
			expect(headings()).toContain('Coating')
			expect(headings()).toContain('Emission')
			expect(screen.getByRole('slider', { name: 'Clearcoat' })).toBeTruthy()
			expect(store.get(materialsAtom)).toEqual([])
			expect(
				(
					screen.getByRole('button', {
						name: 'Copy edits'
					}) as HTMLButtonElement
				).disabled
			).toBe(true)
			expect(
				screen.queryByRole('button', { name: 'Reset material' })
			).toBeNull()
		})

		it('opens Coating when a preset sets one', async () => {
			renderPanel()
			await openDisc()
			fireEvent.click(screen.getByRole('button', { name: 'Car paint' }))
			expect(headings()).toContain('Coating')
		})

		it('moves focus into a section it adds', async () => {
			renderPanel()
			await openDisc()
			const sectionOf = (title: string) =>
				screen.getByRole('heading', { name: title }).closest('[tabindex="-1"]')
			fireEvent.click(screen.getByRole('button', { name: 'Add coating' }))
			expect(document.activeElement).toBe(sectionOf('Coating'))
			fireEvent.click(screen.getByRole('button', { name: 'Add emission' }))
			expect(document.activeElement).toBe(sectionOf('Emission'))
		})

		it('shows Coating for a clearcoat roughness texture alone', async () => {
			sourceMaterials.textures = [
				{
					clearcoatRoughness: {
						image: 0,
						texCoord: 0,
						mimeType: 'image/png',
						name: 'r'
					}
				}
			]
			renderPanel()
			await openDisc()
			expect(headings()).toContain('Coating')
		})

		it('counts a texture on any of several materials edited together', async () => {
			sourceMaterials.textures = [
				{ normal: { image: 1, texCoord: 0, mimeType: 'image/png', name: 'n' } },
				{
					emissive: { image: 0, texCoord: 0, mimeType: 'image/png', name: 'e' }
				}
			]
			renderPanel()
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select BrakeDisc' })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select Unnamed material 2' })
			)
			fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
			await screen.findByRole('heading', { name: '2 materials' })
			expect(headings()).toContain('Emission')
			// Chips stay one material's: several show none, nor a Normal row.
			expect(document.querySelector('[data-texture-chip]')).toBeNull()
			expect(screen.queryByText('Normal')).toBeNull()
		})

		it('keeps an open section while its value is set to 0', async () => {
			sourceMaterials.current = [{ ...disc, clearcoat: 0.5 }, unnamed]
			const store = renderPanel()
			await openDisc()
			fireEvent.keyDown(screen.getByRole('slider', { name: 'Clearcoat' }), {
				key: 'Home'
			})
			expect(store.get(materialsAtom)).toEqual([
				{ name: 'BrakeDisc', index: 0, fingerprint: 'a1', clearcoat: 0 }
			])
			expect(headings()).toContain('Coating')
		})

		it("resets and copies a hidden section's edit", async () => {
			// What a preset writes on a part with no coating: clearcoat 0.
			const store = renderPanel(edit({ clearcoat: 0 }))
			await openDisc()
			expect(headings()).not.toContain('Coating')
			fireEvent.click(screen.getByRole('button', { name: 'Copy edits' }))
			expect(store.get(materialClipboardAtom)).toEqual({ clearcoat: 0 })
			fireEvent.click(screen.getByRole('button', { name: 'Reset material' }))
			expect(store.get(materialsAtom)).toEqual([])
		})

		it('shows a section for several materials when any one of them uses it', async () => {
			sourceMaterials.current = [disc, { ...unnamed, clearcoat: 1 }]
			renderPanel()
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select BrakeDisc' })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select Unnamed material 2' })
			)
			fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
			await screen.findByRole('heading', { name: '2 materials' })
			expect(headings()).toContain('Coating')
			expect(headings()).not.toContain('Emission')
		})

		it('puts each warning just above the value it names', async () => {
			renderPanel(edit({ roughness: 0.01 }))
			await openDisc()
			expect(placeOf(/Too dark for a metal/)).toEqual([
				'Surface',
				MATERIAL_FIELD_LABELS.baseColor
			])
			expect(placeOf(/smoother than polished chrome/)).toEqual([
				'Surface',
				MATERIAL_FIELD_LABELS.roughness
			])
			cleanup()
			renderPanel(edit({ alphaMode: 'BLEND', opacity: 0 }))
			await openDisc()
			expect(placeOf(/draws nothing/)).toEqual([
				'Transparency',
				MATERIAL_FIELD_LABELS.opacity
			])
		})

		it('shows the normal texture in Surface only when there is one', async () => {
			renderPanel()
			await openDisc()
			expect(screen.queryByText('Normal')).toBeNull()
			cleanup()
			sourceMaterials.textures = [
				{
					normal: {
						image: 0,
						texCoord: 0,
						mimeType: 'image/png',
						name: 'n.png'
					}
				}
			]
			renderPanel()
			await openDisc()
			const normal = screen.getByRole('img', { name: 'Normal texture: n.png' })
			expect(precedes(normal, 'h3').at(-1)?.textContent).toBe('Surface')
		})
	})

	describe("a preset and the model's metal and roughness texture", () => {
		const orm = {
			image: 2,
			texCoord: 0,
			mimeType: 'image/png',
			name: 'Disc_orm.png'
		}
		/** The disc with a packed texture its metal and roughness read. */
		const texturedDisc = () => {
			sourceMaterials.current = [
				{ ...disc, textures: { ...disc.textures, metallicRoughness: true } },
				unnamed
			]
			sourceMaterials.textures = [{ metallicRoughness: orm, occlusion: orm }]
		}
		const keep = () => screen.getByRole('switch', { name: 'Keep texture' })

		it('replaces it by default where the original is kept', async () => {
			texturedDisc()
			const store = renderPanel()
			await openDisc()
			expect(keep().getAttribute('aria-checked')).toBe('true')
			fireEvent.click(screen.getByRole('button', { name: 'Polished metal' }))
			expect(store.get(materialsAtom)[0].removeTextures).toEqual([
				'metallicRoughness'
			])
			expect(keep().getAttribute('aria-checked')).toBe('false')
			expect(
				screen.getByText(/Replaces the model's metal and roughness/)
			).toBeTruthy()
			// Keep takes the removal back, and only it.
			fireEvent.click(keep())
			expect(store.get(materialsAtom)[0]).not.toHaveProperty('removeTextures')
			expect(store.get(materialsAtom)[0].roughness).toBe(0.08)
		})

		it('keeps it by default without an original, and warns when replaced', async () => {
			texturedDisc()
			sourceMaterials.byFingerprint = false
			const store = renderPanel()
			await openDisc()
			fireEvent.click(screen.getByRole('button', { name: 'Polished metal' }))
			expect(store.get(materialsAtom)[0]).not.toHaveProperty('removeTextures')
			expect(screen.queryByText(/cannot be brought back/)).toBeNull()
			fireEvent.click(keep())
			expect(store.get(materialsAtom)[0].removeTextures).toEqual([
				'metallicRoughness'
			])
			expect(screen.getByText(/cannot be brought back/)).toBeTruthy()
		})

		it('says the studio finish is made again', async () => {
			texturedDisc()
			renderPanel((store) => {
				store.set(lightingAtom, { occlusion: { mode: 'baked' } })
				store.set(materialsAtom, [
					{
						name: 'BrakeDisc',
						index: 0,
						fingerprint: 'a1',
						removeTextures: ['metallicRoughness']
					}
				])
			})
			await openDisc()
			expect(screen.getByText(/studio finish is made again/)).toBeTruthy()
		})

		it('reads the choice from the materials that have the texture when several are open', async () => {
			// The first material has no texture; the second does.
			sourceMaterials.current = [
				disc,
				{ ...unnamed, textures: { ...disc.textures, metallicRoughness: true } }
			]
			const store = renderPanel((store) =>
				store.set(lightingAtom, { occlusion: { mode: 'baked' } })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select BrakeDisc' })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select Unnamed material 2' })
			)
			fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
			await screen.findByRole('heading', { name: '2 materials' })
			fireEvent.click(screen.getByRole('button', { name: 'Polished metal' }))
			const edits = store.get(materialsAtom)
			expect(edits.find(({ index }) => index === 0)).not.toHaveProperty(
				'removeTextures'
			)
			expect(edits.find(({ index }) => index === 1)?.removeTextures).toEqual([
				'metallicRoughness'
			])
			expect(keep().getAttribute('aria-checked')).toBe('false')
			expect(
				screen.getByText(/Replaces the model's metal and roughness/)
			).toBeTruthy()
			expect(screen.getByText(/studio finish is made again/)).toBeTruthy()
			expect(screen.queryByText(/Mixed: a change sets it/)).toBeNull()
		})

		it('says Mixed when materials with the texture choose differently', async () => {
			const withTexture = { ...disc.textures, metallicRoughness: true }
			sourceMaterials.current = [
				{ ...disc, textures: withTexture },
				{ ...unnamed, textures: withTexture }
			]
			renderPanel((store) =>
				store.set(materialsAtom, [
					{
						name: 'BrakeDisc',
						index: 0,
						fingerprint: 'a1',
						removeTextures: ['metallicRoughness']
					}
				])
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select BrakeDisc' })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select Unnamed material 2' })
			)
			fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
			await screen.findByRole('heading', { name: '2 materials' })
			expect(screen.getByText(/Mixed: a change sets it/)).toBeTruthy()
			expect(keep().getAttribute('aria-checked')).toBe('false')
		})

		it('offers no Keep for a material without the texture, nor records one', async () => {
			const store = renderPanel()
			await openDisc()
			expect(screen.queryByRole('switch', { name: 'Keep texture' })).toBeNull()
			fireEvent.click(screen.getByRole('button', { name: 'Polished metal' }))
			expect(store.get(materialsAtom)[0]).not.toHaveProperty('removeTextures')
		})

		it('stops claiming a replaced texture: no chip, and the packed image only for occlusion', async () => {
			texturedDisc()
			renderPanel((store) =>
				store.set(materialsAtom, [
					{
						name: 'BrakeDisc',
						index: 0,
						fingerprint: 'a1',
						removeTextures: ['metallicRoughness']
					}
				])
			)
			await openDisc()
			expect(document.querySelector('[data-texture-chip]')).toBeNull()
			fireEvent.click(screen.getByRole('button', { name: 'Textures, 1 image' }))
			await screen.findByRole('heading', { name: 'Textures' })
			expect(
				document.querySelector('[data-texture-image]')?.textContent
			).toContain('Occlusion')
			expect(
				document.querySelector('[data-texture-image]')?.textContent
			).not.toContain('Metal and roughness')
		})
	})

	describe('textures', () => {
		const png = (image: number, name: string, texCoord = 0) => ({
			image,
			texCoord,
			mimeType: image === 1 ? 'image/ktx2' : 'image/png',
			name
		})
		const chips = () =>
			[...document.querySelectorAll('[data-texture-chip]')].map((chip) =>
				chip.getAttribute('data-texture-chip')
			)

		it('shows a chip on exactly the values a texture drives', async () => {
			sourceMaterials.textures = [
				{
					baseColor: png(0, 'Disc_color.png'),
					metallicRoughness: png(2, 'Disc_orm.png', 1),
					occlusion: png(2, 'Disc_orm.png', 1)
				}
			]
			renderPanel()
			await openDisc()
			// Metal and roughness both scale the one packed image.
			expect(chips()).toEqual([
				'baseColor',
				'metallicRoughness',
				'metallicRoughness'
			])
			expect(
				screen.getByRole('img', { name: 'Base color texture: Disc_color.png' })
			).toBeTruthy()
			// The chip says it; the old lines are gone.
			expect(screen.queryByText(/Tints the model/)).toBeNull()
			expect(screen.queryByText(/Scales the model/)).toBeNull()
		})

		it('puts each chip inside the setting its image drives', async () => {
			sourceMaterials.textures = [
				{
					baseColor: png(0, 'Disc_color.png'),
					metallicRoughness: png(2, 'Disc_orm.png'),
					emissive: png(3, 'Disc_glow.png'),
					clearcoat: png(4, 'Disc_coat.png'),
					clearcoatRoughness: png(5, 'Disc_coat_rough.png')
				}
			]
			renderPanel()
			await openDisc()
			const placed = [...document.querySelectorAll('[data-texture-chip]')].map(
				(chip) => [
					chip.getAttribute('data-texture-chip'),
					chip.closest('.space-y-2')?.querySelector('label')?.textContent
				]
			)
			expect(placed).toEqual([
				['baseColor', MATERIAL_FIELD_LABELS.baseColor],
				['metallicRoughness', MATERIAL_FIELD_LABELS.metallic],
				['metallicRoughness', MATERIAL_FIELD_LABELS.roughness],
				['clearcoat', MATERIAL_FIELD_LABELS.clearcoat],
				['clearcoatRoughness', MATERIAL_FIELD_LABELS.clearcoatRoughness],
				['emissive', MATERIAL_FIELD_LABELS.emissive]
			])
		})

		it('shows no chip and no Textures row for a material without textures', async () => {
			renderPanel()
			await openDisc()
			expect(chips()).toEqual([])
			expect(screen.queryByRole('button', { name: /^Textures/ })).toBeNull()
		})

		it('draws no picture of a KTX2 texture, naming its format', async () => {
			sourceMaterials.textures = [{ baseColor: png(1, 'Disc_color') }]
			renderPanel()
			await openDisc()
			const chip = screen.getByRole('img', { name: /Base color texture/ })
			expect(chip.querySelector('img')).toBeNull()
			fireEvent.focus(chip)
			expect(
				(await screen.findAllByText(/Disc_color · 1024 × 1024 · UV 0 · KTX2/))
					.length
			).toBeGreaterThan(0)
		})

		it('lists each image once in the Textures view, with every slot it drives', async () => {
			sourceMaterials.textures = [
				{
					baseColor: png(0, 'Disc_color.png'),
					metallicRoughness: png(2, 'Disc_orm.png'),
					occlusion: png(2, 'Disc_orm.png')
				}
			]
			renderPanel()
			await openDisc()
			fireEvent.click(
				screen.getByRole('button', { name: 'Textures, 2 images' })
			)
			await screen.findByRole('heading', { name: 'Textures' })
			const rows = [...document.querySelectorAll('[data-texture-image]')]
			expect(rows.map((row) => row.textContent)).toEqual([
				'Disc_color.pngBase color2048 × 2048 · UV 0 · PNG',
				'Disc_orm.pngMetal and roughness, Occlusion2048 × 2048 · UV 0 · PNG'
			])
		})

		it('names every UV set that reads a shared image', async () => {
			sourceMaterials.textures = [
				{
					metallicRoughness: png(2, 'Disc_orm.png'),
					occlusion: png(2, 'Disc_orm.png', 1)
				}
			]
			renderPanel()
			await openDisc()
			fireEvent.click(screen.getByRole('button', { name: 'Textures, 1 image' }))
			await screen.findByRole('heading', { name: 'Textures' })
			expect(
				document.querySelector('[data-texture-image]')?.textContent
			).toContain('UV 0, 1')
		})

		it('shows no chips when several materials are edited together', async () => {
			sourceMaterials.textures = [
				{ baseColor: png(0, 'Disc_color.png') },
				{ baseColor: png(0, 'Disc_color.png') }
			]
			renderPanel()
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select BrakeDisc' })
			)
			fireEvent.click(
				screen.getByRole('checkbox', { name: 'Select Unnamed material 2' })
			)
			fireEvent.click(screen.getByRole('button', { name: 'Edit together' }))
			await screen.findByRole('heading', { name: '2 materials' })
			expect(chips()).toEqual([])
		})
	})
})

describe('Check UVs in the Materials tool', () => {
	it('gives the list way while the checker stands in for the materials', () => {
		const store = renderPanel()
		expect(
			screen.getByRole('button', { name: /BrakeDisc/ })
		).toBeInTheDocument()

		fireEvent.click(screen.getByRole('switch', { name: 'Check UVs' }))
		expect(screen.queryByRole('button', { name: /BrakeDisc/ })).toBeNull()
		expect(screen.getByText('Turn off Check UVs to edit.')).toBeInTheDocument()

		act(() => store.set(uvCheckAtom, null))
		expect(
			screen.getByRole('button', { name: /BrakeDisc/ })
		).toBeInTheDocument()
	})

	it('keeps its switch in reach where the model has no materials to list', () => {
		sourceMaterials.current = []
		renderPanel((store) => store.set(uvCheckAtom, 'layout'))
		expect(
			screen.getByRole('switch', { name: 'Check UVs' })
		).toBeInTheDocument()
		expect(
			screen.queryByText('This model has no materials of its own to edit.')
		).toBeNull()
	})
})

/*
  A model with variants carries materials only another variant puts on. The
  list is what the stage shows, so an edit is made on a part the author sees.
*/
describe('the Materials tool on a model with variants', () => {
	const velvet: MaterialDescription = {
		...disc,
		index: 2,
		name: 'Velvet',
		fingerprint: 'c3'
	}
	beforeEach(() => {
		sourceMaterials.current = [disc, unnamed, velvet]
		// Peacock puts Velvet on the part that shows the unnamed one.
		sourceMaterials.variants = {
			names: ['Peacock'],
			shown: new Map([
				[null, new Set([0, 1])],
				['Peacock', new Set([0, 2])]
			])
		}
	})

	const listedNames = () =>
		screen
			.getAllByRole('button')
			.map((button) => button.textContent ?? '')
			.filter((text) => /BrakeDisc|Velvet|Unnamed/i.test(text))

	it('lists the materials the stage shows, and none only another variant puts on', () => {
		renderPanel()

		expect(screen.queryByRole('button', { name: /Velvet/ })).toBeNull()
		expect(listedNames()).toHaveLength(2)
	})

	it('lists the variant’s materials while it is on the stage', async () => {
		const store = renderPanel()

		await act(async () =>
			store.set(stageMaterialVariantsAtom, {
				variant: 'Peacock',
				variants: ['Peacock']
			})
		)

		expect(screen.getByRole('button', { name: /Velvet/ })).toBeTruthy()
		expect(listedNames()).toHaveLength(2)
	})

	it('closes a material another variant takes off the model', async () => {
		const store = renderPanel((store) =>
			store.set(stageMaterialVariantsAtom, {
				variant: 'Peacock',
				variants: ['Peacock']
			})
		)
		fireEvent.click(screen.getByRole('button', { name: /Velvet/ }))
		await screen.findByRole('heading', { name: 'Velvet' })

		await act(async () =>
			store.set(stageMaterialVariantsAtom, {
				variant: null,
				variants: ['Peacock']
			})
		)

		await waitFor(() =>
			expect(screen.queryByRole('heading', { name: 'Velvet' })).toBeNull()
		)
		expect(screen.getByRole('button', { name: /BrakeDisc/ })).toBeTruthy()
	})

	it('marks the materials another variant swaps, and only those', () => {
		renderPanel()

		expect(
			screen.getByRole('button', { name: /Unnamed/ }).textContent
		).toContain('Per variant')
		expect(
			screen.getByRole('button', { name: /BrakeDisc/ }).textContent
		).not.toContain('Per variant')
	})

	it('chooses the variant on the stage at its top, and lists what it puts on', async () => {
		const store = renderPanel((store) =>
			store.set(stageMaterialVariantsAtom, {
				variant: null,
				variants: ['Peacock']
			})
		)

		fireEvent.click(screen.getByRole('radio', { name: 'Peacock' }))
		expect(store.get(materialVariantPreviewAtom)).toEqual({
			variant: 'Peacock'
		})
		// The stage reports the variant it now shows.
		await act(async () =>
			store.set(stageMaterialVariantsAtom, {
				variant: 'Peacock',
				variants: ['Peacock']
			})
		)

		expect(
			screen.getByRole('radio', { name: 'Peacock' }).getAttribute('data-state')
		).toBe('on')
		expect(screen.getByRole('button', { name: /Velvet/ })).toBeTruthy()
	})

	it('puts the stage back on the variant the scene opens on when Materials closes', () => {
		const store = createStore()
		store.set(stageMaterialVariantsAtom, {
			variant: 'Peacock',
			variants: ['Peacock']
		})
		store.set(materialVariantPreviewAtom, { variant: 'Peacock' })
		const { unmount } = render(
			<Provider store={store}>
				<MaterialsSettings />
			</Provider>
		)
		viewer.execute.mockClear()

		unmount()

		expect(store.get(materialVariantPreviewAtom)).toBeNull()
		expect(viewer.execute).toHaveBeenCalledWith({
			type: 'set_material_variant',
			variant: null
		})
	})
})
