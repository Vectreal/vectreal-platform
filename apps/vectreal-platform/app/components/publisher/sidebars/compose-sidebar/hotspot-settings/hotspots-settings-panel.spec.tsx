// @vitest-environment jsdom
/**
 * The panel's two contracts with state that outlives it: the click-to-place
 * arming it takes from an atom, and the playback order it writes back.
 *
 * The arming lives in an atom, which outlives the panel that set it. Switching
 * compose tools unmounts the panel without deselecting anything, so the canvas
 * stayed armed under a tool that shows no placement affordance at all - and the
 * next click anywhere on the model moved a hotspot the author was no longer
 * editing.
 */

import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react'
import { describeAnimationClips } from '@vctrl/core'
import { getDefaultStore } from 'jotai'
import { AnimationClip } from 'three'
import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest'

import { HOTSPOT_ARTWORK_MAX_BYTES } from '../../../../../lib/domain/scene/hotspot-artwork'
import {
	MAX_HOTSPOT_BODY_LENGTH,
	MAX_HOTSPOT_URL_LENGTH
} from '../../../../../lib/domain/scene/hotspot-urls'
import {
	cameraToolOpenRequestAtom,
	isClickToPlaceActiveAtom,
	openComposeToolAtom,
	processAtom,
	processInitialState
} from '../../../../../lib/stores/publisher-config-store'
import {
	activeHotspotIdAtom,
	cameraAtom,
	heldHotspotCardIdAtom,
	hotspotsAtom,
	presentationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { DynamicSidebar } from '../../dynamic-sidebar'
import HotspotsSettingsPanel from './hotspots-settings-panel'

import type { HotspotDefinition } from '@vctrl/core'

const store = getDefaultStore()

/** The editor's view, as the viewer would report it. Null when not mounted. */
const snapshot = vi.hoisted(() => ({
	current: null as null | {
		position: [number, number, number]
		rotation: [number, number, number]
		target: [number, number, number]
		fov: number
	}
}))

/** The loaded model's clips, which decide whether the clip picker is offered. */
const model = vi.hoisted(() => ({
	file: null as null | { animations: AnimationClip[] }
}))

vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({ file: model.file })
}))

/*
  Radix's `Select` measures and captures the pointer while its listbox is open,
  which jsdom does not implement.
*/
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

vi.mock('../../../publisher-viewer-capture-context', () => ({
	usePublisherViewerCapture: () => ({
		requestSceneCameraSnapshot: () => Promise.resolve(snapshot.current)
	})
}))

const hotspot: HotspotDefinition = {
	id: '00000000-0000-4000-8000-000000000001',
	name: 'Nose cone',
	worldPosition: [1, 2, 3],
	visible: true,
	internalOnly: false,
	occlusionEnabled: true,
	stylePreset: 'dot',
	linkedCameraId: 'hotspot-camera-1'
}

const arrange = () => {
	store.set(hotspotsAtom, [hotspot])
	store.set(activeHotspotIdAtom, hotspot.id)
	store.set(cameraAtom, {
		cameras: [
			{
				cameraId: 'hotspot-camera-1',
				kind: 'hotspot',
				name: 'Nose cone Camera'
			}
		]
	})
	store.set(isClickToPlaceActiveAtom, true)
}

/** A sequence of `count` markers, all in the playback order, numbered from zero. */
const sequence = (count: number): HotspotDefinition[] =>
	Array.from({ length: count }, (_, index) => ({
		...hotspot,
		id: `0000000${index}-0000-4000-8000-000000000001`,
		name: `Marker ${index + 1}`,
		sequenceIndex: index,
		linkedCameraId: undefined
	}))

const orderOfNames = () =>
	store
		.get(hotspotsAtom)
		.filter((entry) => entry.sequenceIndex !== undefined)
		.sort((a, b) => (a.sequenceIndex as number) - (b.sequenceIndex as number))
		.map((entry) => entry.name)

/**
 * The live announcement. Two regions are rendered and used alternately so a
 * repeated message still counts as a change, so the live one is whichever has
 * text.
 */
const announcement = () =>
	screen
		.getAllByRole('status')
		.map((region) => region.textContent)
		.filter(Boolean)
		.join('')

const handleFor = (name: string) =>
	screen.getByRole('button', { name: `Reorder ${name}` })

/** The buttons that open a marker, one per row in the list. */
const rowTriggers = () =>
	screen
		.getAllByRole('button')
		.filter((element) =>
			element.getAttribute('data-drill-down-trigger')?.startsWith('hotspot:')
		)

/**
 * Opens one of the selected marker's groups (Content, Appearance, Position)
 * and waits for it: the outgoing view finishes leaving before the next one
 * mounts, so the fields are not there synchronously.
 */
const openView = async (name: string) => {
	fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))
	await screen.findByRole('heading', { name })
}

beforeEach(() => {
	snapshot.current = null
	model.file = null
	store.set(hotspotsAtom, [])
	store.set(activeHotspotIdAtom, null)
	store.set(heldHotspotCardIdAtom, null)
	store.set(isClickToPlaceActiveAtom, false)
	store.set(cameraAtom, { cameras: [] })
})

