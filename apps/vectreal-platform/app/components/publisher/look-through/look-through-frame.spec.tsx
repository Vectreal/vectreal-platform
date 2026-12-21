// @vitest-environment jsdom
/**
 * Looking through a camera: your view goes into it, and leaving writes the
 * view into the camera as one undo step (Done, or silently another way, with
 * a toast that can undo it), or
 * puts it back (Cancel, Esc). Either way your view returns to where it was.
 */
import { TooltipProvider } from '@shared/components/ui/tooltip'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { useCallback, useEffect, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	cameraToolPathAtom,
	openCameraInCameraToolAtom,
	processAtom,
	sceneMetaAtom,
	viewMovedAtom
} from '../../../lib/stores/publisher-config-store'
import {
	amendSceneHistoryAtom,
	resetSceneHistoryAtom,
	sceneHistoryAtom
} from '../../../lib/stores/scene-history-store'
import {
	cameraAtom,
	lookThroughAtom,
	selectedCameraIdAtom,
	viewCameraIdAtom
} from '../../../lib/stores/scene-settings-store'
import {
	PublisherViewerCaptureProvider,
	usePublisherViewerCapture
} from '../publisher-viewer-capture-context'
import { ToolBar } from '../shell/tool-bar'
import { ToolSidebar } from '../sidebars/tool-sidebar'
import {
	usePendingSceneEdit,
	useSceneHistoryRecorder
} from '../use-scene-history-recorder'
import { LookThroughFrame } from './look-through-frame'
import { useLookThrough } from './use-look-through'

import type { SceneCameraSnapshot } from '@vctrl/viewer'

// The Camera panel's Looks at reads the model on stage; there is none here.
vi.mock('@vctrl/hooks/use-load-model', () => ({
	useModelContext: () => ({
		file: null,
		optimizer: { getSource: () => null }
	})
}))

const toasts = vi.hoisted(() => ({
	shown: [] as Array<{
		message: string
		kind?: 'success' | 'error'
		action?: { label: string; onClick: () => void }
	}>
}))
vi.mock('sonner', () => {
	const toast = Object.assign(
		(message: string, options?: { action?: never }) =>
			toasts.shown.push({ message, action: options?.action }),
		{
			success: (message: string) =>
				toasts.shown.push({ message, kind: 'success' }),
			error: (message: string) => toasts.shown.push({ message, kind: 'error' })
		}
	)
	return { toast }
})

/** Where your view was before looking through. */
const yourView: SceneCameraSnapshot = {
	position: [9, 9, 9],
	rotation: [0, 0, 0],
	target: [0, 0, 0],
	fov: 60,
	framingAspect: 16 / 9,
	viewportAspect: 16 / 9
}
/** Where the author navigated the camera to while looking through. */
const navigated: SceneCameraSnapshot = {
	...yourView,
	position: [2, 3, 4],
	fov: 40
}

const viewer = vi.hoisted(() => ({
	shown: null as null | SceneCameraSnapshot,
	restored: [] as SceneCameraSnapshot[],
	commands: [] as unknown[]
}))

function FakeViewer() {
	const capture = usePublisherViewerCapture()
	useEffect(() => {
		capture.registerSceneCameraSnapshotCapture(async () => viewer.shown)
		capture.registerSceneScreenshotCapture(
			async () => 'data:image/webp;base64,eA=='
		)
		capture.registerSceneCameraSnapshotRestore((view, onApplied) => {
			viewer.shown = view
			viewer.restored.push(view)
			onApplied?.()
		})
		capture.registerCommandExecutor({
			execute: (command) => viewer.commands.push(command)
		})
	}, [capture])
	return null
}

let enter: (cameraId: string) => Promise<void>
function Entry() {
	enter = useLookThrough().enter
	useSceneHistoryRecorder()
	return null
}

/** The router and tooltip context the tool bar reads. */
const Shell = ({ children }: { children: ReactNode }) => (
	<MemoryRouter>
		<TooltipProvider>{children}</TooltipProvider>
	</MemoryRouter>
)

