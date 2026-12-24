// @vitest-environment jsdom
/**
 * The phone frame shows the stage at a phone's shape: the viewer's own box
 * takes that shape, so the canvas renders at it, and the stage keeps the
 * frame clear of every surface floating over it. The tool bar turns it on.
 */
import { TooltipProvider } from '@shared/components/ui/tooltip'
import { act, render, renderHook, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
	enterPreviewModeAtom,
	phoneFrameAtom,
	processAtom
} from '../../../lib/stores/publisher-config-store'
import { optimizationModalAtom } from '../../../lib/stores/scene-optimization-store'
import { PublisherViewerCaptureProvider } from '../publisher-viewer-capture-context'
import {
	PHONE_FRAME_ASPECT,
	PHONE_FRAME_MIN_WIDTH,
	PhoneFrame,
	usePhoneFrameFraming,
	usePhoneFrameStage
} from './phone-frame'
import { ToolBar } from './tool-bar'

import type { ReactNode } from 'react'

// The lens step before a capture reads the model's box from the model on
// stage; none is loaded here.
vi.mock('@vctrl/hooks/use-load-model', async (importOriginal) => ({
	...(await importOriginal<typeof import('@vctrl/hooks/use-load-model')>()),
	useModelContext: () => ({
		file: null,
		optimizer: { getSource: () => null }
	})
}))

const mobile = vi.hoisted(() => ({ isMobile: false }))
vi.mock('@shared/components/hooks/use-mobile', () => ({
	useIsMobile: () => mobile.isMobile
}))

beforeEach(() => {
	mobile.isMobile = false
})

const stageWith = (store = createStore()) =>
	renderHook(() => usePhoneFrameStage(), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<Provider store={store}>{children}</Provider>
		)
	})

describe('usePhoneFrameStage', () => {
	it('leaves the stage alone while the frame is off', () => {
		expect(stageWith().result.current).toEqual({ isPhoneFrame: false })
	})

	it('holds the frame below the tool bar and left of the publish card', () => {
		const store = createStore()
		store.set(phoneFrameAtom, true)
		const { result } = stageWith(store)

		expect(result.current.isPhoneFrame).toBe(true)
		expect(result.current.stageStyle).toEqual({ containerType: 'size' })
		expect(result.current.stageClassName?.split(' ')).toEqual(
			expect.arrayContaining(['pt-17.5', 'md:pl-3', 'md:pr-66'])
		)
	})

	it('steps beside an open tool panel and left of the publish panel', () => {
		const store = createStore()
		store.set(phoneFrameAtom, true)
		store.set(processAtom, (prev) => ({
			...prev,
			showSidebar: true,
			showPublishPanel: true
		}))
		const classes = stageWith(store).result.current.stageClassName?.split(' ')

		expect(classes).toEqual(
			expect.arrayContaining([
				'md:pl-90',
				'md:pr-[calc(var(--container-detail-panel)+17.5rem)]'
			])
		)
		expect(classes).not.toContain('md:pr-66')
	})

	it('takes the stage up to its edge in Preview, where the card leaves', () => {
		const store = createStore()
		store.set(phoneFrameAtom, true)
		store.set(enterPreviewModeAtom)
		const classes = stageWith(store).result.current.stageClassName?.split(' ')

		expect(classes).toContain('md:pr-3')
		expect(classes).not.toContain('md:pr-66')
	})

	it('steps right of the Optimize drawer, and gives labels the same insets', () => {
		const store = createStore()
		store.set(phoneFrameAtom, true)
		store.set(processAtom, (prev) => ({ ...prev, showSidebar: true }))
		store.set(optimizationModalAtom, (prev) => ({ ...prev, isOpen: true }))
		const { stageClassName, insetClassName } = stageWith(store).result.current

		expect(insetClassName?.split(' ')).toEqual(['md:pl-[35.75rem]', 'md:pr-66'])
		expect(stageClassName).toBe(`pt-17.5 pb-3 ${insetClassName}`)
	})

	it('is off on a phone, whose stage already is one', () => {
		mobile.isMobile = true
		const store = createStore()
		store.set(phoneFrameAtom, true)

		expect(stageWith(store).result.current).toEqual({ isPhoneFrame: false })
		// And goes off, so a capture there is not kept at a desktop framing.
		expect(store.get(phoneFrameAtom)).toBe(false)
	})
})

describe('usePhoneFrameFraming', () => {
	const framingWith = (store: ReturnType<typeof createStore>) =>
		renderHook(() => usePhoneFrameFraming(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<Provider store={store}>{children}</Provider>
			)
		}).result.current

	it('keeps a camera’s framing only while the frame is on', () => {
		const store = createStore()
		const kept = framingWith(store)
		expect(kept()).toBeNull()
		store.set(phoneFrameAtom, true)
		expect(kept()).toEqual({})
	})
})

describe('PhoneFrame', () => {
	it("takes the phone's shape inside the stage while active", () => {
		const { container, rerender } = render(
			<PhoneFrame active>
				<canvas />
			</PhoneFrame>
		)
		const frame = container.firstElementChild as HTMLElement

		expect(frame.dataset.phoneFrame).toBe('true')
		expect(parseFloat(frame.style.aspectRatio)).toBeCloseTo(PHONE_FRAME_ASPECT)
		// At most the stage's height allows, and never sized to nothing when
		// the surfaces it clears take the stage's width.
		// Read back as the browser serializes it, to six significant digits.
		const width = frame.style.width.match(
			/^min\(max\((.+), 100cqw\), ([\d.]+)cqh\)$/
		)
		expect(width?.[1]).toBe(PHONE_FRAME_MIN_WIDTH)
		expect(Number(width?.[2])).toBeCloseTo(PHONE_FRAME_ASPECT * 100, 3)

		// The same box, so the viewer inside it is not mounted again.
		const canvas = frame.querySelector('canvas')
		rerender(
			<PhoneFrame active={false}>
				<canvas />
			</PhoneFrame>
		)
		expect(container.firstElementChild).toBe(frame)
		expect(frame.querySelector('canvas')).toBe(canvas)
		expect(frame.dataset.phoneFrame).toBeUndefined()
		expect(frame.style.width).toBe('')
		expect(frame.className).toContain('h-full w-full')
	})
})

describe('ToolBar phone frame button', () => {
	it('turns the frame on and off and says which', () => {
		const store = createStore()
		render(
			<Provider store={store}>
				<MemoryRouter>
					<TooltipProvider>
						<PublisherViewerCaptureProvider>
							<ToolBar />
						</PublisherViewerCaptureProvider>
					</TooltipProvider>
				</MemoryRouter>
			</Provider>
		)
		const button = screen.getByRole('button', { name: 'Phone frame' })

		expect(button.getAttribute('aria-pressed')).toBe('false')
		act(() => button.click())
		expect(store.get(phoneFrameAtom)).toBe(true)
		expect(button.getAttribute('aria-pressed')).toBe('true')
		act(() => button.click())
		expect(store.get(phoneFrameAtom)).toBe(false)
	})
})