describe('HotspotsSettingsPanel adding', () => {
	it('starts the new marker’s camera at the editor’s view', async () => {
		snapshot.current = {
			position: [4, 2, 6],
			rotation: [0.1, 0.2, 0],
			target: [0, 0.5, 0],
			fov: 42
		}
		render(<HotspotsSettingsPanel />)

		fireEvent.click(screen.getByRole('button', { name: 'Add marker' }))
		// Inside act: adding renders the list again once the marker lands.
		await act(() =>
			vi.waitFor(() => expect(store.get(hotspotsAtom)).toHaveLength(1))
		)

		const [added] = store.get(hotspotsAtom)
		const camera = store
			.get(cameraAtom)
			.cameras?.find((entry) => entry.cameraId === added.linkedCameraId)
		expect(camera).toMatchObject({ position: [4, 2, 6], fov: 42 })
		// Aimed at the marker wherever it is placed, so no target is captured.
		expect(camera).not.toHaveProperty('target')
		expect(camera).not.toHaveProperty('rotation')
	})

	it('still adds the marker when the viewer cannot report a view', async () => {
		render(<HotspotsSettingsPanel />)

		fireEvent.click(screen.getByRole('button', { name: 'Add marker' }))
		// Inside act: adding renders the list again once the marker lands.
		await act(() =>
			vi.waitFor(() => expect(store.get(hotspotsAtom)).toHaveLength(1))
		)

		const camera = store.get(cameraAtom).cameras?.[0]
		expect(camera).not.toHaveProperty('position')
	})
})

describe('HotspotsSettingsPanel arming', () => {
	/**
	 * Typing a coordinate is placing the marker, exactly as dragging it is, so it
	 * goes through the same paired edit: the hotspot moves and the camera it owns
	 * turns to keep looking at it. This was the last placement path that wrote
	 * only the hotspot, which would have left the sidebar quietly disagreeing
	 * with the canvas about where a viewpoint points.
	 */
	it('turns the hotspot’s own camera when an axis is typed', async () => {
		arrange()
		render(<HotspotsSettingsPanel />)
		await openView('Position')

		act(() => {
			fireEvent.change(screen.getByLabelText('X position'), {
				target: { value: '9' }
			})
		})

		expect(store.get(hotspotsAtom)[0].worldPosition).toEqual([9, 2, 3])
		expect(store.get(cameraAtom).cameras?.[0].target).toEqual([9, 2, 3])
	})

	/**
	 * Clearing the well and retyping is the only way to enter a negative
	 * coordinate, and it used to be impossible: the handler bailed on `NaN`
	 * without setting state, and React restored the previous number over the
	 * input on that same keystroke. The field now keeps the string it is being
	 * given, so an entry that is not yet a number can sit there until it is one.
	 */
	it('lets an axis be cleared and retyped as a negative', async () => {
		arrange()
		render(<HotspotsSettingsPanel />)
		await openView('Position')

		const field = screen.getByLabelText('X position') as HTMLInputElement

		act(() => {
			fireEvent.change(field, { target: { value: '' } })
		})

		// The old value must not have been written back over the empty field.
		expect(field.value).toBe('')

		act(() => {
			fireEvent.change(field, { target: { value: '-5' } })
		})

		expect(store.get(hotspotsAtom)[0].worldPosition).toEqual([-5, 2, 3])
	})

	it.each([
		['a lone minus', '-'],
		['a trailing decimal point', '1.'],
		['an empty well', '']
	])('does not write the old number back over %s', async (_label, entry) => {
		// A `type="number"` input reports `""` for any entry that is not yet a
		// number, these three included - which is exactly why the old handler,
		// bailing on `NaN`, let React restore the previous digits on that
		// keystroke. What matters is that the well does not refill itself.
		arrange()
		render(<HotspotsSettingsPanel />)
		await openView('Position')

		const field = screen.getByLabelText('X position') as HTMLInputElement

		act(() => {
			fireEvent.change(field, { target: { value: entry } })
		})

		// Both halves, rather than 'not the old value': a handler that wrote
		// some third thing into the field would pass a negative assertion while
		// still being wrong. A `type="number"` input reports '' for every
		// incomplete numeric entry, including a lone minus - that normalization
		// is the premise of the defect, not a contradiction of it.
		expect(field.value).toBe('')
		expect(store.get(hotspotsAtom)[0].worldPosition[0]).toBe(1)
	})

	it('commits a decimal typed through a trailing point', async () => {
		arrange()
		render(<HotspotsSettingsPanel />)
		await openView('Position')

		const field = screen.getByLabelText('X position') as HTMLInputElement

		act(() => {
			fireEvent.change(field, { target: { value: '1.' } })
			fireEvent.change(field, { target: { value: '1.5' } })
		})

		expect(store.get(hotspotsAtom)[0].worldPosition).toEqual([1.5, 2, 3])
	})

	it('leaves the committed position alone while the entry is incomplete', async () => {
		arrange()
		render(<HotspotsSettingsPanel />)
		await openView('Position')

		act(() => {
			fireEvent.change(screen.getByLabelText('X position'), {
				target: { value: '' }
			})
		})

		expect(store.get(hotspotsAtom)[0].worldPosition).toEqual([1, 2, 3])
	})

	it('shows the committed position again after an abandoned entry', async () => {
		arrange()
		render(<HotspotsSettingsPanel />)
		await openView('Position')

		const field = screen.getByLabelText('X position') as HTMLInputElement

		act(() => {
			fireEvent.change(field, { target: { value: '' } })
			fireEvent.blur(field)
		})

		expect(field.value).toBe('1')
	})

	it('disarms click-to-place when the panel unmounts', () => {
		arrange()
		const { unmount } = render(<HotspotsSettingsPanel />)

		expect(store.get(isClickToPlaceActiveAtom)).toBe(true)

		unmount()

		expect(store.get(isClickToPlaceActiveAtom)).toBe(false)
	})

	/**
	 * The selection is the other half of the same defect the arming cleanup was
	 * written for, one atom over: `activeHotspotIdAtom` is what puts the transform
	 * gizmo on the canvas, and it outlives the panel too. Closing the tool drawer
	 * left a gizmo floating over the model with no panel to explain it and no way
	 * to dismiss it short of reopening the tool.
	 */
	it('drops the selection when the panel unmounts', () => {
		arrange()
		const { unmount } = render(<HotspotsSettingsPanel />)

		expect(store.get(activeHotspotIdAtom)).toBe(hotspot.id)

		unmount()

		expect(store.get(activeHotspotIdAtom)).toBeNull()
	})

	/**
	 * The `act` is load-bearing, not ceremony. Setting the atom from outside it
	 * leaves the re-render deferred, and the assertion then passes only because
	 * some later call happens to flush it - which is what an incidental
	 * `rerender()` was doing here before.
	 */
	it('disarms click-to-place when the hotspot is deselected', () => {
		arrange()
		render(<HotspotsSettingsPanel />)

		expect(store.get(isClickToPlaceActiveAtom)).toBe(true)

		act(() => {
			store.set(activeHotspotIdAtom, null)
		})

		expect(store.get(isClickToPlaceActiveAtom)).toBe(false)
	})

	it('leaves the arming alone while a hotspot stays selected', () => {
		arrange()
		render(<HotspotsSettingsPanel />)

		// Settle every effect the mount queued: the deselect branch runs on mount
		// too, and would disarm here if it read the selection wrongly.
		act(() => {})

		expect(store.get(isClickToPlaceActiveAtom)).toBe(true)
	})
})

