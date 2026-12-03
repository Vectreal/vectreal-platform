// @vitest-environment jsdom
/**
 * Publish › What visitors see: one row per visitor control, each the same
 * stored setting its tool writes, pointing at its control on the canvas and
 * leading to that tool.
 */
import { Accordion } from '@shared/components/ui/accordion'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, describe, expect, it } from 'vitest'

import {
	enterPreviewModeAtom,
	litVisitorControlAtom,
	processAtom,
	publishViewOpenAtom,
	showsVisitorChromeAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	animationAtom,
	presentationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { WhatVisitorsSee } from './what-visitors-see'

import type { AnimationSettings } from '@vctrl/core'

afterEach(cleanup)

function renderSection(
	prepare?: (store: ReturnType<typeof createStore>) => void
) {
	const store = createStore()
	prepare?.(store)
	render(
		<Provider store={store}>
			<Accordion type="multiple" defaultValue={['visitors']}>
				<WhatVisitorsSee />
			</Accordion>
		</Provider>
	)
	return store
}

const row = (control: string) =>
	document.querySelector<HTMLElement>(`[data-visitor-control="${control}"]`)!
const switchOf = (name: string) => screen.getByRole('switch', { name })

const ANIMATED: AnimationSettings = {
	enabled: true,
	mode: 'simultaneous',
	autoplay: true,
	loopSequence: false,
	showControls: false,
	clips: []
}

describe('What visitors see', () => {
	it('lists every visitor control, in order', () => {
		renderSection()
		expect(
			[...document.querySelectorAll('[data-visitor-control]')].map((element) =>
				element.getAttribute('data-visitor-control')
			)
		).toEqual(['info', 'hints', 'fullscreen', 'switcher', 'playback', 'back'])
	})

	it('writes the stored setting its tool writes', () => {
		const store = renderSection((store) =>
			store.set(presentationAtom, (previous) => ({
				...previous,
				showFullscreenButton: false,
				showInteractionHint: false
			}))
		)
		fireEvent.click(switchOf('Full screen'))
		expect(store.get(presentationAtom).showFullscreenButton).toBe(true)
		fireEvent.click(switchOf('Hints'))
		expect(store.get(presentationAtom).showInteractionHint).toBe(true)
	})

	it('turns playback on for a scene that animates', () => {
		const store = renderSection((store) => store.set(animationAtom, ANIMATED))
		fireEvent.click(switchOf('Playback'))
		expect(store.get(animationAtom)?.showControls).toBe(true)
	})

	it('offers no switch that would change nothing yet, and says why', () => {
		renderSection()
		expect(switchOf('Camera switcher').hasAttribute('disabled')).toBe(true)
		expect(row('switcher').textContent).toContain(
			'Shown once the scene has two cameras to switch between.'
		)
		expect(switchOf('Playback').hasAttribute('disabled')).toBe(true)
		expect(switchOf('Back to scene view').hasAttribute('disabled')).toBe(true)
	})

	it('names the controls a visitor gets while closed', () => {
		renderSection((store) =>
			store.set(presentationAtom, (previous) => ({
				...previous,
				showFullscreenButton: true,
				showInteractionHint: false
			}))
		)
		const trigger = screen.getByRole('button', { name: 'What visitors see' })
		expect(
			document.getElementById(trigger.getAttribute('aria-describedby') ?? '')
				?.textContent
		).toBe('Info button · Full screen')
	})

	it('lights the control a row is pointed at or focused, and only while it is', () => {
		const store = renderSection()
		fireEvent.pointerEnter(row('fullscreen'))
		expect(store.get(litVisitorControlAtom)).toBe('fullscreen')
		fireEvent.pointerLeave(row('fullscreen'))
		expect(store.get(litVisitorControlAtom)).toBeNull()

		fireEvent.focus(switchOf('Info button'))
		expect(store.get(litVisitorControlAtom)).toBe('info')
		fireEvent.blur(switchOf('Info button'))
		expect(store.get(litVisitorControlAtom)).toBeNull()
	})

	it('leads the camera switcher to the Camera tool', () => {
		const store = renderSection()
		fireEvent.click(
			row('switcher').querySelector('button:not([role="switch"])')!
		)
		expect(store.get(processAtom).activeComposeTool).toBe('camera-controls')
	})

	it('keeps Hints here only, with no tool to lead to', () => {
		renderSection()
		expect(row('hints').querySelector('button:not([role="switch"])')).toBeNull()
	})

	it('leads Back to scene view to the Hotspots tool', () => {
		const store = renderSection()
		fireEvent.click(row('back').querySelector('button:not([role="switch"])')!)
		expect(store.get(processAtom).activeComposeTool).toBe('hotspots')
	})

	it("leads to the control's tool", () => {
		const store = renderSection((store) =>
			store.set(processAtom, (previous) => ({
				...previous,
				showPublishPanel: true
			}))
		)
		fireEvent.click(
			row('playback').querySelector('button:not([role="switch"])')!
		)
		expect(store.get(processAtom)).toMatchObject({
			mode: 'compose',
			activeComposeTool: 'animation',
			showSidebar: true,
			showPublishPanel: false
		})
	})
})

describe('the canvas draws the visitor controls', () => {
	it('while the Publish view is open in the publish panel, or in Preview', () => {
		const store = createStore()
		expect(store.get(showsVisitorChromeAtom)).toBe(false)
		store.set(publishViewOpenAtom, true)
		// The view's own flag outlives the panel only for a frame; the panel
		// decides.
		expect(store.get(showsVisitorChromeAtom)).toBe(false)
		store.set(processAtom, (previous) => ({
			...previous,
			showPublishPanel: true
		}))
		expect(store.get(showsVisitorChromeAtom)).toBe(true)
		store.set(publishViewOpenAtom, false)
		expect(store.get(showsVisitorChromeAtom)).toBe(false)
		store.set(enterPreviewModeAtom)
		expect(store.get(showsVisitorChromeAtom)).toBe(true)
	})
})