const setup = () => {
	const store = createStore()
	store.set(cameraAtom, {
		cameras: [
			{
				cameraId: 'front',
				name: 'Front',
				initial: true,
				position: [0, 0, 5],
				fov: 50
			},
			{
				cameraId: 'side',
				name: 'Side',
				position: [5, 0, 0],
				fov: 40,
				framingAspect: 1
			}
		]
	})
	store.set(selectedCameraIdAtom, 'side')
	// Look through starts from the camera's detail.
	store.set(cameraToolPathAtom, ['camera'])
	store.set(viewCameraIdAtom, 'front')
	store.set(viewMovedAtom, true)
	store.set(sceneMetaAtom, (meta) => ({ ...meta, thumbnailUrl: 'saved.webp' }))
	store.set(processAtom, (prev) => ({
		...prev,
		mode: 'compose',
		activeComposeTool: 'camera-controls',
		showSidebar: true
	}))
	store.set(resetSceneHistoryAtom)
	render(
		<Provider store={store}>
			<PublisherViewerCaptureProvider>
				<FakeViewer />
				<Entry />
				{/* Takes Esc for itself, as the drill-down's back does. */}
				<div
					data-testid="panel"
					tabIndex={0}
					onKeyDown={(event) => event.stopPropagation()}
				>
					<input aria-label="Name" />
				</div>
				<ToolBar />
				<LookThroughFrame />
			</PublisherViewerCaptureProvider>
		</Provider>,
		{ wrapper: Shell }
	)
	return store
}

const side = (store: ReturnType<typeof createStore>) =>
	store.get(cameraAtom).cameras?.find((entry) => entry.cameraId === 'side')

/** Enters Side, then navigates it, as the author would. */
const lookThroughSide = async (store: ReturnType<typeof createStore>) => {
	viewer.shown = yourView
	await act(() => enter('side'))
	// The viewer arrives, then the author moves the view.
	act(() => {
		store.set(viewCameraIdAtom, 'side')
		store.set(viewMovedAtom, true)
	})
	viewer.shown = navigated
	return screen.findByRole('toolbar', { name: 'Publisher tools' })
}

/** Your view is back where it was before looking through. */
const expectViewBack = (store: ReturnType<typeof createStore>) => {
	expect(store.get(lookThroughAtom)).toBeNull()
	expect(store.get(viewCameraIdAtom)).toBe('front')
	expect(store.get(viewMovedAtom)).toBe(true)
	expect(viewer.restored.at(-1)).toEqual(yourView)
}

beforeEach(() => {
	toasts.shown = []
	viewer.shown = null
	viewer.restored = []
	viewer.commands = []
})

describe('Look through in the tool bar', () => {
	it('turns the tool bar into its way out: no tools, the camera, Cancel and Done', async () => {
		const store = setup()
		const bar = await lookThroughSide(store)

		expect(bar.textContent).toContain('Looking through “Side”')
		// The tools leave as they do for Preview.
		await waitFor(() =>
			expect(screen.queryByRole('button', { name: 'Camera' })).toBeNull()
		)
		expect(screen.queryByRole('button', { name: /Preview/ })).toBeNull()
		expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()

		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		expect(screen.getByRole('button', { name: 'Camera' })).toBeTruthy()
	})

	it('is the only Look through surface: no second bar', async () => {
		const store = setup()
		await lookThroughSide(store)

		expect(screen.getAllByText(/Looking through/)).toHaveLength(1)
	})
})