/**
 * The mobile sheet is modal and covers the stage, so nothing can be placed on
 * the model while it is open. The panel must not offer it there.
 */
describe('HotspotsSettingsPanel in the mobile sheet', () => {
	const renderIn = (isMobile: boolean) =>
		render(
			<DynamicSidebar
				open
				onOpenChange={() => undefined}
				isMobile={isMobile}
				title="Hotspots"
			>
				<HotspotsSettingsPanel />
			</DynamicSidebar>
		)

	it('offers placing on the model beside the canvas', async () => {
		arrange()
		renderIn(false)

		expect(
			await screen.findByRole('switch', { name: 'Place on model' })
		).toBeTruthy()
	})

	it('leaves placing on the model out of the sheet', async () => {
		arrange()
		renderIn(true)

		await screen.findByRole('switch', { name: 'Visible' })
		expect(screen.queryByRole('switch', { name: 'Place on model' })).toBeNull()
		expect(screen.getByText(/needs a wider screen/)).toBeTruthy()
	})
})

describe('HotspotsSettingsPanel selection', () => {
	/**
	 * Opening a marker is selecting it. Nothing else marks the row, so a view
	 * that opened without reaching the atom would leave the canvas gizmo
	 * pointed elsewhere.
	 */
	it('selects the hotspot whose row is opened', async () => {
		store.set(hotspotsAtom, sequence(2))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.click(rowTriggers()[1])
		})

		expect(store.get(activeHotspotIdAtom)).toBe(sequence(2)[1].id)
		expect(
			await screen.findByRole('heading', { name: 'Marker 2' })
		).toBeTruthy()
	})

	/**
	 * The first level is derived from the atom the canvas also writes, so a
	 * marker clicked in the scene opens here without touching the panel.
	 */
	it('opens the marker the canvas selects', async () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			store.set(activeHotspotIdAtom, sequence(3)[2].id)
		})

		expect(
			await screen.findByRole('heading', { name: 'Marker 3' })
		).toBeTruthy()
	})

	/**
	 * A marker opened from its row and then swapped for another on the canvas:
	 * Back belongs to the marker now on screen, not the row first opened.
	 */
	it('goes back to the row of the marker the canvas switched to', async () => {
		store.set(hotspotsAtom, sequence(2))
		render(<HotspotsSettingsPanel />)
		act(() => {
			fireEvent.click(rowTriggers()[0])
		})
		await screen.findByRole('heading', { name: 'Marker 1' })

		act(() => {
			store.set(activeHotspotIdAtom, sequence(2)[1].id)
		})
		await screen.findByRole('heading', { name: 'Marker 2' })
		fireEvent.click(screen.getByRole('button', { name: 'Back to Hotspots' }))

		await screen.findByRole('heading', { name: 'Markers' })
		expect(document.activeElement).toBe(rowTriggers()[1])
	})

	it('opens a marker at its top when the canvas comes back to it', async () => {
		store.set(hotspotsAtom, sequence(2))
		store.set(activeHotspotIdAtom, sequence(2)[0].id)
		render(<HotspotsSettingsPanel />)
		await openView('Content')

		act(() => {
			store.set(activeHotspotIdAtom, sequence(2)[1].id)
		})
		await screen.findByRole('heading', { name: 'Marker 2' })
		act(() => {
			store.set(activeHotspotIdAtom, sequence(2)[0].id)
		})

		expect(
			await screen.findByRole('heading', { name: 'Marker 1' })
		).toBeTruthy()
		expect(screen.queryByRole('heading', { name: 'Content' })).toBeNull()
	})

	it('deselects the marker when its view is left', async () => {
		store.set(hotspotsAtom, sequence(2))
		store.set(activeHotspotIdAtom, sequence(2)[0].id)
		render(<HotspotsSettingsPanel />)

		fireEvent.click(screen.getByRole('button', { name: 'Back to Hotspots' }))

		expect(store.get(activeHotspotIdAtom)).toBeNull()
		expect(await screen.findByRole('heading', { name: 'Markers' })).toBeTruthy()
	})

	/**
	 * `DynamicSidebar` already draws "Hotspots" and the tool's description above
	 * this panel, so a section of the same name printed the word twice.
	 */
	it('draws no heading of its own repeating the tool name', () => {
		store.set(hotspotsAtom, sequence(1))
		render(<HotspotsSettingsPanel />)

		expect(screen.queryByRole('heading', { name: 'Hotspots' })).toBeNull()
		expect(screen.getByRole('heading', { name: 'Markers' })).toBeTruthy()
	})

	it('lists a marker whose name is only spaces as unnamed', () => {
		// The save refuses that name as no name and sends the author looking
		// for this label, so a blank row would be one they could not find.
		store.set(hotspotsAtom, [{ ...hotspot, name: '   ', sequenceIndex: 0 }])
		render(<HotspotsSettingsPanel />)

		expect(screen.getByText('Unnamed hotspot')).toBeTruthy()
	})

	it('offers the image field only for a preset that needs one', async () => {
		store.set(hotspotsAtom, [{ ...hotspot, sequenceIndex: 0 }])
		store.set(activeHotspotIdAtom, hotspot.id)
		const { rerender } = render(<HotspotsSettingsPanel />)
		await openView('Appearance')

		expect(screen.queryByLabelText('Marker image file')).toBeNull()

		act(() => {
			store.set(hotspotsAtom, [
				{ ...hotspot, sequenceIndex: 0, stylePreset: 'image' }
			])
		})
		rerender(<HotspotsSettingsPanel />)

		expect(screen.getByLabelText('Marker image file')).toBeTruthy()
	})

	/**
	 * Artwork is uploaded, never linked: a linked address made every embed
	 * visitor's browser call a host the author chose.
	 */
	describe('the marker image', () => {
		const openAppearance = async (payloadUrl?: string) => {
			store.set(hotspotsAtom, [
				{ ...hotspot, sequenceIndex: 0, stylePreset: 'image', payloadUrl }
			])
			store.set(activeHotspotIdAtom, hotspot.id)
			render(<HotspotsSettingsPanel />)
			await openView('Appearance')
			return screen.getByLabelText('Marker image file') as HTMLInputElement
		}
		const pick = (input: HTMLInputElement, file: File) =>
			fireEvent.change(input, { target: { files: [file] } })
		const storedPayload = () => store.get(hotspotsAtom)[0].payloadUrl

		it('offers no address field to type into', async () => {
			await openAppearance()

			expect(screen.queryByRole('textbox', { name: /url/i })).toBeNull()
		})

		it('keeps a picked image on the marker as an inline image', async () => {
			const input = await openAppearance()

			pick(input, new File(['<svg/>'], 'pin.svg', { type: 'image/svg+xml' }))

			await waitFor(() =>
				expect(storedPayload()).toMatch(/^data:image\/svg\+xml;base64,/)
			)
			expect(screen.getByText('Uploaded image')).toBeTruthy()
		})

		it.each([
			['a file that is not an image', 'text/html', 10, /PNG, JPEG/],
			[
				'an image over the size cap',
				'image/png',
				HOTSPOT_ARTWORK_MAX_BYTES + 1,
				/under 2 MB/
			]
		])('refuses %s and says why', async (_label, type, size, reason) => {
			const input = await openAppearance()
			const file = new File(['x'], 'pin', { type })
			Object.defineProperty(file, 'size', { value: size })

			pick(input, file)

			expect(await screen.findByText(reason)).toBeTruthy()
			expect(storedPayload()).toBeUndefined()
		})

		it('takes a PNG too large to stay inline, for the save to upload', async () => {
			const input = await openAppearance()

			pick(
				input,
				new File(['x'.repeat(MAX_HOTSPOT_URL_LENGTH)], 'pin.png', {
					type: 'image/png'
				})
			)

			await waitFor(() =>
				expect(storedPayload()).toMatch(/^data:image\/png;base64,/)
			)
			expect(storedPayload()!.length).toBeGreaterThan(MAX_HOTSPOT_URL_LENGTH)
		})

		it('takes an SVG too large to stay inline, for the save to upload', async () => {
			const input = await openAppearance()

			pick(
				input,
				new File([`<svg>${'x'.repeat(8000)}</svg>`], 'pin.svg', {
					type: 'image/svg+xml'
				})
			)

			await waitFor(() =>
				expect(storedPayload()).toMatch(/^data:image\/svg\+xml;base64,/)
			)
			expect(screen.queryByText(/use a png/i)).toBeNull()
		})

		it('says so when the picked file cannot be read', async () => {
			const input = await openAppearance()
			const read = vi
				.spyOn(FileReader.prototype, 'readAsDataURL')
				.mockImplementation(function (this: FileReader) {
					this.onerror?.(new ProgressEvent('error') as never)
				})

			pick(input, new File(['png'], 'pin.png', { type: 'image/png' }))

			expect(await screen.findByText(/could not be read/i)).toBeTruthy()
			expect(storedPayload()).toBeUndefined()
			read.mockRestore()
		})

		it('names the host of a linked image saved before uploads, and replaces it', async () => {
			const input = await openAppearance('https://cdn.test/pin.png')

			expect(screen.getByText('Linked from cdn.test')).toBeTruthy()
			expect(screen.getByRole('button', { name: 'Replace image' })).toBeTruthy()

			pick(input, new File(['png'], 'pin.png', { type: 'image/png' }))

			await waitFor(() => expect(storedPayload()).toMatch(/^data:image\/png/))
		})

		it('removes the image', async () => {
			await openAppearance(
				'/api/scenes/33333333-3333-4333-8333-333333333333/assets/55555555-5555-4555-8555-555555555555'
			)

			expect(screen.getByText('Uploaded image')).toBeTruthy()
			expect(
				screen.queryByText(/saved before images were uploaded/i)
			).toBeNull()

			fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

			expect(storedPayload()).toBeUndefined()
			expect(screen.getByRole('button', { name: 'Upload image' })).toBeTruthy()
		})
	})
})

