// @vitest-environment jsdom
/**
 * Another tool can send the author here to edit one camera (a hotspot's
 * "Open in Camera tool"). The panel opens on that camera as if its row had
 * been clicked, and takes the request only once.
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
import { LEGACY_FRAMING_ASPECT } from '@vctrl/core/scene-camera'
import { createStore, Provider } from 'jotai'
import { useEffect } from 'react'
import { BoxGeometry, Group, Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { EDITOR_VIEW_FOV } from '../../../../../constants/viewer-defaults'
import {
	activeCameraPropertyAtom,
	cameraAimArmedAtom,
	cameraAimPickAtom,
	cameraLimitsFocusAtom,
	cameraToolOpenRequestAtom,
	cameraToolPathAtom,
	enterPreviewModeAtom,
	openCameraInCameraToolAtom,
	phoneFrameAtom,
	viewMovedAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	controlsAtom,
	hotspotsAtom,
	interactionsAtom,
	lookThroughAtom,
	rawModelDiagonalAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom
} from '../../../../../lib/stores/scene-settings-store'
import {
	PublisherViewerCaptureProvider,
	usePublisherViewerCapture
} from '../../../publisher-viewer-capture-context'
import CameraControlsSettingsPanel from './camera-controls-settings-panel'
import { POSITION_ANNOUNCE_DELAY_MS } from './camera-position-controls'

import type { SceneCameraSnapshot } from '@vctrl/viewer'

const { toastInfo } = vi.hoisted(() => ({ toastInfo: vi.fn() }))

/** The model on stage, which Looks at › Center of model reads. */
const loaded = vi.hoisted(() => ({ model: null as unknown }))
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		file: loaded.model ? { model: loaded.model } : null
	})
}))
vi.mock('sonner', () => ({
	toast: { info: toastInfo, success: vi.fn(), error: vi.fn() }
}))

// The camera view's sliders measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

/*
  A press by the mouse. The slider captures the pointer it is dragged with, and
  jsdom, like a browser, refuses that for a pointer that is not active: the
  mouse, pointer 1, is the only one it has.
*/
const pressMouse = (target: Element, init: PointerEventInit = {}) =>
	fireEvent.pointerDown(target, { pointerId: 1, ...init })

const renderPanel = (store: ReturnType<typeof createStore>) =>
	render(
		<Provider store={store}>
			<PublisherViewerCaptureProvider>
				<CameraControlsSettingsPanel />
			</PublisherViewerCaptureProvider>
		</Provider>
	)

const sceneWithTwoCameras = () => {
	const store = createStore()
	store.set(cameraAtom, {
		cameras: [
			{ cameraId: 'front', name: 'Front' },
			{ cameraId: 'hotspot-camera-1', kind: 'hotspot', name: 'Knob Camera' }
		]
	})
	return store
}

describe('CameraControlsSettingsPanel', () => {
	it('opens on the camera another tool sent the author to', async () => {
		const store = sceneWithTwoCameras()
		store.set(openCameraInCameraToolAtom, 'hotspot-camera-1')

		renderPanel(store)

		expect(
			await screen.findByRole('heading', { name: 'Knob Camera' })
		).toBeTruthy()
		expect(store.get(cameraToolOpenRequestAtom)).toBeNull()
	})

	it('opens on the camera list when nothing sent the author here', () => {
		const store = sceneWithTwoCameras()

		renderPanel(store)

		expect(screen.getByRole('button', { name: /Knob Camera/ })).toBeTruthy()
		expect(screen.queryByRole('heading', { name: 'Knob Camera' })).toBeNull()
	})

	it('tells the store which view is open, so the camera is drawn only there', async () => {
		const store = sceneWithTwoCameras()
		const { unmount } = renderPanel(store)

		fireEvent.click(screen.getByRole('button', { name: /^Front/ }))
		await screen.findByRole('heading', { name: 'Front' })
		expect(store.get(cameraToolPathAtom)).toEqual(['camera'])

		fireEvent.click(screen.getByRole('button', { name: 'Back to Camera' }))
		expect(store.get(cameraToolPathAtom)).toEqual([])

		// It outlives the panel, which steps aside while looking through;
		// `ToolSidebar` clears it once the tool closes.
		fireEvent.click(await screen.findByRole('button', { name: /^Front/ }))
		await screen.findByRole('heading', { name: 'Front' })
		unmount()
		expect(store.get(cameraToolPathAtom)).toEqual(['camera'])
	})
})

/**
 * A hotspot's camera picked here is left by stepping out of its view, which
 * puts back the camera the author was on (closing the tool is `ToolSidebar`'s).
 */
describe('CameraControlsSettingsPanel and hotspot cameras', () => {
	const openRow = async (name: string) => {
		fireEvent.click(
			await screen.findByRole('button', { name: new RegExp(`^${name}`) })
		)
		await screen.findByRole('heading', { name })
	}

	it('puts it back when the author steps out of the camera’s view', async () => {
		const store = sceneWithTwoCameras()
		store.set(selectedCameraIdAtom, 'front')
		renderPanel(store)

		await openRow('Knob Camera')
		fireEvent.click(screen.getByRole('button', { name: 'Back to Camera' }))

		expect(store.get(selectedCameraIdAtom)).toBe('front')
	})

	it('goes back to where the author started when the hotspot camera is deleted', async () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', initial: true },
				{ cameraId: 'side', name: 'Side' },
				{ cameraId: 'hotspot-camera-1', kind: 'hotspot', name: 'Knob Camera' }
			]
		})
		store.set(selectedCameraIdAtom, 'side')
		renderPanel(store)

		await openRow('Knob Camera')
		fireEvent.click(screen.getByRole('button', { name: /Delete/ }))

		// Not the default camera: the one the author was on.
		expect(store.get(selectedCameraIdAtom)).toBe('side')
	})
})

/**
 * Deleting a camera takes what pointed at it along: hotspot links and the
 * interactions that switched to it. Both would otherwise fail the next save.
 */
