// @vitest-environment jsdom
/**
 * "Set opening view" writes the default camera and the thumbnail from one
 * frame, and records that frame, so a save can upload the image it approved
 * instead of rendering the frame again.
 */
import { act, renderHook } from '@testing-library/react'
import { DEFAULT_CAMERA_FOV } from '@vctrl/core/scene-camera'
import { createStore, Provider } from 'jotai'
import { Box3, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildThumbnailFrameSignature } from '../../../lib/domain/scene/client/scene-change-detection'
import {
	capturedThumbnailFrameAtom,
	phoneFrameAtom,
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
	useOpeningViewCapture,
	withLensFraming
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
	/** The camera the last screenshot was shot through, if one was given. */
	shotThrough: null as null | object,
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
		requestSceneScreenshot: async (options?: { camera?: object }) => {
			viewer.shotThrough = options?.camera ?? null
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
	viewer.shotThrough = null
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

	it('keeps the opening camera’s framing when set in the phone frame', async () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{ cameraId: 'cam-main', name: 'Main', fov: 40, framingAspect: 2 }
			]
		})
		store.set(viewCameraIdAtom, 'cam-main')
		store.set(phoneFrameAtom, true)
		// Taken on a phone-shaped stage, framed at it.
		viewer.shown = {
			...snapshot,
			position: [0, 0, 10],
			framingAspect: 0.5,
			viewportAspect: 0.5
		} as typeof viewer.shown
		const wrapper = ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)

		const { result } = renderHook(() => useOpeningViewCapture(), { wrapper })
		await act(() => result.current.setOpeningView({ announce: false }))

		// Framed at the camera's 2, a quarter of the way in, so the phone's fit
		// (2 / 0.5) puts it back where it was taken.
		const framed = { framingAspect: 2, position: [0, 0, 2.5] }
		expect(store.get(cameraAtom).cameras?.[0]).toMatchObject(framed)
		// And the thumbnail is shot through the camera as stored.
		expect(viewer.shotThrough).toMatchObject(framed)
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

			// Moved back so the camera's 30° frames what your view's 60° did.
			const factor = Math.tan(Math.PI / 6) / Math.tan(Math.PI / 12)
			expect(store.get(cameraAtom).cameras?.[0]).toMatchObject({
				position: snapshot.position.map((value) => value * factor),
				fov: 30
			})
			expect(viewer.shotWith).toEqual([30])
			// The view is on the camera it last went to.
			expect(store.get(viewMovedAtom)).toBe(false)
		})

		it('stores the default lens in a camera with none, not the one on screen', async () => {
			const { store, setOpeningView } = setup('side')
			store.set(cameraAtom, {
				cameras: [
					{ cameraId: 'cam-main', name: 'Main' },
					{ cameraId: 'side', name: 'Side', fov: 50 }
				]
			})
			// Resting on Side, unmoved: the lens on screen is Side's 35.
			store.set(viewMovedAtom, false)
			viewer.shown = { ...snapshot, fov: 35 }
			await act(() => setOpeningView({ announce: false }))

			expect(store.get(cameraAtom).cameras?.[0]?.fov).toBe(DEFAULT_CAMERA_FOV)
			expect(viewer.shotWith).toEqual([DEFAULT_CAMERA_FOV])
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

describe('withLensFraming', () => {
	// What a camera at 31° frames of a view seen through your view's 60°.
	const view = {
		...snapshot,
		position: [0, 3, 4] as [number, number, number],
		target: [0, 1, 0] as [number, number, number],
		fov: 60,
		framingAspect: 16 / 9,
		viewportAspect: 16 / 9
	}
	const halfWidth = (pose: typeof view) => {
		const [x, y, z] = pose.position
		const [tx, ty, tz] = pose.target
		const distance = Math.hypot(x - tx, y - ty, z - tz)
		return distance * Math.tan((pose.fov * Math.PI) / 180 / 2)
	}

	it('moves a narrower lens back until it frames the same width at the point it looks at', () => {
		const framed = withLensFraming(view, 31)

		expect(framed.fov).toBe(31)
		expect(halfWidth(framed)).toBeCloseTo(halfWidth(view))
		// Along the same line, about twice as far (tan 30° / tan 15.5°).
		expect(framed.target).toEqual(view.target)
		expect(framed.position[0]).toBe(0)
		expect((framed.position[2] - 0) / 4).toBeCloseTo(
			Math.tan(Math.PI / 6) / Math.tan((15.5 * Math.PI) / 180)
		)
	})

	it('brings a wider lens closer, and keeps the framing aspects', () => {
		const framed = withLensFraming({ ...view, framingAspect: 0.5 }, 90)

		expect(halfWidth(framed)).toBeCloseTo(halfWidth(view))
		expect(framed.position[2]).toBeCloseTo(4 * Math.tan(Math.PI / 6))
		expect(framed.framingAspect).toBe(0.5)
		expect(framed.viewportAspect).toBe(view.viewportAspect)
	})

	it('changes nothing for the lens already on the view', () => {
		expect(withLensFraming(view, 60).position).toEqual(view.position)
	})

	it('stops at the model’s box rather than leaving it through a wall', () => {
		// An interior shot: the camera at z 4 inside a box reaching z 5.
		const box = new Box3(new Vector3(-5, 0, -5), new Vector3(5, 5, 5))
		const framed = withLensFraming(view, 31, box)

		expect(framed.fov).toBe(31)
		expect(framed.position[2]).toBeGreaterThan(4.9)
		expect(framed.position[2]).toBeLessThanOrEqual(5)
	})

	it('stops short of a model it would pass through on the way', () => {
		// Looking at a point past the model: a wider lens comes closer, through
		// the model, toward a point beyond it.
		// The line enters the box at z 2.4 and would end past it, at z 1.33.
		const box = new Box3(new Vector3(-1, 1.5, 1.6), new Vector3(1, 2.5, 2.4))
		const framed = withLensFraming(view, 120, box)
		const at = new Vector3(...framed.position)

		expect(box.containsPoint(at)).toBe(false)
		// Stopped at the box's near face, not past it.
		expect(at.z).toBeGreaterThan(2.39)
	})

	it('moves a camera standing on the box’s surface off it', () => {
		// The camera at z 4 on the face of a box reaching z 4, moving back out.
		const box = new Box3(new Vector3(-5, 0, -5), new Vector3(5, 5, 4))
		const framed = withLensFraming(view, 31, box)

		expect(framed.position[2]).toBeGreaterThan(8)
	})

	it('stays inside a wall it stands close to, and outside a box it stands close to', () => {
		// Inside, a hair from the face it moves toward: it stops on the face.
		const around = new Box3(new Vector3(-5, 0, -5), new Vector3(5, 5, 4.0001))
		expect(withLensFraming(view, 31, around).position[2]).toBeLessThanOrEqual(
			4.0001
		)
		// Outside, a hair from a box behind it: it stays put, outside.
		const behind = new Box3(new Vector3(-5, 0, 4.0001), new Vector3(5, 10, 12))
		expect(
			behind.containsPoint(
				new Vector3(...withLensFraming(view, 31, behind).position)
			)
		).toBe(false)
	})

	it('does not pass through a box of no depth on its way', () => {
		const sheet = new Box3(new Vector3(-5, 0, 6), new Vector3(5, 10, 6))
		expect(withLensFraming(view, 31, sheet).position[2]).toBeLessThan(6)
	})

	it('stops short of a box behind a camera outside it', () => {
		// Looking away from the model: moving back would land in it.
		const box = new Box3(new Vector3(-1, 0, 6), new Vector3(1, 10, 12))
		const framed = withLensFraming(view, 31, box)

		expect(framed.position[2]).toBeGreaterThan(5.9)
		expect(framed.position[2]).toBeLessThan(6)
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