/**
 * The card on the canvas follows the Content view: the author sees the card
 * they are writing, and it closes when they move on.
 */
describe('HotspotsSettingsPanel card on the canvas', () => {
	const openMarker = () => {
		store.set(hotspotsAtom, [hotspot])
		store.set(activeHotspotIdAtom, hotspot.id)
		return render(<HotspotsSettingsPanel />)
	}

	it('holds no card at the marker’s top level', () => {
		openMarker()
		expect(store.get(heldHotspotCardIdAtom)).toBeNull()
	})

	it('holds the card of the marker whose content is open', async () => {
		openMarker()
		await openView('Content')
		expect(store.get(heldHotspotCardIdAtom)).toBe(hotspot.id)
	})

	it('lets go once the author goes back from the content', async () => {
		openMarker()
		await openView('Content')

		fireEvent.click(screen.getByRole('button', { name: /^Back to/ }))

		await waitFor(() => expect(store.get(heldHotspotCardIdAtom)).toBeNull())
	})

	it('lets go when the panel goes, as it does on a tool switch or preview', async () => {
		const { unmount } = openMarker()
		await openView('Content')

		unmount()

		expect(store.get(heldHotspotCardIdAtom)).toBeNull()
	})
})

describe('HotspotsSettingsPanel content', () => {
	const openEditor = async () => {
		store.set(hotspotsAtom, [hotspot])
		store.set(activeHotspotIdAtom, hotspot.id)
		render(<HotspotsSettingsPanel />)
		await openView('Content')
	}

	const stored = () => store.get(hotspotsAtom)[0]

	it('writes body text onto the marker being edited', async () => {
		await openEditor()

		fireEvent.change(screen.getByLabelText('Marker body'), {
			target: { value: 'Cast in one piece.' }
		})

		expect(stored().body).toBe('Cast in one piece.')
	})

	/**
	 * Clearing has to leave the field unset, not empty.
	 *
	 * An empty string is a different value from an absent one everywhere it
	 * lands: the dirty-check folds absent and null together and deliberately
	 * does not fold in the empty string, so a cleared body stored as `''`
	 * against a null column would report the scene changed on every load and
	 * offer a save that changes nothing.
	 */
	it('leaves the field unset when the author clears it', async () => {
		store.set(hotspotsAtom, [
			{ ...hotspot, body: 'Said something.', linkUrl: 'https://a.test' }
		])
		store.set(activeHotspotIdAtom, hotspot.id)
		render(<HotspotsSettingsPanel />)
		await openView('Content')

		fireEvent.change(screen.getByLabelText('Marker body'), {
			target: { value: '' }
		})
		fireEvent.change(screen.getByLabelText('Marker link'), {
			target: { value: '' }
		})

		expect(stored().body).toBeUndefined()
		expect(stored().linkUrl).toBeUndefined()
	})

	it('caps the body at the length the save parser will accept', async () => {
		await openEditor()

		expect(screen.getByLabelText('Marker body').getAttribute('maxlength')).toBe(
			String(MAX_HOTSPOT_BODY_LENGTH)
		)
	})

	/**
	 * The save answers a bad link by refusing the whole scene with a message
	 * naming an array index, which names neither the marker nor the field. So
	 * the panel has to say it where the field is.
	 */
	it('marks a link the save would refuse', async () => {
		await openEditor()
		const field = screen.getByLabelText('Marker link')

		fireEvent.change(field, { target: { value: 'http://a.test' } })

		expect(field.getAttribute('aria-invalid')).toBe('true')
		expect(screen.getByText(/must start with https/i)).toBeTruthy()
		// Named by the field, so a screen reader reaches it from the input.
		expect(field.getAttribute('aria-describedby')).toBe(
			screen.getByText(/must start with https/i).getAttribute('id')
		)
	})

	it('says nothing about an https link, or about no link at all', async () => {
		await openEditor()
		const field = screen.getByLabelText('Marker link')

		expect(screen.queryByText(/must start with https/i)).toBeNull()

		fireEvent.change(field, { target: { value: 'https://a.test/spec' } })

		expect(field.getAttribute('aria-invalid')).toBeNull()
		expect(screen.queryByText(/must start with https/i)).toBeNull()
	})

	it('stops complaining once the link is cleared again', async () => {
		await openEditor()
		const field = screen.getByLabelText('Marker link')

		fireEvent.change(field, { target: { value: 'javascript:alert(1)' } })
		expect(screen.getByText(/must start with https/i)).toBeTruthy()

		fireEvent.change(field, { target: { value: '' } })
		expect(screen.queryByText(/must start with https/i)).toBeNull()
	})
})