describe('CameraControlsSettingsPanel deleting a camera', () => {
	const sceneWithLinkedSide = () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', initial: true },
				{ cameraId: 'side', name: 'Side' }
			]
		})
		store.set(hotspotsAtom, [
			{
				id: 'knob',
				name: 'Knob',
				worldPosition: [0, 0, 0],
				visible: true,
				internalOnly: false,
				stylePreset: 'dot',
				linkedCameraId: 'side'
			}
		])
		store.set(interactionsAtom, [
			{
				id: 'to-side',
				trigger: { source: 'viewer', type: 'viewer_ready' },
				actions: [{ type: 'activate_camera', cameraId: 'side' }]
			},
			{
				id: 'to-front',
				trigger: { source: 'viewer', type: 'viewer_ready' },
				actions: [{ type: 'activate_camera', cameraId: 'front' }]
			}
		])
		return store
	}

	it('drops the interactions that switched to it and says what it took', async () => {
		toastInfo.mockClear()
		const store = sceneWithLinkedSide()
		renderPanel(store)

		fireEvent.click(await screen.findByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		fireEvent.click(screen.getByRole('button', { name: /Delete/ }))

		expect(store.get(interactionsAtom)?.map((i) => i.id)).toEqual(['to-front'])
		expect(store.get(hotspotsAtom)[0].linkedCameraId).toBeUndefined()
		expect(toastInfo).toHaveBeenCalledWith(
			'Camera deleted. "Knob" no longer has a camera. 1 interaction no longer switches to it.'
		)
	})

	// The id stays the one the camera was created with, so what names it
	// (hotspot links, interactions, an embed host's activate_camera) still does.
	it('keeps the camera id and everything linked to it on rename', async () => {
		const store = sceneWithLinkedSide()
		renderPanel(store)
		const linksBefore = {
			interactions: store.get(interactionsAtom),
			hotspots: store.get(hotspotsAtom)
		}

		fireEvent.click(await screen.findByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		const name = screen.getByPlaceholderText('Enter camera name...')
		fireEvent.change(name, { target: { value: 'Profile' } })
		fireEvent.keyDown(name, { key: 'Enter' })

		const renamed = store
			.get(cameraAtom)
			.cameras?.find((c) => c.name === 'Profile')
		expect(renamed?.cameraId).toBe('side')
		expect(store.get(selectedCameraIdAtom)).toBe('side')
		expect(store.get(interactionsAtom)).toBe(linksBefore.interactions)
		expect(store.get(hotspotsAtom)).toBe(linksBefore.hotspots)
	})

	it('says nothing when the camera took nothing with it', async () => {
		toastInfo.mockClear()
		const store = sceneWithLinkedSide()
		store.set(hotspotsAtom, [])
		store.set(interactionsAtom, [])
		renderPanel(store)

		fireEvent.click(await screen.findByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		fireEvent.click(screen.getByRole('button', { name: /Delete/ }))

		expect(store.get(cameraAtom).cameras?.map((c) => c.cameraId)).toEqual([
			'front'
		])
		expect(toastInfo).not.toHaveBeenCalled()
	})
})

/**
 * The view moved off the selected camera: the panel offers to save it, and
 * Field of view still edits the camera, since your view's lens is not one.
 */
describe('CameraControlsSettingsPanel with a moved view', () => {
	const snapshot: SceneCameraSnapshot = {
		position: [4, 4, 4],
		rotation: [0, 0, 0],
		target: [1, 1, 1],
		fov: 35,
		framingAspect: 16 / 9,
		viewportAspect: 16 / 9
	}
	/** The view on screen as each test opens. */
	const onScreen = { view: snapshot }
	beforeEach(() => {
		onScreen.view = snapshot
	})

	/**
	 * Stands in for the viewer: its capture, which reads the view last put on
	 * screen, its restore and its command executor.
	 */
	function FakeViewer({
		execute,
		show = () => true
	}: {
		execute: (command: unknown) => void
		show?: (cameraId: string) => boolean
	}) {
		const capture = usePublisherViewerCapture()
		useEffect(() => {
			capture.registerCameraShow(show)
			let shown = onScreen.view
			capture.registerSceneCameraSnapshotCapture(async () => shown)
			capture.registerSceneCameraSnapshotRestore((view, onApplied) => {
				shown = view
				onApplied?.()
			})
			capture.registerCommandExecutor({ execute })
		}, [capture, execute, show])
		return null
	}

	/** Side selected, with your view on `onCamera`, moved off it or not. */
	const renderMoved = async (moved: boolean, onCamera = 'side') => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', fov: 50 },
				{
					cameraId: 'side',
					name: 'Side',
					fov: 50,
					constraints: { pan: false, tilt: { lowest: 0, highest: 10 } }
				}
			]
		})
		store.set(viewCameraIdAtom, onCamera)
		const execute = vi.fn()
		const show = vi.fn(() => true)
		render(
			<Provider store={store}>
				<PublisherViewerCaptureProvider>
					<FakeViewer execute={execute} show={show} />
					<CameraControlsSettingsPanel />
				</PublisherViewerCaptureProvider>
			</Provider>
		)
		fireEvent.click(await screen.findByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		act(() => store.set(viewMovedAtom, moved))
		return { store, execute, show }
	}

	const sideFov = (store: ReturnType<typeof createStore>) =>
		store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'side')?.fov

	/** Back to the list, where "Save view as camera" lives. */
	const toList = async () => {
		fireEvent.click(screen.getByRole('button', { name: 'Back to Camera' }))
		return screen.findByRole('button', { name: 'Save view as camera' })
	}

	it('offers no move or Show while the view is on the camera', async () => {
		await renderMoved(false)
		expect(
			screen.queryByRole('button', { name: 'Move camera to this view' })
		).toBeNull()
		expect(screen.queryByRole('button', { name: 'Show' })).toBeNull()
		expect(screen.getByRole('button', { name: 'Look through' })).toBeTruthy()
	})

	it("edits the camera's lens, not the view's", async () => {
		const { store } = await renderMoved(true)
		const slider = screen.getByRole('slider', { name: 'Field of view' })
		fireEvent.keyDown(slider, { key: 'ArrowRight' })

		expect(sideFov(store)).toBe(51)
	})

	it('tells the scene Field of view is being dragged until the pointer lets go', async () => {
		const { store } = await renderMoved(true)
		const slider = screen.getByRole('slider', { name: 'Field of view' })
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
		pressMouse(slider)
		expect(store.get(activeCameraPropertyAtom)).toBe('fov')
		// Let go anywhere, off the slider too.
		fireEvent.pointerUp(window)
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
		// The window losing focus mid-press lets go too.
		pressMouse(slider)
		fireEvent.blur(window)
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
		// Only the primary button: a right-click's menu takes the release.
		pressMouse(slider, { button: 2 })
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
		// A ctrl-click is the primary button, but its menu takes the release.
		pressMouse(slider, { button: 0, ctrlKey: true })
		fireEvent.contextMenu(window)
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
	})

	it('draws nothing for a press on Field of view while it is locked', async () => {
		const { store } = await renderMoved(true)
		act(() => store.set(enterPreviewModeAtom))
		pressMouse(screen.getByRole('slider', { name: 'Field of view' }))
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
	})

	it('lets go of Field of view when the panel goes mid-drag', async () => {
		const { store } = await renderMoved(true)
		pressMouse(screen.getByRole('slider', { name: 'Field of view' }))
		expect(store.get(activeCameraPropertyAtom)).toBe('fov')
		cleanup()
		expect(store.get(activeCameraPropertyAtom)).toBeNull()
	})

	it('moves the camera to your view, keeping its lens', async () => {
		const { store } = await renderMoved(true)
		fireEvent.click(
			screen.getByRole('button', { name: 'Move camera to this view' })
		)

		await waitFor(() => expect(store.get(viewMovedAtom)).toBe(false))
		const side = store
			.get(cameraAtom)
			.cameras?.find((c) => c.cameraId === 'side')
		// Along its line from [1, 1, 1], so its 50° frames what the 35° view
		// did: the offset times tan 17.5° / tan 25°.
		const factor =
			Math.tan((17.5 * Math.PI) / 180) / Math.tan((25 * Math.PI) / 180)
		;(side?.position as number[] | undefined)?.forEach((value) =>
			expect(value).toBeCloseTo(1 + 3 * factor)
		)
		expect(side?.position).toHaveLength(3)
		expect(side?.fov).toBe(50)
	})

	it('saves your view as a new camera', async () => {
		const { store } = await renderMoved(true)
		fireEvent.click(await toList())

		await waitFor(() => expect(store.get(cameraAtom).cameras).toHaveLength(3))
		expect(store.get(cameraAtom).cameras?.[2]).toMatchObject({
			position: snapshot.position,
			// Your view's own lens, not the one on screen while it eases in.
			fov: EDITOR_VIEW_FOV,
			// Side's limits, the angles widened to take in the new view (35.3°).
			constraints: { pan: false, tilt: { lowest: 0, highest: 36 } }
		})
	})

	/** Your view taken on a phone-shaped stage, framed at it, on Side's lens. */
	const takenOnPhone: SceneCameraSnapshot = {
		...snapshot,
		fov: 50,
		framingAspect: 0.5,
		viewportAspect: 0.5
	}

	it('keeps the camera’s framing when moved to your view in the phone frame', async () => {
		onScreen.view = takenOnPhone
		const { store } = await renderMoved(false, 'front')
		act(() => store.set(phoneFrameAtom, true))
		fireEvent.click(
			screen.getByRole('button', { name: 'Move camera to this view' })
		)

		await waitFor(() =>
			expect(
				store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'side')
					?.framingAspect
			).toBe(LEGACY_FRAMING_ASPECT)
		)
	})

	it('keeps the source camera’s framing for a camera saved in the phone frame', async () => {
		onScreen.view = takenOnPhone
		const { store } = await renderMoved(false, 'front')
		act(() => store.set(phoneFrameAtom, true))
		fireEvent.click(await toList())

		await waitFor(() => expect(store.get(cameraAtom).cameras).toHaveLength(3))
		expect(store.get(cameraAtom).cameras?.[2]?.framingAspect).toBe(
			LEGACY_FRAMING_ASPECT
		)
	})

	it('selects a camera without moving your view', async () => {
		const { store, execute } = await renderMoved(false, 'front')

		expect(execute).not.toHaveBeenCalled()
		expect(store.get(viewCameraIdAtom)).toBe('front')
		// Your view is not on Side, so what it sees can be saved into it.
		expect(
			screen.getByRole('button', { name: 'Move camera to this view' })
		).toBeTruthy()
	})

	it('frames your view on the camera with Show, leaving it moved', async () => {
		const { store, show } = await renderMoved(false, 'front')
		fireEvent.click(screen.getByRole('button', { name: 'Show' }))

		expect(show).toHaveBeenCalledWith('side')
		expect(store.get(viewMovedAtom)).toBe(true)
		expect(store.get(viewCameraIdAtom)).toBe('front')
	})

	it('leaves your view on its camera when Show had nothing to frame', async () => {
		const { store, show } = await renderMoved(false, 'front')
		show.mockReturnValue(false)
		fireEvent.click(screen.getByRole('button', { name: 'Show' }))

		expect(store.get(viewMovedAtom)).toBe(false)
	})

	it('puts your view on the camera it moves', async () => {
		const { store } = await renderMoved(false, 'front')
		fireEvent.click(
			screen.getByRole('button', { name: 'Move camera to this view' })
		)

		await waitFor(() => expect(store.get(viewCameraIdAtom)).toBe('side'))
		expect(store.get(viewMovedAtom)).toBe(false)
		// Side keeps its own lens, not Front's on screen.
		expect(sideFov(store)).toBe(50)
	})

	it('puts your view on a camera saved from it', async () => {
		const { store } = await renderMoved(true)
		fireEvent.click(await toList())

		await waitFor(() => expect(store.get(cameraAtom).cameras).toHaveLength(3))
		expect(store.get(viewCameraIdAtom)).toBe(
			store.get(cameraAtom).cameras?.[2]?.cameraId
		)
	})

	it('looks through the camera, flying your view into it', async () => {
		const { store, execute } = await renderMoved(true, 'front')
		fireEvent.click(screen.getByRole('button', { name: 'Look through' }))

		await waitFor(() =>
			expect(execute).toHaveBeenCalledWith({
				type: 'activate_camera',
				cameraId: 'side'
			})
		)
		expect(store.get(lookThroughAtom)).toMatchObject({
			cameraId: 'side',
			returnViewCameraId: 'front',
			returnViewMoved: true
		})
		// Inside it, there is nothing to show or move it to.
		expect(screen.queryByRole('button', { name: 'Look through' })).toBeNull()
		expect(
			screen.queryByRole('button', { name: 'Move camera to this view' })
		).toBeNull()
	})
})