describe('Look through framing', () => {
	const frame = () =>
		document.querySelector<HTMLElement>('[data-look-through-frame]')

	it('dims only outside the camera’s frame, sized to the stage either way', async () => {
		const store = setup()
		await lookThroughSide(store)

		const outline = frame()?.firstElementChild as HTMLElement
		// Side is framed square: the clear area is the largest square the
		// stage holds, whichever side is longer.
		expect(outline.style.width).toBe('min(100cqw, 100cqh)')
		expect(outline.style.aspectRatio).toBe('1 / 1')
		// A light dim outside it with a thin line at its edge, never a cover,
		// and never in the way.
		expect(outline.className).toContain('rgb(0_0_0/0.18)')
		expect(outline.className).toContain('0_0_0_1px_rgb(var(--orange-rgb)/0.8)')
		expect(frame()?.className).toContain('pointer-events-none')
	})

	it('draws no frame for a camera that stores no frame shape', async () => {
		const store = setup()
		act(() => store.set(selectedCameraIdAtom, 'front'))
		viewer.shown = yourView
		await act(() => enter('front'))

		expect(store.get(lookThroughAtom)?.cameraId).toBe('front')
		expect(
			screen.getByRole('toolbar', { name: 'Publisher tools' }).textContent
		).toContain('Looking through “Front”')
		expect(frame()).toBeNull()
	})
})