describe('HotspotsSettingsPanel ordering', () => {
	it('keeps the rows out of the tab order, so the handle is the one keyboard control', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		for (const row of screen.getAllByRole('listitem')) {
			expect(row).toHaveAttribute('tabindex', '-1')
		}
	})

	it('moves a marker one step down the sequence', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowDown' })
		})

		expect(orderOfNames()).toEqual(['Marker 2', 'Marker 1', 'Marker 3'])
	})

	it('moves between rows on Up and Down, across both groups, while a handle reorders', () => {
		store.set(hotspotsAtom, [
			...sequence(2),
			{
				...hotspot,
				id: '00000009-0000-4000-8000-000000000001',
				name: 'Loose marker',
				sequenceIndex: undefined,
				linkedCameraId: undefined
			}
		])
		render(<HotspotsSettingsPanel />)
		const [first, second, loose] = rowTriggers()
		act(() => first.focus())
		act(() => {
			fireEvent.keyDown(first, { key: 'ArrowDown' })
		})
		expect(document.activeElement).toBe(second)
		act(() => {
			fireEvent.keyDown(second, { key: 'ArrowDown' })
		})
		expect(document.activeElement).toBe(loose)
		// A handle's arrows move its row, and keep focus on the handle.
		const handle = handleFor('Marker 1')
		act(() => handle.focus())
		act(() => {
			fireEvent.keyDown(handle, { key: 'ArrowDown' })
		})
		expect(orderOfNames()).toEqual(['Marker 2', 'Marker 1'])
		expect(document.activeElement).toBe(handleFor('Marker 1'))
	})

	it('moves a marker one step up the sequence', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 3'), { key: 'ArrowUp' })
		})

		expect(orderOfNames()).toEqual(['Marker 1', 'Marker 3', 'Marker 2'])
	})

	/**
	 * Silence at an end is indistinguishable from a key that does nothing, so
	 * the refusal is spoken rather than swallowed.
	 */
	it('refuses a move at the ends, and says so', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowUp' })
		})

		expect(orderOfNames()).toEqual(['Marker 1', 'Marker 2', 'Marker 3'])
		expect(announcement()).toBe('Marker 1 is already first.')
	})

	/**
	 * "Position", not "step". The badge on a row is what a visitor is shown, and
	 * `resolveHotspotMarkers` ranks that over the markers a visitor can reach.
	 * This list is the authoring order and counts hidden members too, so one
	 * word for both would announce a number that is on screen nowhere.
	 */
	it('announces a move in authoring positions, not visitor steps', () => {
		const [first, second, third] = sequence(3)
		store.set(hotspotsAtom, [{ ...first, visible: false }, second, third])
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 3'), { key: 'ArrowUp' })
		})

		expect(announcement()).toBe('Marker 3 moved to position 2 of 3.')
	})

	it('sends a marker to the end of the sequence', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'End' })
		})

		expect(orderOfNames()).toEqual(['Marker 2', 'Marker 3', 'Marker 1'])
	})

	/**
	 * A reorder that leaves focus on the document body strands a keyboard user
	 * mid-sequence: the next arrow press goes nowhere and the list has to be
	 * tabbed back into. React keeps the node only while the key is the id.
	 */
	it('keeps focus on the handle it was moved with', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		const handle = handleFor('Marker 1')
		act(() => handle.focus())

		act(() => {
			fireEvent.keyDown(handle, { key: 'ArrowDown' })
		})

		expect(document.activeElement).toBe(handleFor('Marker 1'))
	})

	it('announces where the marker landed', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowDown' })
		})

		expect(announcement()).toBe('Marker 1 moved to position 2 of 3.')
	})

	/**
	 * A hidden marker is still in the sequence; it just carries no step, which
	 * is why its badge is a dash. Announcing that as "not in the sequence"
	 * contradicted both the group it sits in and its own switch.
	 */
	it('keeps a hidden marker in the sequence it belongs to', () => {
		const [first, second] = sequence(2)
		store.set(hotspotsAtom, [{ ...first, visible: false }, second])
		render(<HotspotsSettingsPanel />)

		const rows = screen.getAllByRole('listitem')

		expect(
			within(rows[0]).getByText(
				/in the sequence, no step in the published scene/
			)
		).toBeTruthy()
		expect(within(rows[0]).queryByText(/, not in the sequence/)).toBeNull()
	})

	/**
	 * "Hidden" is not the only reason a step is withheld: `resolveHotspotMarkers`
	 * also drops an editor-only marker. Saying "while hidden" for one whose
	 * "Visible to viewers" switch is on contradicts the switch.
	 */
	it('does not call an editor-only marker hidden', () => {
		const [first, second] = sequence(2)
		store.set(hotspotsAtom, [{ ...first, internalOnly: true }, second])
		render(<HotspotsSettingsPanel />)

		const rows = screen.getAllByRole('listitem')

		expect(within(rows[0]).getByText(/editor only/)).toBeTruthy()
		expect(within(rows[0]).queryByText(/hidden/)).toBeNull()
	})

	/**
	 * A live region speaks on mutation, and React bails out of an identical
	 * `setState`, so a refusal repeated verbatim used to speak once and then go
	 * quiet - the silence the refusal message exists to remove.
	 */
	it('repeats a refusal rather than falling silent', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		const slots = () =>
			screen.getAllByRole('status').map((region) => region.textContent)

		// Three, not two: the first attempt at this alternated a trailing
		// zero-width space, which saturates on the third repeat and goes silent
		// again. A two-press test could not see that.
		const seen: string[][] = []
		for (let press = 0; press < 3; press += 1) {
			act(() => {
				fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowUp' })
			})
			seen.push(slots())
			expect(announcement()).toBe('Marker 1 is already first.')
		}

		// Each press must land in a region that was empty, so every one of them
		// is an insertion rather than an unchanged node.
		expect(seen[0]).not.toEqual(seen[1])
		expect(seen[1]).not.toEqual(seen[2])
	})

	/**
	 * With one member `from` is always 0, so reading the end off the index
	 * announced "already first" for a press asking to go last.
	 */
	it('names the end the press was aiming for', () => {
		store.set(hotspotsAtom, sequence(1))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowDown' })
		})

		expect(announcement()).toBe('Marker 1 is already last.')
	})

	/**
	 * Two genuine moves that happen to cancel out. Both are edits, so both are
	 * announced - the drag-released-where-it-began case, which is not reachable
	 * from the keyboard, is pinned on `applySequenceMove` instead.
	 */
	it('returns a marker to where it started, announcing each leg', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowDown' })
		})
		expect(announcement()).toBe('Marker 1 moved to position 2 of 3.')

		act(() => {
			fireEvent.keyDown(handleFor('Marker 1'), { key: 'ArrowUp' })
		})
		expect(announcement()).toBe('Marker 1 moved to position 1 of 3.')
		expect(orderOfNames()).toEqual(['Marker 1', 'Marker 2', 'Marker 3'])
	})

	/**
	 * The step on the row is the step a visitor is shown, and `@vctrl/viewer`
	 * ranks among the markers a visitor can reach rather than printing the
	 * stored index. A hidden marker holding slot 0 must not push the first
	 * reachable one to "2".
	 */
	it('numbers the steps a visitor will actually see', () => {
		const [first, second] = sequence(2)
		store.set(hotspotsAtom, [{ ...first, visible: false }, second])
		render(<HotspotsSettingsPanel />)

		const rows = screen.getAllByRole('listitem')

		expect(within(rows[0]).queryByText('1')).toBeNull()
		expect(within(rows[1]).getByText('1')).toBeTruthy()
		// The hidden member shows a dash, and its name says why.
		expect(within(rows[0]).getByText('–')).toBeTruthy()
		expect(
			screen.getByRole('button', { name: /^Marker 1/ })
		).toHaveAccessibleName(
			expect.stringContaining('no step in the published scene')
		)
		expect(
			screen.getByRole('button', { name: /^Marker 2/ })
		).toHaveAccessibleName(expect.stringContaining(', step 1'))
	})

	/**
	 * Deleting removes a row, drops focus and renumbers every later step. A
	 * reorder one row up announces itself; saying nothing here read as an
	 * oversight rather than a decision.
	 */
	it('announces a deletion and what it left behind', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.click(screen.getByRole('button', { name: 'Delete Marker 2' }))
		})

		expect(announcement()).toBe(
			'Marker 2 deleted. 2 markers left in the sequence.'
		)
	})

	it('closes the gap a deleted marker leaves in the sequence', () => {
		store.set(hotspotsAtom, sequence(3))
		render(<HotspotsSettingsPanel />)

		act(() => {
			fireEvent.click(screen.getByRole('button', { name: 'Delete Marker 2' }))
		})

		expect(
			store.get(hotspotsAtom).map((entry) => [entry.name, entry.sequenceIndex])
		).toEqual([
			['Marker 1', 0],
			['Marker 3', 1]
		])
	})
})