/**
 * The list is the switcher's order: scene cameras reorder by their handle,
 * the first is the opening view, and a hotspot's camera sits after them
 * without a handle, since it is not in that order.
 */
/**
 * Position: Turn, Height and Distance move the selected camera around the
 * point it looks at, the sidebar path for every in-scene camera handle.
 */
describe('CameraControlsSettingsPanel position', () => {
	const renderSide = async (modelDiagonal = 0) => {
		const store = createStore()
		store.set(rawModelDiagonalAtom, modelDiagonal)
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', fov: 50 },
				{
					cameraId: 'side',
					name: 'Side',
					fov: 40,
					position: [0, 0, 5],
					target: [0, 0, 0]
				}
			]
		})
		renderPanel(store)
		fireEvent.click(await screen.findByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		return store
	}
	const side = (store: ReturnType<typeof createStore>) =>
		store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'side')
	const sidePosition = (store: ReturnType<typeof createStore>) =>
		(side(store)?.position ?? []) as number[]

	it('turns the camera around the point it looks at', async () => {
		const store = await renderSide()

		fireEvent.keyDown(screen.getByRole('slider', { name: 'Turn' }), {
			key: 'ArrowRight'
		})

		const [x = 0, y = 0, z = 0] = sidePosition(store)
		expect(Math.hypot(x, y, z)).toBeCloseTo(5)
		expect(x).toBeCloseTo(5 * Math.sin(Math.PI / 180))
		expect(side(store)?.target).toEqual([0, 0, 0])
		expect(side(store)?.fov).toBe(40)
	})

	it('raises the camera and moves it closer', async () => {
		const store = await renderSide()

		fireEvent.keyDown(screen.getByRole('slider', { name: 'Height' }), {
			key: 'ArrowUp'
		})
		fireEvent.keyDown(screen.getByRole('slider', { name: 'Distance' }), {
			key: 'ArrowLeft'
		})

		const [, y = 0] = sidePosition(store)
		expect(y).toBeGreaterThan(0)
		const [x = 0, , z = 0] = sidePosition(store)
		expect(Math.hypot(x, y, z)).toBeLessThan(5)
	})

	it('reads out where the camera stands once it rests, not on opening it', async () => {
		await renderSide()
		const status = () =>
			screen
				.getAllByRole('status')
				.map((region) => region.textContent)
				.join('')
		// Past the rest it waits for: opening the camera is not a change.
		await act(
			() =>
				new Promise((resolve) =>
					setTimeout(resolve, POSITION_ANNOUNCE_DELAY_MS + 100)
				)
		)
		expect(status()).toBe('')

		fireEvent.keyDown(screen.getByRole('slider', { name: 'Turn' }), {
			key: 'ArrowRight'
		})

		await waitFor(() =>
			expect(status()).toBe("Side: 1° right, Level, 5.0× the model's size away")
		)
	})

	it('reads nothing out for a rename, which does not move the camera', async () => {
		const store = await renderSide()
		act(() =>
			store.set(cameraAtom, (camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === 'side' ? { ...entry, name: 'Profile' } : entry
				)
			}))
		)

		await act(
			() =>
				new Promise((resolve) =>
					setTimeout(resolve, POSITION_ANNOUNCE_DELAY_MS + 100)
				)
		)
		expect(
			screen
				.getAllByRole('status')
				.map((region) => region.textContent)
				.join('')
		).toBe('')
	})

	it('reads nothing out when the model changes size, which does not move the camera', async () => {
		const store = await renderSide()
		act(() => store.set(rawModelDiagonalAtom, 2.5))

		await act(
			() =>
				new Promise((resolve) =>
					setTimeout(resolve, POSITION_ANNOUNCE_DELAY_MS + 100)
				)
		)
		expect(
			screen
				.getAllByRole('status')
				.map((region) => region.textContent)
				.join('')
		).toBe('')
	})

	it('offers no position for a camera aimed from the live view', async () => {
		const store = await renderSide()
		act(() =>
			store.set(cameraAtom, (camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === 'side' ? { ...entry, target: undefined } : entry
				)
			}))
		)

		expect(screen.queryByRole('slider', { name: 'Turn' })).toBeNull()
	})

	it('keeps a camera standing past the usual range where it is on a nudge', async () => {
		const store = await renderSide()
		act(() =>
			store.set(cameraAtom, (camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === 'side' ? { ...entry, position: [0, 0, 80] } : entry
				)
			}))
		)
		// Opened again, so the range is read for where it now stands.
		act(() => store.set(selectedCameraIdAtom, 'front'))
		act(() => store.set(selectedCameraIdAtom, 'side'))

		fireEvent.keyDown(await screen.findByRole('slider', { name: 'Distance' }), {
			key: 'ArrowLeft'
		})

		const [, , z = 0] = sidePosition(store)
		expect(z).toBeGreaterThan(70)
	})

	it('measures distance in the model’s size on stage', async () => {
		await renderSide(2.5)

		expect(
			screen
				.getByRole('slider', { name: 'Distance' })
				.getAttribute('aria-valuetext')
		).toBe('2.0×')
	})

	it('offers no position for a camera with none of its own', async () => {
		const store = await renderSide()
		act(() => store.set(selectedCameraIdAtom, 'front'))

		await screen.findByRole('heading', { name: 'Front' })
		expect(screen.queryByRole('slider', { name: 'Turn' })).toBeNull()
	})

	it('hides position while looking through the camera', async () => {
		const store = await renderSide()
		act(() =>
			store.set(lookThroughAtom, {
				cameraId: 'side',
				before: { cameraId: 'side', name: 'Side' },
				returnView: null,
				returnViewCameraId: 'front',
				returnViewMoved: false
			})
		)

		expect(screen.queryByRole('slider', { name: 'Turn' })).toBeNull()
	})
})

