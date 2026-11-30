// @vitest-environment jsdom
/**
 * "Set opening view" writes the default camera and the thumbnail from one
 * frame, and records that frame, so a save can upload the image it approved
 * instead of rendering the frame again.
 */
import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildThumbnailFrameSignature } from '../../../lib/domain/scene/client/scene-change-detection'
import {
	capturedThumbnailFrameAtom,
	sceneMetaAtom,
	viewArrivedAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import { sceneHistoryAtom } from '../../../lib/stores/scene-history-store'
import {
	cameraAtom,
	environmentAtom,
	lightingAtom,
	normalizationAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import { useSceneHistoryRecorder } from '../use-scene-history-recorder'
import {
	useAutomaticOpeningView,
	useOpeningViewCapture
} from './use-opening-view'

import type { ViewerInteractionEvent } from '@vctrl/viewer'
import type { ReactNode } from 'react'

const DATA_URL = 'data:image/webp;base64,b3BlbmluZw=='
const snapshot = {
	position: [3, 1, 4] as [number, number, number],
	rotation: [0, 0.5, 0] as [number, number, number],
	target: [0, 0, 0] as [number, number, number],
	fov: 40
}

/**
 * Stands in for the viewer: the view on screen, which a restore replaces,
 * and the lens each screenshot was shot with.
 */
const viewer = vi.hoisted(() => ({
	shown: null as null | { fov: number },
	screenshot: 'ok' as 'ok' | 'fails',
	shotWith: [] as number[],
	/** Runs while the screenshot is taken, as the author might act meanwhile. */
	whileShooting: null as null | (() => void)
}))

const model = vi.hoisted(() => ({
	file: null as null | object,
	source: null as null | string
}))
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => model
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../publisher-viewer-capture-context', () => ({
	usePublisherViewerCapture: () => ({
		requestSceneCameraSnapshot: async () => viewer.shown,
		requestSceneScreenshot: async () => {
			viewer.shotWith.push(viewer.shown?.fov ?? -1)
			viewer.whileShooting?.()
			return viewer.screenshot === 'ok' ? DATA_URL : null
		},
		restoreSceneCameraSnapshot: (
			view: { fov: number },
			onApplied?: () => void
		) => {
			viewer.shown = view
			onApplied?.()
		}
	})
}))

beforeEach(() => {
	model.file = null
	model.source = null
	viewer.shown = snapshot
	viewer.screenshot = 'ok'
	viewer.shotWith = []
	viewer.whileShooting = null
})

describe('setting the opening view', () => {
	it('records the frame the captured image painted', async () => {
		const store = createStore()
		const environment = { preset: 'studio-key', background: true } as const
		const openingCamera = { cameraId: 'cam-main', name: 'Main', fov: 50 }
		store.set(cameraAtom, { cameras: [openingCamera] })
		// Your view is on the opening camera, with its lens.
		store.set(viewCameraIdAtom, 'cam-main')
		viewer.shown = { ...snapshot, fov: 50 }
		store.set(environmentAtom, environment)
		const lighting = {
			environment: { map: 'studio-key', rotation: 30 }
		} as const
		store.set(lightingAtom, lighting)
		const normalization = { enabled: true, maxSize: 3 }
		store.set(normalizationAtom, normalization)
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)

		const { result } = renderHook(() => useOpeningViewCapture(), { wrapper })
		await act(() => result.current.setOpeningView({ announce: false }))

		expect(store.get(sceneMetaAtom).thumbnailUrl).toBe(DATA_URL)
		expect(store.get(capturedThumbnailFrameAtom)).toEqual({
			thumbnailUrl: DATA_URL,
			frame: buildThumbnailFrameSignature({
				camera: { cameras: [{ ...openingCamera, ...snapshot, fov: 50 }] },
				environment,
				lighting,
				normalization
			})
		})
	})

	it('keeps the opening camera’s limits taking in the view it now opens on', async () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{
					cameraId: 'cam-main',
					name: 'Main',
					constraints: { tilt: { lowest: 0, highest: 5 } }
				}
			]
		})
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)

		const { result } = renderHook(() => useOpeningViewCapture(), { wrapper })
		await act(() => result.current.setOpeningView({ announce: false }))

		// The view looks from 11.3° above the horizon.
		expect(store.get(cameraAtom).cameras?.[0]?.constraints?.tilt).toEqual({
			lowest: 0,
			highest: 12
		})
	})

	describe('from a moved view, with its own lens', () => {
		const setup = (onCamera: string) => {
			const store = createStore()
			store.set(cameraAtom, {
				cameras: [
					{ cameraId: 'cam-main', name: 'Main', fov: 30 },
					{ cameraId: 'side', name: 'Side', fov: 50 }
				]
			})
			store.set(viewCameraIdAtom, onCamera)
			store.set(viewMovedAtom, true)
			// Your view's lens.
			viewer.shown = { ...snapshot, fov: 60 }
			const wrapper = ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
			const { result } = renderHook(() => useOpeningViewCapture(), {
				wrapper
			})
			return { store, setOpeningView: result.current.setOpeningView }
		}

		it('keeps the opening camera’s lens, and shoots the thumbnail with it', async () => {
			const { store, setOpeningView } = setup('cam-main')
			await act(() => setOpeningView({ announce: false }))

			expect(store.get(cameraAtom).cameras?.[0]).toMatchObject({
				position: snapshot.position,
				fov: 30
			})
			expect(viewer.shotWith).toEqual([30])
			// The view is on the camera it last went to.
			expect(store.get(viewMovedAtom)).toBe(false)
		})

		it('leaves the view moved when it last went to another camera', async () => {
			const { store, setOpeningView } = setup('side')
			await act(() => setOpeningView({ announce: false }))

			expect(store.get(cameraAtom).cameras?.[0]?.fov).toBe(30)
			expect(store.get(viewMovedAtom)).toBe(true)
		})

		it('leaves a view that went to a camera meanwhile on it', async () => {
			const { store, setOpeningView } = setup('side')
			viewer.whileShooting = () => store.set(viewArrivedAtom, 'side')
			await act(() => setOpeningView({ announce: false }))

			expect(store.get(viewMovedAtom)).toBe(false)
		})

		it('leaves the view moved when the capture fails', async () => {
			const { store, setOpeningView } = setup('cam-main')
			viewer.screenshot = 'fails'
			await act(() => setOpeningView({ announce: false }))

			expect(store.get(cameraAtom).cameras?.[0]?.fov).toBe(30)
			expect(store.get(viewMovedAtom)).toBe(true)
		})
	})
})

describe('an upload’s own opening view', () => {
	/*
	  Captured without being asked, as the upload's scene begins: it is where
	  undo starts, not a step undo could take back.
	*/
	it('is where the undo history starts, not a step', async () => {
		model.file = {}
		model.source = 'files'
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [{ cameraId: 'cam-main', name: 'Main', fov: 50 }]
		})
		store.set(viewCameraIdAtom, 'cam-main')
		viewer.shown = { ...snapshot, fov: 50 }
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)

		const { result } = renderHook(
			() => {
				useSceneHistoryRecorder()
				return useAutomaticOpeningView()
			},
			{ wrapper }
		)
		await act(async () => {
			result.current({
				type: 'initial_framing_completed'
			} as ViewerInteractionEvent)
		})

		const history = store.get(sceneHistoryAtom)
		expect(history.past).toEqual([])
		expect(history.present?.thumbnail.url).toBe(DATA_URL)
		expect(history.present?.settings.camera).toBe(store.get(cameraAtom))
		expect(store.get(cameraAtom).cameras?.[0]).toMatchObject({
			position: snapshot.position
		})
	})
})