/**
 * The linked camera is edited in the Camera tool, so the marker offers the way
 * there rather than a second set of camera controls.
 */
describe('HotspotsSettingsPanel linked camera', () => {
	// The default store outlives each test, and the link writes beyond the panel.
	afterEach(() => {
		store.set(cameraToolOpenRequestAtom, null)
		store.set(processAtom, processInitialState)
	})

	it('sends the author to the Camera tool to edit the linked camera', () => {
		arrange()
		render(<HotspotsSettingsPanel />)

		fireEvent.click(screen.getByRole('button', { name: /Open in Camera tool/ }))

		expect(store.get(openComposeToolAtom)).toBe('camera-controls')
		expect(store.get(cameraToolOpenRequestAtom)).toBe('hotspot-camera-1')
	})

	it('offers no Camera tool link for a marker without a camera', () => {
		arrange()
		store.set(hotspotsAtom, [{ ...hotspot, linkedCameraId: undefined }])
		render(<HotspotsSettingsPanel />)

		expect(
			screen.queryByRole('button', { name: /Open in Camera tool/ })
		).toBeNull()
	})
})

describe('HotspotsSettingsPanel linked animation', () => {
	const clips = () => [
		new AnimationClip('Open', 1, []),
		new AnimationClip('Close', 1, [])
	]
	const [openId, closeId] = describeAnimationClips(clips()).map(
		(clip) => clip.clipId
	)
	const picker = () =>
		screen.queryByRole('combobox', { name: 'Linked animation' })

	/*
	  By keyboard: Radix opens on pointerdown only for a real pointer event
	  carrying a `pointerType`, which jsdom does not synthesize.
	*/
	const openListbox = () => {
		fireEvent.keyDown(picker() as HTMLElement, { key: 'ArrowDown' })
		return screen.getByRole('listbox')
	}
	const linkedClip = () => store.get(hotspotsAtom)[0]?.linkedAnimationClipId

	it('is not offered on a model with no clips', () => {
		model.file = { animations: [] }
		arrange()
		render(<HotspotsSettingsPanel />)

		expect(picker()).toBeNull()
	})

	it('links the clip the author picks', () => {
		model.file = { animations: clips() }
		arrange()
		render(<HotspotsSettingsPanel />)

		const options = within(openListbox()).getAllByRole('option')
		expect(options.map((option) => option.textContent)).toEqual([
			'None',
			'Open',
			'Close'
		])

		fireEvent.keyDown(options[2], { key: 'Enter' })

		expect(linkedClip()).toBe(closeId)
	})

	it('unlinks on None', () => {
		model.file = { animations: clips() }
		arrange()
		store.set(hotspotsAtom, [{ ...hotspot, linkedAnimationClipId: openId }])
		render(<HotspotsSettingsPanel />)

		fireEvent.keyDown(within(openListbox()).getAllByRole('option')[0], {
			key: 'Enter'
		})

		expect(linkedClip()).toBeUndefined()
	})

	it('says so when the linked clip is no longer in the model', () => {
		model.file = { animations: clips() }
		arrange()
		store.set(hotspotsAtom, [
			{ ...hotspot, linkedAnimationClipId: 'removed-1a2b3c4d' }
		])
		render(<HotspotsSettingsPanel />)

		expect(picker()?.textContent).toBe('Clip no longer in model')
		// Still saved: the label explains the link, it does not clear it.
		expect(linkedClip()).toBe('removed-1a2b3c4d')
	})
})

