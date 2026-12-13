// @vitest-environment jsdom
/**
 * A request to open the Camera tool on one camera is for the opening that
 * made it. If the author leaves before the Camera panel mounts (switches tool
 * inside its exit animation, closes the sidebar, enters preview), a later,
 * unrelated visit to the Camera tool must open on the camera list.
 */
import { act, render, screen, waitFor } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it } from 'vitest'

import {
	cameraToolOpenRequestAtom,
	cameraToolPathAtom,
	openCameraInCameraToolAtom,
	openComposeToolAtom,
	processAtom
} from '../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	hotspotCameraModeAtom,
	lookThroughAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import { PublisherViewerCaptureProvider } from '../publisher-viewer-capture-context'
import { ToolSidebar } from './tool-sidebar'

// The lens step before a capture reads the model's box from the model on
// stage; none is loaded here.
vi.mock('@vctrl/hooks/use-load-model', async (importOriginal) => ({
	...(await importOriginal<typeof import('@vctrl/hooks/use-load-model')>()),
	useModelContext: () => ({ file: null })
}))

// The open Camera panel's sliders measure themselves; jsdom has none.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

describe('ToolSidebar', () => {
	it('drops a Camera tool request once the Camera tool is not open', () => {
		const store = createStore()
		store.set(openCameraInCameraToolAtom, 'hotspot-camera-1')
		// The author closes the sidebar before the Camera panel mounted.
		store.set(processAtom, (prev) => ({ ...prev, showSidebar: false }))

		render(
			<Provider store={store}>
				<ToolSidebar />
			</Provider>
		)

		expect(store.get(cameraToolOpenRequestAtom)).toBeNull()
	})

	it('puts back the camera from before once the Camera tool is not open', () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', kind: 'scene', initial: true },
				{ cameraId: 'hotspot-camera-1', name: 'Knob', kind: 'hotspot' }
			]
		})
		store.set(selectedCameraIdAtom, 'front')
		store.set(openCameraInCameraToolAtom, 'hotspot-camera-1')
		// Closed before the Camera panel mounted, so only this can end the mode.
		store.set(processAtom, (prev) => ({ ...prev, showSidebar: false }))

		render(
			<Provider store={store}>
				<ToolSidebar />
			</Provider>
		)

		expect(store.get(hotspotCameraModeAtom)).toBeNull()
		expect(store.get(selectedCameraIdAtom)).toBe('front')
	})

	it('takes your view off a hotspot’s camera once the Camera tool is not open', () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', kind: 'scene', initial: true },
				{ cameraId: 'hotspot-camera-1', name: 'Knob', kind: 'hotspot' }
			]
		})
		store.set(selectedCameraIdAtom, 'front')
		store.set(openCameraInCameraToolAtom, 'hotspot-camera-1')
		// Back to camera put your view on the hotspot's camera.
		store.set(viewCameraIdAtom, 'hotspot-camera-1')
		store.set(processAtom, (prev) => ({ ...prev, showSidebar: false }))

		render(
			<Provider store={store}>
				<ToolSidebar />
			</Provider>
		)

		expect(store.get(viewCameraIdAtom)).toBe('front')
	})
	it('keeps the mode while the Camera tool is the open tool', () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'front', name: 'Front', kind: 'scene', initial: true },
				{ cameraId: 'hotspot-camera-1', name: 'Knob', kind: 'hotspot' }
			]
		})
		store.set(selectedCameraIdAtom, 'front')
		store.set(openCameraInCameraToolAtom, 'hotspot-camera-1')

		render(
			<Provider store={store}>
				<PublisherViewerCaptureProvider>
					<ToolSidebar />
				</PublisherViewerCaptureProvider>
			</Provider>
		)

		expect(store.get(hotspotCameraModeAtom)).not.toBeNull()
		expect(store.get(selectedCameraIdAtom)).toBe('hotspot-camera-1')
	})
})

/**
 * Looking through a camera takes the stage as Preview does: the panel steps
 * aside, so nothing covers the shot, and comes back on the camera's view.
 * The tool stays the open one, so stepping aside does not end Look through.
 */
describe('ToolSidebar while looking through a camera', () => {
	it('steps aside and comes back on the camera’s view', async () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [{ cameraId: 'front', name: 'Front', initial: true }]
		})
		store.set(openCameraInCameraToolAtom, 'front')
		render(
			<Provider store={store}>
				<PublisherViewerCaptureProvider>
					<ToolSidebar />
				</PublisherViewerCaptureProvider>
			</Provider>
		)
		await screen.findByRole('heading', { name: 'Front' })

		act(() =>
			store.set(lookThroughAtom, {
				cameraId: 'front',
				before: { cameraId: 'front', name: 'Front' },
				returnView: null,
				returnViewCameraId: 'front',
				returnViewMoved: false
			})
		)

		await waitFor(() =>
			expect(screen.queryByRole('heading', { name: 'Front' })).toBeNull()
		)
		expect(store.get(openComposeToolAtom)).toBe('camera-controls')
		expect(store.get(cameraToolPathAtom)).toEqual(['camera'])

		act(() => store.set(lookThroughAtom, null))

		expect(await screen.findByRole('heading', { name: 'Front' })).toBeTruthy()
	})
})

describe('ToolSidebar and the Camera tool’s open view', () => {
	it('clears it once the Camera tool is not open, however it was left', () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [{ cameraId: 'front', name: 'Front', initial: true }]
		})
		store.set(openCameraInCameraToolAtom, 'front')
		render(
			<Provider store={store}>
				<PublisherViewerCaptureProvider>
					<ToolSidebar />
				</PublisherViewerCaptureProvider>
			</Provider>
		)
		act(() => store.set(cameraToolPathAtom, ['camera']))

		// Another tool, as a hotspot marker clicked mid Look through opens.
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'hotspots'
			}))
		)

		expect(store.get(cameraToolPathAtom)).toEqual([])
	})
})