/**
 * Looks at: the model's center, a hotspot, or a point picked on the model.
 * Choosing one moves the camera with it, keeping its angles and distance.
 */
describe('CameraControlsSettingsPanel looks at', () => {
	const renderSide = async (target: [number, number, number] = [0, 0, 0]) => {
		// A unit box at the origin, so the model's center is [0, 0, 0], in the
		// group the viewer centers and normalizes it with.
		loaded.model = new Mesh(new BoxGeometry(1, 1, 1))
		new Group().add(loaded.model as Mesh)
		const store = createStore()
		store.set(hotspotsAtom, [
			{
				id: 'knob',
				name: 'Knob',
				worldPosition: [0, 0.5, 0],
				visible: true,
				internalOnly: false,
				stylePreset: 'dot'
			}
		])
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'side', name: 'Side', fov: 40, position: [0, 0, 5], target }
			]
		})
		renderPanel(store)
		fireEvent.click(await screen.findByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		return store
	}
	const side = (store: ReturnType<typeof createStore>) =>
		store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'side')
	const looksAt = () => screen.getByRole('combobox', { name: 'Looks at' })

	afterEach(() => {
		loaded.model = null
	})

	it('names what the camera looks at', async () => {
		await renderSide()
		expect(looksAt().textContent).toBe('Center of model')

		cleanup()
		await renderSide([0, 0.5, 0])
		expect(looksAt().textContent).toBe('Knob')

		cleanup()
		await renderSide([0.3, 0.1, 0])
		expect(looksAt().textContent).toBe('Another point')
	})

	it('aims at a hotspot chosen from the list, keeping its distance', async () => {
		// Radix Select scrolls its options and captures the pointer.
		Element.prototype.scrollIntoView ??= () => {}
		Element.prototype.hasPointerCapture ??= () => false
		const store = await renderSide()

		fireEvent.keyDown(looksAt(), { key: 'Enter' })
		fireEvent.click(await screen.findByRole('option', { name: 'Knob' }))

		expect(side(store)?.target).toEqual([0, 0.5, 0])
		const [x = 0, y = 0, z = 0] = (side(store)?.position ?? []) as number[]
		expect(Math.hypot(x, y - 0.5, z)).toBeCloseTo(5)
	})

	it('names a hotspot at the model’s center as the hotspot', async () => {
		const store = await renderSide()
		act(() =>
			store.set(hotspotsAtom, (hotspots) =>
				hotspots.map((hotspot) => ({ ...hotspot, worldPosition: [0, 0, 0] }))
			)
		)

		expect(looksAt().textContent).toBe('Knob')
	})

	it('aims at the model’s center where it is now, not where it was', async () => {
		Element.prototype.scrollIntoView ??= () => {}
		Element.prototype.hasPointerCapture ??= () => false
		const store = await renderSide([0, 0.5, 0])
		// Moved by the viewer's centering since it was read, above the model.
		;(loaded.model as Mesh).parent?.position.set(1, 0, 0)

		fireEvent.keyDown(looksAt(), { key: 'Enter' })
		fireEvent.click(
			await screen.findByRole('option', { name: 'Center of model' })
		)

		const [x = 0, y = 0, z = 0] = (side(store)?.target ?? []) as number[]
		expect([x, y, z].map((axis) => axis.toFixed(6))).toEqual(
			[1, 0, 0].map((axis) => axis.toFixed(6))
		)
	})

	it('aims at a point picked on the model, keeping its distance', async () => {
		const store = await renderSide()

		fireEvent.click(screen.getByRole('switch', { name: /Pick a point/ }))
		expect(store.get(cameraAimArmedAtom)).toBe(true)
		// The canvas catches the click and disarms; the panel applies it.
		act(() => {
			store.set(cameraAimPickAtom, [0.3, 0.1, 0])
			store.set(cameraAimArmedAtom, false)
		})

		expect(side(store)?.target).toEqual([0.3, 0.1, 0])
		const [x = 0, y = 0, z = 0] = (side(store)?.position ?? []) as number[]
		expect(Math.hypot(x - 0.3, y - 0.1, z)).toBeCloseTo(5)
		expect(store.get(cameraAimPickAtom)).toBeNull()
	})

	it('disarms on Escape and on leaving the camera’s view', async () => {
		const store = await renderSide()
		fireEvent.click(screen.getByRole('switch', { name: /Pick a point/ }))

		fireEvent.keyDown(window, { key: 'Escape' })
		expect(store.get(cameraAimArmedAtom)).toBe(false)

		fireEvent.click(screen.getByRole('switch', { name: /Pick a point/ }))
		fireEvent.click(screen.getByRole('button', { name: 'Back to Camera' }))
		await waitFor(() => expect(store.get(cameraAimArmedAtom)).toBe(false))
	})

	it('leaves Esc to a menu open on top while armed', async () => {
		Element.prototype.scrollIntoView ??= () => {}
		Element.prototype.hasPointerCapture ??= () => false
		const store = await renderSide()
		fireEvent.click(screen.getByRole('switch', { name: /Pick a point/ }))
		fireEvent.keyDown(looksAt(), { key: 'Enter' })
		const option = await screen.findByRole('option', {
			name: 'Center of model'
		})

		fireEvent.keyDown(option, { key: 'Escape' })
		expect(store.get(cameraAimArmedAtom)).toBe(true)
	})
})

