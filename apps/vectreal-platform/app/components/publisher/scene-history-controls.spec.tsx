// @vitest-environment jsdom
/**
 * Undo and redo end to end over the real atoms: the recorder watching the
 * saved settings, the history store, and the header's controls with their
 * shortcut. What one step is lives in `scene-history.spec.ts`; this covers
 * that the pieces are wired to each other.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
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
	normalizationAtom,
	selectedCameraIdAtom
} from '../../lib/stores/scene-settings-store'
import {
	SceneHistoryControls,
	sceneHistoryShortcut
} from './scene-history-controls'
import { useSceneHistoryRecorder } from './use-scene-history-recorder'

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

		expect(undoButton()).toHaveAccessibleName('Undo: Model size change')
		expect(redoButton()).toBeDisabled()

		fireEvent.click(undoButton())
		expect(store.get(normalizationAtom)).toBe(before.normalization)
		expect(store.get(hotspotsAtom)).toEqual([])
		expect(
			screen.getAllByRole('status').map((region) => region.textContent)
		).toContain('Undone: Model size change')
		expect(undoButton()).toBeDisabled()

		fireEvent.click(redoButton())
		expect(store.get(normalizationAtom).enabled).toBe(false)
		expect(store.get(hotspotsAtom)).toHaveLength(1)

		// Putting a step back is not a new edit.
		await settle()
		expect(undoButton()).toHaveAccessibleName('Undo: Model size change')
		expect(redoButton()).toBeDisabled()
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