/**
 * The fade and the click are asked together where the author lands after
 * creating a marker, so the inert default is a choice they can see.
 */
describe('HotspotsSettingsPanel behind the model', () => {
	it('writes both fields for the choice, and says what a visitor gets', () => {
		arrange()
		render(<HotspotsSettingsPanel />)

		expect(screen.getByText(/can’t be clicked/)).toBeTruthy()

		act(() => {
			fireEvent.click(
				screen.getByRole('switch', { name: 'Clickable while faded' })
			)
		})

		expect(store.get(hotspotsAtom)[0]).toMatchObject({
			occlusionEnabled: true,
			clickableWhenOccluded: true
		})
		expect(screen.getByText(/flies its camera round to it/)).toBeTruthy()

		act(() => {
			fireEvent.click(screen.getByRole('radio', { name: 'Show' }))
		})

		expect(store.get(hotspotsAtom)[0]).toMatchObject({
			occlusionEnabled: false,
			clickableWhenOccluded: false
		})
		// Nothing to make clickable once the marker no longer fades.
		expect(
			screen.queryByRole('switch', { name: 'Clickable while faded' })
		).toBeNull()

		// Fading again starts inert, not with the click it had before.
		act(() => {
			fireEvent.click(screen.getByRole('radio', { name: 'Fade' }))
		})

		expect(store.get(hotspotsAtom)[0]).toMatchObject({
			occlusionEnabled: true,
			clickableWhenOccluded: false
		})
		expect(
			screen
				.getByRole('switch', { name: 'Clickable while faded' })
				.getAttribute('aria-checked')
		).toBe('false')
	})
})

describe("the Hotspots tool, the way back from a hotspot's camera", () => {
	it('is offered only once a hotspot has its own camera', () => {
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front' },
				{ cameraId: 'back', name: 'Back' }
			]
		})
		render(<HotspotsSettingsPanel />)
		expect(
			screen.getByRole('switch', { name: /Back to scene view/ })
		).toBeDisabled()
	})

	it('hides it when switched off, in the setting What visitors see shares', () => {
		store.set(presentationAtom, (previous) => ({
			...previous,
			showSceneViewReturn: undefined
		}))
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front' },
				{ cameraId: 'knob-camera', kind: 'hotspot', name: 'Knob' }
			]
		})
		store.set(hotspotsAtom, [
			{
				id: 'knob',
				name: 'Knob',
				worldPosition: [0, 0, 0],
				linkedCameraId: 'knob-camera'
			} as never
		])
		render(<HotspotsSettingsPanel />)
		const toggle = screen.getByRole('switch', { name: /Back to scene view/ })
		expect(toggle).toBeChecked()
		fireEvent.click(toggle)
		expect(store.get(presentationAtom).showSceneViewReturn).toBe(false)
	})
})