describe('Look through', () => {
	it('flies your view into the camera, says so, and takes focus to Done', async () => {
		const store = setup()
		const bar = await lookThroughSide(store)

		expect(viewer.commands).toContainEqual({
			type: 'activate_camera',
			cameraId: 'side'
		})
		expect(bar.textContent).toContain('Looking through “Side”')
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Done' })
		)
	})

	it('writes the view into the camera on Done, without a toast', async () => {
		const store = setup()
		await lookThroughSide(store)

		fireEvent.click(screen.getByRole('button', { name: 'Done' }))

		await waitFor(() => expect(side(store)?.position).toEqual([2, 3, 4]))
		// The camera's lens is the one on screen while looking through.
		expect(side(store)?.fov).toBe(40)
		expect(toasts.shown).toEqual([])
		await waitFor(() => expectViewBack(store))
	})

	it('writes nothing on Done when the view never left the camera', async () => {
		const store = setup()
		viewer.shown = yourView
		await act(() => enter('side'))
		// The viewer arrives; the author looks and leaves without moving it. A
		// capture would store whatever shape the stage has as its framing.
		act(() => {
			store.set(viewCameraIdAtom, 'side')
			store.set(viewMovedAtom, false)
		})
		viewer.shown = { ...navigated, framingAspect: 9 / 19.5 }
		fireEvent.click(await screen.findByRole('button', { name: 'Done' }))

		await waitFor(() => expectViewBack(store))
		expect(side(store)).toMatchObject({ position: [5, 0, 0], framingAspect: 1 })
		expect(toasts.shown).toEqual([])
	})

	it('writes nothing, and says nothing, when another tool ends an unmoved look', async () => {
		const store = setup()
		viewer.shown = yourView
		await act(() => enter('side'))
		act(() => {
			store.set(viewCameraIdAtom, 'side')
			store.set(viewMovedAtom, false)
		})
		viewer.shown = navigated
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)

		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		expect(side(store)?.position).toEqual([5, 0, 0])
		expect(toasts.shown).toEqual([])
	})

	it('puts the camera back on Cancel, lens edits included', async () => {
		const store = setup()
		await lookThroughSide(store)
		// Field of view, changed while looking through.
		act(() =>
			store.set(cameraAtom, (camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === 'side' ? { ...entry, fov: 70 } : entry
				)
			}))
		)

		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

		await waitFor(() => expect(side(store)?.fov).toBe(40))
		expect(side(store)?.position).toEqual([5, 0, 0])
		await waitFor(() => expectViewBack(store))
	})

	it('cancels on Esc, before anything in the panel takes it', async () => {
		const store = setup()
		await lookThroughSide(store)

		fireEvent.keyDown(screen.getByTestId('panel'), { key: 'Escape' })

		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		expect(side(store)?.position).toEqual([5, 0, 0])
	})

	it('leaves Esc in a field to the field', async () => {
		const store = setup()
		await lookThroughSide(store)

		fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), {
			key: 'Escape'
		})

		expect(store.get(lookThroughAtom)).not.toBeNull()
	})

	it('keeps edits other than the view on Cancel', async () => {
		const store = setup()
		await lookThroughSide(store)
		act(() =>
			store.set(cameraAtom, (camera) => ({
				...camera,
				cameras: camera.cameras?.map((entry) =>
					entry.cameraId === 'side' ? { ...entry, name: 'Profile' } : entry
				)
			}))
		)

		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		expect(side(store)?.name).toBe('Profile')
	})

	it('says so when the view cannot be captured, and leaves the camera', async () => {
		const store = setup()
		await lookThroughSide(store)
		viewer.shown = null

		fireEvent.click(screen.getByRole('button', { name: 'Done' }))

		await waitFor(() =>
			expect(toasts.shown).toEqual([
				{ message: 'Could not capture the viewport.', kind: 'error' }
			])
		)
		expect(side(store)?.position).toEqual([5, 0, 0])
	})

	it('writes the opening camera on Done with no toast', async () => {
		const store = setup()
		act(() => store.set(selectedCameraIdAtom, 'front'))
		viewer.shown = yourView
		await act(() => enter('front'))
		// The author moves the view.
		act(() => store.set(viewMovedAtom, true))
		viewer.shown = navigated

		fireEvent.click(await screen.findByRole('button', { name: 'Done' }))

		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		// Through the camera's own 50°, framing what the 40° view framed: its
		// distance from the point it looks at times tan 20° / tan 25°.
		const factor =
			Math.tan((20 * Math.PI) / 180) / Math.tan((25 * Math.PI) / 180)
		await waitFor(() => {
			const position = store.get(cameraAtom).cameras?.[0]?.position as
				number[] | undefined
			;[2, 3, 4].forEach((value, i) =>
				expect(position?.[i]).toBeCloseTo(value * factor)
			)
		})
		expect(toasts.shown).toEqual([])
	})

	it('writes the view when another tool opens, with a toast that undoes it', async () => {
		const store = setup()
		await lookThroughSide(store)

		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)

		await waitFor(() => expect(toasts.shown).toHaveLength(1))
		expect(side(store)?.position).toEqual([2, 3, 4])
		expect(toasts.shown[0]?.message).toBe('Side camera updated')
		await waitFor(() => expectViewBack(store))

		expect(toasts.shown[0]?.action?.label).toBe('Undo')
		act(() => toasts.shown[0]?.action?.onClick())
		expect(side(store)?.position).toEqual([5, 0, 0])
		expect(side(store)?.fov).toBe(40)
		// Taken back as the step it was: Redo puts it back again.
		expect(store.get(sceneHistoryAtom).future).toHaveLength(1)
	})

	it('leaves the camera when edits came after it, and says to use Undo', async () => {
		const store = setup()
		await lookThroughSide(store)
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)
		await waitFor(() => expect(toasts.shown).toHaveLength(1))
		await act(async () =>
			store.set(cameraAtom, (previous) => ({
				...previous,
				cameras: previous.cameras?.map((entry) =>
					entry.cameraId === 'front' ? { ...entry, name: 'Hero' } : entry
				)
			}))
		)

		act(() => toasts.shown[0]?.action?.onClick())

		expect(side(store)?.position).toEqual([2, 3, 4])
		expect(toasts.shown.at(-1)?.message).toBe(
			'Edits came after it. Use Undo to step back to it.'
		)
	})

	it('counts an edit a panel still holds back as one made after it', async () => {
		const store = setup()
		let held = true
		function HoldingPanel() {
			usePendingSceneEdit(
				useCallback(() => {
					if (!held) return
					held = false
					store.set(cameraAtom, (previous) => ({
						...previous,
						cameras: previous.cameras?.map((entry) =>
							entry.cameraId === 'front' ? { ...entry, name: 'Hero' } : entry
						)
					}))
				}, [])
			)
			return null
		}
		render(
			<Provider store={store}>
				<HoldingPanel />
			</Provider>
		)
		await lookThroughSide(store)
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)
		await waitFor(() => expect(toasts.shown).toHaveLength(1))

		act(() => toasts.shown[0]?.action?.onClick())

		expect(side(store)?.position).toEqual([2, 3, 4])
	})

	it('still undoes the camera after a write that is not an edit rewrote history', async () => {
		const store = setup()
		await lookThroughSide(store)
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)
		await waitFor(() => expect(toasts.shown).toHaveLength(1))
		// As a save's artwork rewrite does: every step is rebuilt.
		act(() => store.set(amendSceneHistoryAtom, (settings) => ({ ...settings })))

		act(() => toasts.shown[0]?.action?.onClick())

		expect(side(store)?.position).toEqual([5, 0, 0])
	})

	it('waits to undo while the camera is looked through again', async () => {
		const store = setup()
		await lookThroughSide(store)
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)
		await waitFor(() => expect(toasts.shown).toHaveLength(1))
		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'camera-controls'
			}))
		)
		await lookThroughSide(store)
		expect(store.get(lookThroughAtom)).not.toBeNull()

		act(() => toasts.shown[0]?.action?.onClick())

		expect(side(store)?.position).toEqual([2, 3, 4])
		expect(toasts.shown.at(-1)?.message).toBe('Leave Look through to undo it.')
	})

	it('offers no Undo when leaving changed nothing, and leaves the step before it', async () => {
		const store = setup()
		await lookThroughSide(store)
		fireEvent.click(screen.getByRole('button', { name: 'Done' }))
		await waitFor(() => expect(side(store)?.position).toEqual([2, 3, 4]))
		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())

		// In again, and out through another tool without moving.
		await lookThroughSide(store)
		act(() =>
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
		)

		await waitFor(() => expect(toasts.shown).toHaveLength(1))
		expect(toasts.shown[0]?.message).toBe('Side camera updated')
		expect(toasts.shown[0]?.action).toBeUndefined()
		expect(side(store)?.position).toEqual([2, 3, 4])
	})

	it('leaves Cmd/Ctrl+Z and Esc in a dialog open on top to the dialog', async () => {
		const store = setup()
		await lookThroughSide(store)
		render(
			<div role="dialog">
				<button>Inside</button>
			</div>
		)

		fireEvent.keyDown(screen.getByRole('button', { name: 'Inside' }), {
			key: 'z',
			metaKey: true
		})
		fireEvent.keyDown(screen.getByRole('button', { name: 'Inside' }), {
			key: 'Escape'
		})

		expect(store.get(lookThroughAtom)).not.toBeNull()
	})

	it('cancels on Cmd/Ctrl+Z, which the Publisher’s undo then leaves alone', async () => {
		const store = setup()
		await lookThroughSide(store)
		let reachedUndo = false
		const listen = (event: KeyboardEvent) => {
			reachedUndo = !event.defaultPrevented
		}
		window.addEventListener('keydown', listen)

		fireEvent.keyDown(screen.getByTestId('panel'), { key: 'z', metaKey: true })

		window.removeEventListener('keydown', listen)
		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		expect(side(store)?.position).toEqual([5, 0, 0])
		expect(reachedUndo).toBe(false)
	})

	it('writes the view when the camera’s view is closed', async () => {
		const store = setup()
		await lookThroughSide(store)

		act(() => store.set(cameraToolPathAtom, []))

		await waitFor(() => expect(side(store)?.position).toEqual([2, 3, 4]))
		expect(toasts.shown[0]?.message).toBe('Side camera updated')
	})

	it('stays on while the camera’s Limits are open', async () => {
		const store = setup()
		await lookThroughSide(store)

		act(() => store.set(cameraToolPathAtom, ['camera', 'limits']))

		expect(store.get(lookThroughAtom)).not.toBeNull()
		expect(
			screen.getByRole('toolbar', { name: 'Publisher tools' }).textContent
		).toContain('Looking through')
	})

	it('writes the view when another camera is selected', async () => {
		const store = setup()
		await lookThroughSide(store)

		act(() => store.set(selectedCameraIdAtom, 'front'))

		await waitFor(() => expect(side(store)?.position).toEqual([2, 3, 4]))
		expect(toasts.shown[0]?.message).toBe('Side camera updated')
	})

	it('leaves a hotspot’s camera for another tool, wherever your view was', async () => {
		const store = setup()
		act(() => {
			store.set(cameraAtom, (camera) => ({
				...camera,
				cameras: [
					...(camera.cameras ?? []),
					{
						cameraId: 'knob',
						name: 'Knob',
						kind: 'hotspot',
						position: [1, 1, 1]
					}
				]
			}))
			// Your view was already on the hotspot's camera.
			store.set(viewCameraIdAtom, 'knob')
			store.set(selectedCameraIdAtom, 'knob')
		})
		viewer.shown = yourView
		await act(() => enter('knob'))

		// Another tool, which also puts the selection back.
		act(() => {
			store.set(processAtom, (prev) => ({
				...prev,
				activeComposeTool: 'lighting'
			}))
			store.set(selectedCameraIdAtom, 'front')
		})

		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		await waitFor(() => expect(store.get(viewCameraIdAtom)).toBe('front'))
	})

	it('undoes the opening thumbnail with the opening camera', async () => {
		const store = setup()
		act(() => store.set(selectedCameraIdAtom, 'front'))
		viewer.shown = yourView
		await act(() => enter('front'))
		act(() => {
			store.set(viewCameraIdAtom, 'front')
			store.set(viewMovedAtom, true)
		})
		viewer.shown = navigated

		act(() =>
			store.set(processAtom, (prev) => ({ ...prev, showSidebar: false }))
		)

		await waitFor(() => expect(toasts.shown).toHaveLength(1))
		expect(store.get(sceneMetaAtom).thumbnailUrl).not.toBe('saved.webp')

		act(() => toasts.shown[0]?.action?.onClick())
		expect(store.get(sceneMetaAtom).thumbnailUrl).toBe('saved.webp')
	})
})