describe('CameraControlsSettingsPanel ordering the cameras', () => {
	const sceneWithCameras = () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				// A hotspot camera ahead of the scene cameras, as older scenes store it.
				{ cameraId: 'knob', kind: 'hotspot', name: 'Knob Camera' },
				{ cameraId: 'front', name: 'Front' },
				{ cameraId: 'side', name: 'Side' },
				{ cameraId: 'top', name: 'Top' }
			]
		})
		return store
	}

	const storedOrder = (store: ReturnType<typeof createStore>) =>
		(store.get(cameraAtom).cameras ?? []).map((entry) => entry.cameraId)
	const openingCamera = (store: ReturnType<typeof createStore>) =>
		(store.get(cameraAtom).cameras ?? []).find((entry) => entry.initial)
			?.cameraId
	const handleFor = (name: string) =>
		screen.getByRole('button', { name: `Reorder ${name}` })
	const announcement = () =>
		screen
			.getAllByRole('status')
			.map((region) => region.textContent)
			.filter(Boolean)
			.join('')
	const rowNames = () =>
		screen
			.getAllByRole('button')
			.filter((element) =>
				element.getAttribute('data-drill-down-trigger')?.startsWith('camera:')
			)
			.map((element) => element.getAttribute('data-drill-down-trigger'))

	it('lists the opening camera first and a hotspot’s camera last, without a handle', () => {
		renderPanel(sceneWithCameras())

		expect(rowNames()).toEqual([
			'camera:front',
			'camera:side',
			'camera:top',
			'camera:knob'
		])
		expect(
			screen.getByRole('button', { name: /^Front/ }).textContent
		).toContain('Opening view')
		expect(
			screen.queryByRole('button', { name: 'Reorder Knob Camera' })
		).toBeNull()
	})

	it('moves on with the arrows from the last scene camera to a hotspot’s', () => {
		renderPanel(sceneWithCameras())
		const top = screen.getByRole('button', { name: /^Top/ })
		act(() => top.focus())
		act(() => {
			fireEvent.keyDown(top, { key: 'ArrowDown' })
		})
		expect(screen.getByRole('button', { name: /^Knob Camera/ })).toHaveFocus()
	})

	it('tells a handle what the order means', () => {
		renderPanel(sceneWithCameras())
		expect(handleFor('Top')).toHaveAccessibleDescription(
			expect.stringContaining('The scene opens on the first camera.')
		)
	})

	it('offers no handle while the cameras are locked in preview', () => {
		const store = sceneWithCameras()
		store.set(enterPreviewModeAtom)
		renderPanel(store)

		expect(screen.queryByRole('button', { name: /^Reorder / })).toBeNull()
	})

	it('saves a camera moved to the top as the opening view, and says so', () => {
		const store = sceneWithCameras()
		renderPanel(store)

		act(() => {
			fireEvent.keyDown(handleFor('Top'), { key: 'Home' })
		})

		expect(storedOrder(store)).toEqual(['top', 'front', 'side', 'knob'])
		expect(openingCamera(store)).toBe('top')
		expect(rowNames()[0]).toBe('camera:top')
		expect(announcement()).toBe(
			'Top moved to position 1 of 3. The scene now opens on it.'
		)
	})

	it('saves a move down the order, and keeps focus on the handle', () => {
		const store = sceneWithCameras()
		renderPanel(store)
		act(() => handleFor('Front').focus())

		act(() => {
			fireEvent.keyDown(handleFor('Front'), { key: 'ArrowDown' })
		})

		expect(storedOrder(store)).toEqual(['side', 'front', 'top', 'knob'])
		expect(openingCamera(store)).toBe('side')
		expect(announcement()).toBe('Front moved to position 2 of 3.')
		expect(document.activeElement).toBe(handleFor('Front'))
	})

	it('says a camera is already first rather than doing nothing silently', () => {
		const store = sceneWithCameras()
		renderPanel(store)

		act(() => {
			fireEvent.keyDown(handleFor('Front'), { key: 'ArrowUp' })
		})

		expect(storedOrder(store)).toEqual(['knob', 'front', 'side', 'top'])
		expect(announcement()).toBe('Front is already first.')
	})

	it('moves the camera being edited to the top from its own view', async () => {
		const store = sceneWithCameras()
		renderPanel(store)

		fireEvent.click(screen.getByRole('button', { name: /^Side/ }))
		await screen.findByRole('heading', { name: 'Side' })
		const moveToTop = screen.getByRole('button', { name: 'Move to top' })
		moveToTop.focus()
		fireEvent.click(moveToTop)

		expect(storedOrder(store)).toEqual(['side', 'front', 'top', 'knob'])
		expect(openingCamera(store)).toBe('side')
		// aria-disabled rather than disabled: browsers drop focus from a button
		// that turns disabled, and this one does so in its own click. jsdom keeps
		// focus either way, so the property is what this asserts.
		const openingView = screen.getByRole('button', { name: 'Opening view' })
		expect(openingView.getAttribute('aria-disabled')).toBe('true')
		expect(openingView).toHaveProperty('disabled', false)
		expect(document.activeElement).toBe(openingView)
		expect(announcement()).toBe(
			'Side moved to the top. The scene now opens on it.'
		)
	})

	/**
	 * The list splits cameras by the published switcher's own rule. An
	 * untagged camera is a close-up only while a hotspot links it: then it has
	 * no handle; once nothing does, the switcher steps through it, so it is
	 * ordered like any view. (An untagged camera with a minted pair id is
	 * dropped from the embed once nothing links it, so it stays in the tail.)
	 */
	it('orders an untagged camera only while no hotspot links it', () => {
		const pairId = 'closeup'
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front' },
				{ cameraId: pairId, name: 'Knob Camera' },
				{ cameraId: 'side', name: 'Side' }
			]
		})
		const knob = {
			id: '00000000-0000-4000-8000-000000000001',
			name: 'Knob',
			worldPosition: [0, 0, 0] as [number, number, number],
			visible: true,
			internalOnly: false,
			stylePreset: 'dot' as const,
			linkedCameraId: pairId
		}
		store.set(hotspotsAtom, [knob])
		renderPanel(store)

		expect(rowNames()).toEqual([
			'camera:front',
			'camera:side',
			`camera:${pairId}`
		])
		expect(
			screen.queryByRole('button', { name: 'Reorder Knob Camera' })
		).toBeNull()

		act(() => {
			store.set(hotspotsAtom, [{ ...knob, linkedCameraId: undefined }])
		})

		expect(rowNames()).toEqual([
			'camera:front',
			`camera:${pairId}`,
			'camera:side'
		])
		expect(handleFor('Knob Camera')).toBeTruthy()
	})

	it('offers no move to the top for a hotspot’s camera', async () => {
		renderPanel(sceneWithCameras())

		fireEvent.click(screen.getByRole('button', { name: /^Knob Camera/ }))
		await screen.findByRole('heading', { name: 'Knob Camera' })

		expect(screen.getByRole('button', { name: 'Move to top' })).toHaveProperty(
			'disabled',
			true
		)
	})
})

