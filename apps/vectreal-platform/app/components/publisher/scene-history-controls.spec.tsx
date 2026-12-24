// @vitest-environment jsdom
/**
 * Undo and redo end to end over the real atoms: the recorder watching the
 * saved settings, the history store, and the header's controls with their
 * shortcut. What one step is lives in `scene-history.spec.ts`; this covers
 * that the pieces are wired to each other.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { useCallback } from 'react'
import { describe, expect, it } from 'vitest'

import { sceneMetaAtom } from '../../lib/stores/publisher-config-store'
import {
	amendSceneHistoryAtom,
	resetSceneHistoryAtom
} from '../../lib/stores/scene-history-store'
import {
	cameraAtom,
	hotspotsAtom,
	lightingAtom,
	lookThroughAtom,
	normalizationAtom,
	selectedCameraIdAtom
} from '../../lib/stores/scene-settings-store'
import {
	SceneHistoryControls,
	sceneHistoryShortcut
} from './scene-history-controls'
import {
	usePendingSceneEdit,
	useSceneHistoryRecorder
} from './use-scene-history-recorder'

import type { CameraProps, HotspotDefinition } from '@vctrl/core'

const twoCameras: CameraProps = {
	cameras: [
		{ cameraId: 'front', name: 'Front', kind: 'scene', initial: true },
		{ cameraId: 'side', name: 'Side', kind: 'scene' }
	]
}

function Publisher({ disabled = false }: { disabled?: boolean }) {
	useSceneHistoryRecorder()
	return (
		<>
			<input aria-label="Scene name" />
			<SceneHistoryControls disabled={disabled} />
		</>
	)
}

function arrange({ disabled = false } = {}) {
	const store = createStore()
	store.set(cameraAtom, twoCameras)
	store.set(normalizationAtom, (previous) => ({ ...previous, enabled: true }))
	store.set(resetSceneHistoryAtom)
	render(
		<Provider store={store}>
			<Publisher disabled={disabled} />
		</Provider>
	)
	return store
}

/** Lets the recorder take in what changed (it reads once per microtask). */
const settle = () => act(async () => {})

const undoButton = () => screen.getByRole('button', { name: /^Undo/ })
const redoButton = () => screen.getByRole('button', { name: /^Redo/ })