/**
 * On a phone the tool panel is a modal drawer whose backdrop sat over the
 * tool bar: a tap on Cancel closed the drawer, which ended Look through as
 * leaving the tool, and saved. The panel now steps aside while looking
 * through, so Cancel is Cancel.
 */
describe('Look through on a phone', () => {
	globalThis.ResizeObserver ??= class {
		observe() {}
		unobserve() {}
		disconnect() {}
	}

	it('cancels on Cancel, saving nothing', async () => {
		const store = createStore()
		store.set(cameraAtom, {
			cameras: [
				{
					cameraId: 'side',
					name: 'Side',
					initial: true,
					position: [5, 0, 0],
					target: [0, 0, 0],
					fov: 40
				}
			]
		})
		store.set(viewCameraIdAtom, 'side')
		store.set(openCameraInCameraToolAtom, 'side')
		render(
			<Provider store={store}>
				<PublisherViewerCaptureProvider>
					<FakeViewer />
					<Entry />
					<ToolBar />
					<ToolSidebar isMobile />
					<LookThroughFrame />
				</PublisherViewerCaptureProvider>
			</Provider>,
			{ wrapper: Shell }
		)
		await screen.findByRole('heading', { name: 'Side' })
		viewer.shown = yourView
		await act(() => enter('side'))
		viewer.shown = navigated

		// The drawer steps aside, leaving the bar free to tap.
		await waitFor(() =>
			expect(screen.queryByRole('heading', { name: 'Side' })).toBeNull()
		)
		expect(store.get(lookThroughAtom)).not.toBeNull()
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

		await waitFor(() => expect(store.get(lookThroughAtom)).toBeNull())
		expect(side(store)?.position).toEqual([5, 0, 0])
		expect(toasts.shown).toEqual([])
	})
})