describe('CameraControlsSettingsPanel limits', () => {
	const sceneWithLimits = () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{
					cameraId: 'front',
					name: 'Front',
					position: [0, 0, 5],
					target: [0, 0, 0]
				},
				{
					cameraId: 'top',
					name: 'Top',
					// Looking down from 60° above the horizon.
					position: [0, 5 * Math.sin(Math.PI / 3), 5 * Math.cos(Math.PI / 3)],
					target: [0, 0, 0]
				}
			]
		})
		store.set(controlsAtom, { enableZoom: false, maxPolarAngle: Math.PI / 2 })
		return store
	}

	const openLimits = async (camera: RegExp) => {
		fireEvent.click(await screen.findByRole('button', { name: camera }))
		fireEvent.click(await screen.findByRole('button', { name: /^Limits/ }))
		await screen.findByRole('heading', { name: 'Limits' })
	}

	it('shows the scene-wide limits a camera without its own follows, and writes none', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)

		const zoom = screen.getByRole('switch', { name: /^Zoom/ })
		expect(zoom.getAttribute('aria-checked')).toBe('false')
		expect(
			store.get(cameraAtom).cameras?.every((c) => c.constraints === undefined)
		).toBe(true)
	})

	it('writes the camera’s own limits on the first change, carrying over the rest', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)

		fireEvent.click(screen.getByRole('switch', { name: /^Pan/ }))

		expect(
			store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'front')
				?.constraints
		).toEqual({
			zoom: { enabled: false },
			pan: false,
			tilt: { lowest: 0, highest: 90 }
		})
	})

	it('keeps the camera’s own view inside the angles it writes', async () => {
		const store = sceneWithLimits()
		// Scene-wide, nothing above 50°; the top camera looks from 60°.
		store.set(controlsAtom, { minPolarAngle: (40 * Math.PI) / 180 })
		renderPanel(store)
		await openLimits(/^Top/)

		fireEvent.click(screen.getByRole('switch', { name: /^Pan/ }))

		expect(
			store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'top')
				?.constraints?.tilt?.highest
		).toBe(60)
	})

	it('gives every camera these limits, each taking in its own view', async () => {
		const store = sceneWithLimits()
		// Front's angles stop at 50°; Top looks from 60°.
		store.set(controlsAtom, { minPolarAngle: (40 * Math.PI) / 180 })
		renderPanel(store)
		await openLimits(/^Front/)
		fireEvent.click(screen.getByRole('switch', { name: /^Pan/ }))

		fireEvent.click(
			screen.getByRole('button', { name: /Apply to all cameras/ })
		)

		const top = store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'top')
		expect(top?.constraints?.pan).toBe(false)
		expect(top?.constraints?.tilt).toEqual({ lowest: 0, highest: 60 })
	})

	it('tells the viewport which control is in use, and leaves nothing behind', async () => {
		const store = sceneWithLimits()
		const view = renderPanel(store)
		await openLimits(/^Front/)
		const pan = screen.getByRole('switch', { name: /^Pan/ })

		fireEvent.pointerEnter(pan.closest('[data-limits-control]') as Element)
		expect(store.get(cameraLimitsFocusAtom)).toEqual({ control: 'pan' })
		fireEvent.pointerLeave(pan.closest('[data-limits-control]') as Element)
		expect(store.get(cameraLimitsFocusAtom)).toBeNull()

		fireEvent.focus(pan)
		expect(store.get(cameraLimitsFocusAtom)).toEqual({ control: 'pan' })
		view.unmount()
		expect(store.get(cameraLimitsFocusAtom)).toBeNull()
	})

	it('keeps drawing while the keyboard is in the controls, after the pointer leaves', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)
		const lowest = screen.getByRole('slider', { name: /Lowest angle/ })
		const area = lowest.closest('[data-limits-control]') as Element

		act(() => lowest.focus())
		fireEvent.pointerEnter(area)
		fireEvent.pointerLeave(area)
		expect(store.get(cameraLimitsFocusAtom)).toEqual({ control: 'angle' })
	})

	it('puts the ghost camera at the limit a slider is moved to, until it is let go', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)
		const lowest = screen.getByRole('slider', { name: /Lowest angle/ })
		const area = lowest.closest('[data-limits-control]') as Element

		fireEvent.pointerEnter(area)
		pressMouse(lowest)
		expect(store.get(cameraLimitsFocusAtom)).toEqual({
			control: 'angle',
			limit: 'lowest'
		})
		// Dragged out of the controls: the limit holds.
		fireEvent.pointerLeave(area)
		expect(store.get(cameraLimitsFocusAtom)?.limit).toBe('lowest')
		// Let go away from them: the ghost goes, and the angles stay drawn
		// while the slider keeps the keyboard.
		fireEvent.pointerUp(window)
		expect(store.get(cameraLimitsFocusAtom)).toEqual({ control: 'angle' })
		// Leaving it as well: nothing is drawn.
		fireEvent.blur(lowest)
		expect(store.get(cameraLimitsFocusAtom)).toBeNull()

		const highest = screen.getByRole('slider', { name: /Highest angle/ })
		fireEvent.keyDown(highest, { key: 'Tab' })
		expect(store.get(cameraLimitsFocusAtom)?.limit).toBeUndefined()
		fireEvent.keyDown(highest, { key: 'ArrowUp' })
		expect(store.get(cameraLimitsFocusAtom)).toEqual({
			control: 'angle',
			limit: 'highest'
		})
		// Leaving the slider by keyboard takes the ghost away.
		fireEvent.blur(highest)
		expect(store.get(cameraLimitsFocusAtom)).toBeNull()
	})

	it('lets go of a slider whose press is cancelled', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)

		pressMouse(screen.getByRole('slider', { name: /Lowest angle/ }))
		fireEvent.pointerCancel(window)
		expect(store.get(cameraLimitsFocusAtom)?.limit).toBeUndefined()
	})

	it('keeps the limit a press on the next slider sets through the last one’s blur', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)
		const lowest = screen.getByRole('slider', { name: /Lowest angle/ })
		const highest = screen.getByRole('slider', { name: /Highest angle/ })

		fireEvent.keyDown(lowest, { key: 'ArrowUp' })
		pressMouse(highest)
		fireEvent.blur(lowest)
		expect(store.get(cameraLimitsFocusAtom)?.limit).toBe('highest')
	})

	it('shows no ghost for limits it cannot change', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)
		// Preview locks the camera settings.
		act(() => store.set(enterPreviewModeAtom))

		pressMouse(screen.getByRole('slider', { name: /Lowest angle/ }))
		expect(store.get(cameraLimitsFocusAtom)?.limit).toBeUndefined()
	})

	it('draws nothing for the last camera once another is selected', async () => {
		const store = sceneWithLimits()
		renderPanel(store)
		await openLimits(/^Front/)
		fireEvent.focus(screen.getByRole('switch', { name: /^Pan/ }))
		expect(store.get(cameraLimitsFocusAtom)).not.toBeNull()

		act(() => store.set(selectedCameraIdAtom, 'top'))
		expect(store.get(cameraLimitsFocusAtom)).toBeNull()
	})
})