describe('scene history', () => {
	it('takes back a click that wrote several settings as one step, and puts it back', async () => {
		const store = arrange()
		const before = {
			lighting: store.get(lightingAtom),
			normalization: store.get(normalizationAtom)
		}

		act(() => {
			store.set(normalizationAtom, { ...before.normalization, enabled: false })
			store.set(hotspotsAtom, [{ id: 'a' } as HotspotDefinition])
		})
		await settle()

		expect(undoButton()).toHaveAccessibleName('Undo: Model size')
		expect(redoButton()).toBeDisabled()

		fireEvent.click(undoButton())
		expect(store.get(normalizationAtom)).toBe(before.normalization)
		expect(store.get(hotspotsAtom)).toEqual([])
		expect(
			screen.getAllByRole('status').map((region) => region.textContent)
		).toContain('Undone: Model size')
		expect(undoButton()).toBeDisabled()

		fireEvent.click(redoButton())
		expect(store.get(normalizationAtom).enabled).toBe(false)
		expect(store.get(hotspotsAtom)).toHaveLength(1)

		// Putting a step back is not a new edit.
		await settle()
		expect(undoButton()).toHaveAccessibleName('Undo: Model size')
		expect(redoButton()).toBeDisabled()
	})

	// The scene's name needs the room there. jsdom has no widths, so the class.
	it('waits for the first edit on a phone, and stays once all is undone', async () => {
		const store = arrange()
		const pair = () => undoButton().parentElement
		expect(pair()).toHaveClass('max-sm:hidden')

		act(() =>
			store.set(normalizationAtom, (previous) => ({
				...previous,
				enabled: false
			}))
		)
		await settle()
		expect(pair()).not.toHaveClass('max-sm:hidden')

		fireEvent.click(undoButton())
		expect(pair()).not.toHaveClass('max-sm:hidden')
	})

	it('makes one step of a drag, including the commit that lands after it lets go', async () => {
		const store = arrange()
		const original = store.get(lightingAtom)
		const intensity = (value: number) =>
			store.set(lightingAtom, (previous) => ({
				...previous,
				environment: { ...previous.environment, intensity: value }
			}))

		fireEvent.pointerDown(window)
		for (const value of [1.1, 1.4, 1.7]) {
			act(() => intensity(value))
			await settle()
		}
		fireEvent.pointerUp(window)
		act(() => intensity(1.9))
		await settle()

		fireEvent.click(undoButton())
		expect(store.get(lightingAtom)).toBe(original)
		expect(undoButton()).toBeDisabled()
	})

	it('keeps two clicks apart, even on the same setting', async () => {
		const store = arrange()
		for (const enabled of [false, true]) {
			fireEvent.pointerDown(window)
			fireEvent.pointerUp(window)
			act(() =>
				store.set(normalizationAtom, (previous) => ({ ...previous, enabled }))
			)
			await settle()
		}
		fireEvent.click(undoButton())
		expect(store.get(normalizationAtom).enabled).toBe(false)
	})

	it('puts back the thumbnail written with the opening camera', async () => {
		const store = arrange()
		act(() => {
			store.set(cameraAtom, {
				cameras: (twoCameras.cameras ?? []).map((camera) =>
					camera.cameraId === 'front' ? { ...camera, fov: 30 } : camera
				)
			})
			store.set(sceneMetaAtom, (previous) => ({
				...previous,
				thumbnailUrl: 'data:image/webp;base64,AAAA'
			}))
		})
		await settle()

		fireEvent.click(undoButton())
		expect(store.get(sceneMetaAtom).thumbnailUrl).toBe('')
		expect(store.get(cameraAtom)).toBe(twoCameras)
	})

	it('selects the default camera when an undo removes the selected one', async () => {
		const store = arrange()
		act(() => {
			store.set(cameraAtom, {
				cameras: [
					...(twoCameras.cameras ?? []),
					{ cameraId: 'detail', name: 'Detail', kind: 'scene' }
				]
			})
			store.set(selectedCameraIdAtom, 'detail')
		})
		await settle()

		fireEvent.click(undoButton())
		expect(store.get(selectedCameraIdAtom)).toBe('front')
	})

	it('does not make a step of a write that is not an edit', async () => {
		const store = arrange()
		act(() =>
			store.set(amendSceneHistoryAtom, (settings) => ({
				...settings,
				normalization: { ...settings.normalization, enabled: false }
			}))
		)
		await settle()
		expect(store.get(normalizationAtom).enabled).toBe(false)
		expect(undoButton()).toBeDisabled()
	})

	it('answers the shortcut outside a field, and leaves a field its own undo', async () => {
		const store = arrange()
		act(() =>
			store.set(normalizationAtom, (previous) => ({
				...previous,
				enabled: false
			}))
		)
		await settle()

		fireEvent.keyDown(screen.getByRole('textbox'), { key: 'z', metaKey: true })
		expect(store.get(normalizationAtom).enabled).toBe(false)

		fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
		expect(store.get(normalizationAtom).enabled).not.toBe(false)

		fireEvent.keyDown(document.body, {
			key: 'Z',
			metaKey: true,
			shiftKey: true
		})
		expect(store.get(normalizationAtom).enabled).toBe(false)
	})

	it('leaves keys pressed in a dialog to it, but not in the tool drawer', async () => {
		const store = arrange()
		act(() =>
			store.set(normalizationAtom, (previous) => ({
				...previous,
				enabled: false
			}))
		)
		await settle()
		render(
			<>
				<div role="dialog">
					<button type="button">In a dialog</button>
				</div>
				<div role="dialog" data-vaul-drawer="">
					<button type="button">In the tool drawer</button>
				</div>
			</>
		)

		fireEvent.keyDown(screen.getByRole('button', { name: 'In a dialog' }), {
			key: 'z',
			metaKey: true
		})
		expect(store.get(normalizationAtom).enabled).toBe(false)

		fireEvent.keyDown(
			screen.getByRole('button', { name: 'In the tool drawer' }),
			{ key: 'z', metaKey: true }
		)
		expect(store.get(normalizationAtom).enabled).toBe(true)
	})

	it('takes back an edit a panel still holds back, not the step before it', async () => {
		const store = arrange()
		act(() =>
			store.set(cameraAtom, { cameras: twoCameras.cameras?.slice(0, 1) })
		)
		await settle()
		let held: null | boolean = false
		function HoldingPanel() {
			usePendingSceneEdit(
				useCallback(() => {
					if (held === null) return
					store.set(normalizationAtom, (previous) => ({
						...previous,
						enabled: held!
					}))
					held = null
				}, [])
			)
			return null
		}
		render(
			<Provider store={store}>
				<HoldingPanel />
			</Provider>
		)

		fireEvent.click(undoButton())

		// The held edit landed and was taken back; the camera edit stays.
		expect(store.get(normalizationAtom).enabled).toBe(true)
		expect(store.get(cameraAtom).cameras).toHaveLength(1)
		expect(redoButton()).toHaveAccessibleName('Redo: Model size')
	})

	it('takes back all of a drag whose last value a panel held until Undo was clicked', async () => {
		const store = arrange()
		const original = store.get(lightingAtom)
		const intensity = (value: number) =>
			store.set(lightingAtom, (previous) => ({
				...previous,
				environment: { ...previous.environment, intensity: value }
			}))
		let held: null | number = 1.6
		function HoldingPanel() {
			usePendingSceneEdit(
				useCallback(() => {
					if (held === null) return
					intensity(held)
					held = null
				}, [])
			)
			return null
		}
		render(
			<Provider store={store}>
				<HoldingPanel />
			</Provider>
		)

		fireEvent.pointerDown(window)
		act(() => intensity(1.2))
		await settle()
		fireEvent.pointerUp(window)
		fireEvent.pointerDown(undoButton())
		fireEvent.pointerUp(undoButton())
		fireEvent.click(undoButton())

		expect(store.get(lightingAtom)).toBe(original)
		expect(undoButton()).toBeDisabled()
	})

	it('waits while a camera is looked through, whose Cancel is the undo there', async () => {
		const store = arrange()
		act(() =>
			store.set(normalizationAtom, (previous) => ({
				...previous,
				enabled: false
			}))
		)
		await settle()
		act(() =>
			store.set(lookThroughAtom, {
				cameraId: 'front',
				before: twoCameras.cameras![0],
				returnView: null,
				returnViewCameraId: 'front',
				returnViewMoved: false
			})
		)

		expect(undoButton()).toBeDisabled()
		fireEvent.keyDown(document.body, { key: 'z', metaKey: true })
		expect(store.get(normalizationAtom).enabled).toBe(false)
	})

	it('ignores the shortcut and the buttons while disabled', async () => {
		const store = arrange({ disabled: true })
		act(() =>
			store.set(normalizationAtom, (previous) => ({
				...previous,
				enabled: false
			}))
		)
		await settle()

		fireEvent.keyDown(document.body, { key: 'z', metaKey: true })
		expect(store.get(normalizationAtom).enabled).toBe(false)
		expect(undoButton()).toBeDisabled()
	})
})

describe('sceneHistoryShortcut', () => {
	it.each([
		[{ key: 'z', metaKey: true }, 'undo'],
		[{ key: 'z', ctrlKey: true }, 'undo'],
		[{ key: 'z', metaKey: true, shiftKey: true }, 'redo'],
		[{ key: 'y', ctrlKey: true }, 'redo'],
		[{ key: 'y', metaKey: true }, null],
		[{ key: 'z' }, null],
		[{ key: 'z', metaKey: true, altKey: true }, null]
	])('%o is %s', (keys, expected) => {
		expect(
			sceneHistoryShortcut({
				altKey: false,
				ctrlKey: false,
				metaKey: false,
				shiftKey: false,
				...keys
			})
		).toBe(expected)
	})
})
