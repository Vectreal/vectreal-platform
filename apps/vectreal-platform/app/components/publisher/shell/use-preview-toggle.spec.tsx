// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it, vi } from 'vitest'

import {
	isPreviewModeAtom,
	viewMovedAtom,
	viewportControlsAtom
} from '../../../lib/stores/publisher-config-store'
import {
	cameraAtom,
	lookThroughAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import {
	PublisherViewerCaptureProvider,
	usePublisherViewerCapture
} from '../publisher-viewer-capture-context'
import { usePreviewToggle } from './use-preview-toggle'

import type { SceneCameraSnapshot } from '@vctrl/viewer'
import type { ReactNode } from 'react'

// The lens step before a capture reads the model's box from the model on
// stage; none is loaded here.
vi.mock('@vctrl/hooks/use-load-model', async (importOriginal) => ({
	...(await importOriginal<typeof import('@vctrl/hooks/use-load-model')>()),
	useModelContext: () => ({ file: null })
}))

const view: SceneCameraSnapshot = {
	position: [4, -2, 4],
	rotation: [0, 0, 0],
	target: [1, 1, 1],
	fov: 40,
	framingAspect: 16 / 9,
	viewportAspect: 16 / 9
}

const setup = (snapshot: null | SceneCameraSnapshot, onCamera = 'detail') => {
	const store = createStore()
	store.set(cameraAtom, {
		cameras: [
			{ cameraId: 'opening', name: 'Opening', initial: true },
			{ cameraId: 'detail', name: 'Detail' }
		]
	})
	store.set(viewCameraIdAtom, onCamera)
	const restore = vi.fn((_view: SceneCameraSnapshot, onApplied?: () => void) =>
		onApplied?.()
	)
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>
			<PublisherViewerCaptureProvider>
				{children}
			</PublisherViewerCaptureProvider>
		</Provider>
	)
	const { result } = renderHook(
		() => ({
			toggle: usePreviewToggle(),
			capture: usePublisherViewerCapture()
		}),
		{ wrapper }
	)
	result.current.capture.registerSceneCameraSnapshotCapture(
		async () => snapshot
	)
	result.current.capture.registerSceneCameraSnapshotRestore(restore)
	const execute = vi.fn()
	result.current.capture.registerCommandExecutor({ execute })
	return { store, restore, execute, toggle: () => result.current.toggle }
}

describe('usePreviewToggle', () => {
	it('sends the view to the opening camera when it was already on it', async () => {
		const { execute, toggle } = setup(view, 'opening')

		await act(() => toggle().enterPreview())
		expect(execute).toHaveBeenCalledWith({
			type: 'activate_camera',
			cameraId: 'opening'
		})
	})

	it('ends looking through a camera first, and hands back your view from before it', async () => {
		// The viewer still shows the camera looked through; your view from
		// before is only put back on a later frame.
		const { store, restore, toggle } = setup(view)
		const yourView: SceneCameraSnapshot = { ...view, position: [9, 9, 9] }
		store.set(lookThroughAtom, {
			cameraId: 'detail',
			before: { cameraId: 'detail', name: 'Detail' },
			returnView: yourView,
			returnViewCameraId: 'opening',
			returnViewMoved: true
		})

		await act(() => toggle().enterPreview())
		expect(store.get(lookThroughAtom)).toBeNull()
		expect(store.get(isPreviewModeAtom)).toBe(true)
		// Nothing queued to land on top of the flight to the opening camera.
		expect(restore).not.toHaveBeenCalled()

		act(() => toggle().exitPreview())
		expect(restore.mock.calls[0]?.[0]).toBe(yourView)
		expect(store.get(viewCameraIdAtom)).toBe('opening')
		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('lets handing the view the opening camera fly there', async () => {
		const { execute, toggle } = setup(view)

		await act(() => toggle().enterPreview())
		expect(execute).not.toHaveBeenCalled()
	})

	it('puts the view read on entering back on screen on exit', async () => {
		const { store, restore, toggle } = setup(view)

		await act(() => toggle().enterPreview())
		expect(store.get(isPreviewModeAtom)).toBe(true)
		expect(store.get(viewCameraIdAtom)).toBe('opening')
		expect(restore).not.toHaveBeenCalled()

		act(() => toggle().exitPreview())
		expect(store.get(isPreviewModeAtom)).toBe(false)
		expect(store.get(viewCameraIdAtom)).toBe('detail')
		expect(restore.mock.calls[0]?.[0]).toBe(view)
		expect(store.get(viewportControlsAtom).maxPolarAngle).toBe(Math.PI)
	})

	it('keeps a moved view moved across preview', async () => {
		const { store, toggle } = setup(view)
		store.set(viewMovedAtom, true)

		await act(() => toggle().enterPreview())
		// The flight to the opening camera ends a moved view, as any arrival does.
		store.set(viewMovedAtom, false)
		act(() => toggle().exitPreview())

		expect(store.get(viewMovedAtom)).toBe(true)
	})

	it('restores nothing when no view could be read', async () => {
		const { restore, toggle } = setup(null)

		await act(() => toggle().enterPreview())
		act(() => toggle().exitPreview())
		expect(restore).not.toHaveBeenCalled()
	})
})

/**
 * The route is what hands the viewer's restore to the context; without it the
 * hook above restores into nothing and every spec here stays green.
 */
describe('the publisher route wires the restore', () => {
	it('registers the viewer restore with the capture context', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		expect(route).toContain(
			'onCameraSnapshotRestoreReady={registerSceneCameraSnapshotRestore}'
		)
	})

	it('stands the viewer on your view’s camera, not the selection', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		expect(route).toMatch(/activeCameraId: viewCameraId \}/)
		// Which camera is drawn is the store's rule (`shownCameraIdAtom`, pinned
		// in its spec); Show reaches the viewer.
		expect(route).toContain(
			'const shownCameraId = useAtomValue(shownCameraIdAtom)'
		)
		expect(route).toContain('shownCameraId={shownCameraId}')
		expect(route).toContain('onCameraShowReady={registerCameraShow}')
		const arrival = route.slice(
			route.indexOf("event.type === 'camera_changed'")
		)
		expect(arrival.slice(0, 200)).not.toContain('setSelectedCameraId')
	})

	it('ends a moved view when the viewer arrives at a camera', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		const arrival = route.slice(
			route.indexOf("event.type === 'camera_changed'")
		)
		expect(arrival.slice(0, 400)).toContain('viewArrived(event.cameraId)')
	})

	it('frees the editor from each camera’s limits outside Preview', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		// As a live prop of the viewer, not a comment or a dead copy.
		const viewer = route.slice(route.indexOf('<ClientVectrealViewer'))
		expect(viewer.slice(0, viewer.indexOf('/>'))).toMatch(
			/^\s*freeCamera=\{!isPreviewMode\}$/m
		)
	})

	it('draws the camera limit being set in the editor only, never in Preview', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		const viewer = route.slice(route.indexOf('<ClientVectrealViewer'))
		expect(viewer.slice(0, viewer.indexOf('/>'))).toMatch(
			/^\s*cameraLimitsFocus=\{cameraLimitsFocus\}$/m
		)
		// The store's rule (`cameraLimitsDrawingAtom`, pinned in its spec).
		expect(route).toContain(
			'const cameraLimitsFocus = useAtomValue(cameraLimitsDrawingAtom)'
		)
	})
})