const twoViews = () => {
	const store = createStore()
	store.set(cameraAtom, {
		cameras: [
			{ cameraId: 'front', name: 'Front', kind: 'scene' },
			{ cameraId: 'side', name: 'Side', kind: 'scene' }
		]
	})
	return store
}

describe('the Camera tool, the camera switcher', () => {
	const switcher = () => screen.getByRole('switch', { name: /Camera switcher/ })

	it('turns the camera switcher off and on, keeping the cameras', () => {
		const store = twoViews()
		renderPanel(store)

		expect(switcher()).toBeChecked()
		fireEvent.click(switcher())
		expect(store.get(cameraAtom).showControls).toBe(false)
		expect(store.get(cameraAtom).cameras?.map((c) => c.cameraId)).toEqual([
			'front',
			'side'
		])

		fireEvent.click(switcher())
		expect(store.get(cameraAtom).showControls).toBe(true)
	})

	it('offers no switcher when the second camera is a hotspot’s close-up', () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front' },
				{ cameraId: 'hotspot-camera-1', kind: 'hotspot', name: 'Knob' }
			]
		})
		renderPanel(store)
		expect(switcher()).toBeDisabled()
	})

	/*
	  Cameras saved before the publisher tagged them carry no `kind`, so the
	  hotspot link is what marks a close-up, read on what a visitor's viewer
	  gets, which never includes an internal-only hotspot.
	*/
	const untaggedLink = (internalOnly: boolean) => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front' },
				{ cameraId: 'side', name: 'Side' }
			]
		})
		store.set(hotspotsAtom, [
			{
				id: '00000000-0000-4000-8000-000000000001',
				name: 'Knob',
				worldPosition: [0, 0, 0],
				visible: true,
				internalOnly,
				stylePreset: 'dot',
				linkedCameraId: 'side'
			}
		])
		return store
	}

	it('counts an untagged camera a hotspot links as that hotspot’s close-up', () => {
		renderPanel(untaggedLink(false))
		expect(switcher()).toBeDisabled()
	})

	it('counts it as a view when only an internal hotspot links it', () => {
		renderPanel(untaggedLink(true))
		expect(switcher()).not.toBeDisabled()
	})
})

describe('the Camera tool, moving between and around cameras', () => {
	it('opens the transitions', async () => {
		renderPanel(twoViews())
		fireEvent.click(screen.getByRole('button', { name: /Transitions/ }))
		expect(
			await screen.findByRole('heading', { name: 'Transitions' })
		).toBeTruthy()
		expect(screen.getByRole('radio', { name: 'Smart' })).toBeTruthy()
	})

	it('shows a new scene on the Balanced feel', () => {
		renderPanel(twoViews())
		expect(
			screen
				.getByRole('radio', { name: 'Balanced' })
				.getAttribute('aria-checked')
		).toBe('true')
	})

	it('sets every value of the feel picked, for the whole scene', () => {
		const store = twoViews()
		renderPanel(store)
		fireEvent.click(screen.getByRole('radio', { name: 'Snappy' }))
		expect(store.get(controlsAtom)).toMatchObject({
			enableDamping: true,
			dampingFactor: 0.5,
			rotateSpeed: 1,
			panSpeed: 1,
			zoomSpeed: 0.8
		})
	})

	it('says Custom once a value is fine-tuned away from every feel', () => {
		const store = twoViews()
		store.set(controlsAtom, (previous) => ({ ...previous, dampingFactor: 0.2 }))
		renderPanel(store)
		expect(screen.getByText(/^Custom\./)).toBeTruthy()
	})

	it('opens Fine-tune', async () => {
		renderPanel(twoViews())
		fireEvent.click(screen.getByRole('button', { name: /Fine-tune/ }))
		expect(
			await screen.findByRole('heading', { name: 'Fine-tune' })
		).toBeTruthy()
	})
})

describe("the Camera tool, a camera's motion", () => {
	const openFront = async (store: ReturnType<typeof createStore>) => {
		renderPanel(store)
		fireEvent.click(screen.getByRole('button', { name: /^Front/ }))
		await screen.findByRole('heading', { name: 'Front' })
	}
	const autoRotate = () => screen.getByRole('switch', { name: /Auto rotate/ })
	const doubleClick = () =>
		screen.getByRole('switch', { name: /Double-click focus/ })
	const cameraNamed = (store: ReturnType<typeof createStore>, id: string) =>
		store.get(cameraAtom).cameras?.find((camera) => camera.cameraId === id)
	const withScene = (autoRotate: boolean, focusOnDoubleClick: boolean) => {
		const store = twoViews()
		store.set(controlsAtom, { autoRotate, focusOnDoubleClick })
		return store
	}
	const rotationSpeed = () =>
		screen.getByRole('slider', { name: 'Rotation Speed' })

	it.each([true, false])(
		"shows the scene's choice (%s) on a camera that has none, and writes none",
		async (choice) => {
			const store = withScene(choice, choice)
			await openFront(store)
			expect(autoRotate().getAttribute('aria-checked')).toBe(String(choice))
			expect(doubleClick().getAttribute('aria-checked')).toBe(String(choice))
			expect(cameraNamed(store, 'front')).not.toHaveProperty('autoRotate')
			expect(cameraNamed(store, 'front')).not.toHaveProperty(
				'focusOnDoubleClick'
			)
		}
	)

	it('writes the choice to that camera only', async () => {
		const store = withScene(false, true)
		await openFront(store)
		fireEvent.click(autoRotate())
		fireEvent.click(doubleClick())
		expect(cameraNamed(store, 'front')).toMatchObject({
			autoRotate: true,
			focusOnDoubleClick: false
		})
		expect(cameraNamed(store, 'side')).not.toHaveProperty('autoRotate')
		expect(store.get(controlsAtom)).toMatchObject({
			autoRotate: false,
			focusOnDoubleClick: true
		})
	})

	it('cannot turn a camera its limits stop partway round, and says why', async () => {
		const store = withScene(true, true)
		store.set(cameraAtom, (previous) => ({
			...previous,
			cameras: previous.cameras?.map((camera) =>
				camera.cameraId === 'front'
					? { ...camera, constraints: { orbit: { left: 30, right: 30 } } }
					: camera
			)
		}))
		await openFront(store)
		expect(autoRotate()).toBeDisabled()
		expect(autoRotate().getAttribute('aria-checked')).toBe('false')
		expect(screen.getByText(/stop it partway round/)).toBeTruthy()
	})

	it('leaves the rotation speed off until a camera turns', async () => {
		const store = withScene(false, false)
		renderPanel(store)
		fireEvent.click(screen.getByRole('button', { name: /Fine-tune/ }))
		await screen.findByRole('heading', { name: 'Fine-tune' })
		expect(rotationSpeed()).toHaveAttribute('data-disabled')

		act(() =>
			store.set(cameraAtom, (previous) => ({
				...previous,
				cameras: previous.cameras?.map((camera) =>
					camera.cameraId === 'side' ? { ...camera, autoRotate: true } : camera
				)
			}))
		)
		expect(rotationSpeed()).not.toHaveAttribute('data-disabled')
	})
})

describe('CameraControlsSettingsPanel on narrow screens', () => {
	const openAdvanced = async (store: ReturnType<typeof createStore>) => {
		renderPanel(store)
		fireEvent.click(await screen.findByRole('button', { name: /^Front/ }))
		fireEvent.click(await screen.findByRole('button', { name: /^Advanced/ }))
		await screen.findByRole('heading', { name: 'Advanced' })
	}
	const choice = (name: string) =>
		within(
			screen.getByRole('radiogroup', { name: 'On narrow screens' })
		).getByRole('radio', { name })
	const front = (store: ReturnType<typeof createStore>) =>
		store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'front')

	it('stores nothing for Automatic and says what it does', async () => {
		const store = sceneWithTwoCameras()
		await openAdvanced(store)

		expect(choice('Automatic').getAttribute('aria-checked')).toBe('true')
		expect(screen.getByText(/inside the model widens the view/)).toBeTruthy()
		expect(front(store)).not.toHaveProperty('narrowScreens')
	})

	it("writes the camera's own choice, and Automatic takes it off again", async () => {
		const store = sceneWithTwoCameras()
		await openAdvanced(store)

		fireEvent.click(choice('Widen the view'))
		expect(front(store)?.narrowScreens).toBe('widen')
		expect(choice('Widen the view').getAttribute('aria-checked')).toBe('true')
		expect(screen.getByText(/stays where it is and widens/)).toBeTruthy()

		fireEvent.click(choice('Keep exactly'))
		expect(front(store)?.narrowScreens).toBe('keep')

		fireEvent.click(choice('Automatic'))
		expect(front(store)).not.toHaveProperty('narrowScreens')
		// The other camera was never touched.
		expect(
			store.get(cameraAtom).cameras?.find((c) => c.cameraId !== 'front')
		).not.toHaveProperty('narrowScreens')
	})

	it('reads a value it does not know as Automatic, as the viewer does', async () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [{ cameraId: 'front', name: 'Front', narrowScreens: 'stretch' }]
		} as never)
		await openAdvanced(store)

		expect(choice('Automatic').getAttribute('aria-checked')).toBe('true')
		expect(screen.getByText(/inside the model widens the view/)).toBeTruthy()
	})

	it('keeps the choice when the selected one is pressed again', async () => {
		const store = sceneWithTwoCameras()
		await openAdvanced(store)

		fireEvent.click(choice('Move back'))
		fireEvent.click(choice('Move back'))
		expect(front(store)?.narrowScreens).toBe('move-back')
	})
})

describe('CameraControlsSettingsPanel keep outside the model', () => {
	const openAdvanced = async (store: ReturnType<typeof createStore>) => {
		renderPanel(store)
		fireEvent.click(await screen.findByRole('button', { name: /^Front/ }))
		fireEvent.click(await screen.findByRole('button', { name: /^Advanced/ }))
		await screen.findByRole('heading', { name: 'Advanced' })
	}
	const group = () =>
		within(screen.getByRole('radiogroup', { name: 'Keep outside the model' }))
	const front = (store: ReturnType<typeof createStore>) =>
		store.get(cameraAtom).cameras?.find((c) => c.cameraId === 'front')

	it('stores nothing for Automatic, true for On and false for Off', async () => {
		const store = sceneWithTwoCameras()
		await openAdvanced(store)

		expect(
			group()
				.getByRole('radio', { name: 'Automatic' })
				.getAttribute('aria-checked')
		).toBe('true')
		expect(front(store)).not.toHaveProperty('keepOutside')

		fireEvent.click(group().getByRole('radio', { name: 'Off' }))
		expect(front(store)?.keepOutside).toBe(false)
		expect(screen.getByText(/can move the view into the model/)).toBeTruthy()

		fireEvent.click(group().getByRole('radio', { name: 'On' }))
		expect(front(store)?.keepOutside).toBe(true)

		fireEvent.click(group().getByRole('radio', { name: 'Automatic' }))
		expect(front(store)).not.toHaveProperty('keepOutside')
	})
})
