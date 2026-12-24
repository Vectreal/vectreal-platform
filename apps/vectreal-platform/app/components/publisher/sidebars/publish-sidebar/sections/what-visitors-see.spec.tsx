// @vitest-environment jsdom
/**
 * Publish › What visitors see: one row per visitor control, each the same
 * stored setting its tool writes, on the sidebar's shared row, pointing at its
 * control on the canvas and naming that tool in its info tooltip.
 */
import { Accordion } from '@shared/components/ui/accordion'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	enterPreviewModeAtom,
	litVisitorControlAtom,
	processAtom,
	publishViewOpenAtom,
	showsVisitorChromeAtom,
	stageMaterialVariantsAtom
} from '../../../../../lib/stores/publisher-config-store'
import {
	animationAtom,
	cameraAtom,
	controlsAtom,
	presentationAtom
} from '../../../../../lib/stores/scene-settings-store'
import { WhatVisitorsSee } from './what-visitors-see'

import type { AnimationSettings } from '@vctrl/core'

vi.mock('../../../publisher-viewer-capture-context', () => ({
	usePublisherViewerCapture: () => ({ commandExecutor: { current: null } })
}))

// Radix's popper measures an open tooltip's trigger with a ResizeObserver,
// which jsdom does not implement.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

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
/** What a row's info tooltip says, opened as a keyboard would. */
async function aboutOf(label: string) {
	const trigger = screen.getByRole('button', { name: `About ${label}` })
	await act(async () => trigger.focus())
	const text =
		document.getElementById(trigger.getAttribute('aria-describedby') ?? '')
			?.textContent ?? ''
	await act(async () => trigger.blur())
	return text
}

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
		).toEqual([
			'info',
			'hints',
			'fullscreen',
			'view',
			'variants',
			'switcher',
			'playback',
			'back'
		])
	})

	it('keeps a variant picker saved on for a model without two variants within reach, to turn off', async () => {
		const store = renderSection((store) =>
			store.set(presentationAtom, (previous) => ({
				...previous,
				showMaterialVariantPicker: true
			}))
		)
		// Not counted as a control visitors get: the viewer cannot draw it.
		const trigger = screen.getByRole('button', { name: 'What visitors see' })
		expect(
			document.getElementById(trigger.getAttribute('aria-describedby') ?? '')
				?.textContent
		).not.toContain('Variant picker')
		expect(await aboutOf('Variant picker')).toContain(
			'Shown once the model has two material variants.'
		)

		fireEvent.click(switchOf('Variant picker'))
		expect(store.get(presentationAtom).showMaterialVariantPicker).toBe(false)
	})

	it('offers the variant picker once the model has two variants, and opens it on the first', () => {
		const store = renderSection((store) =>
			store.set(stageMaterialVariantsAtom, {
				variant: null,
				variants: ['Peacock']
			})
		)
		expect(switchOf('Variant picker')).toHaveProperty('disabled', true)

		act(() =>
			store.set(stageMaterialVariantsAtom, {
				variant: null,
				variants: ['Mango', 'Peacock']
			})
		)
		fireEvent.click(switchOf('Variant picker'))

		expect(store.get(presentationAtom)).toMatchObject({
			showMaterialVariantPicker: true,
			materialVariant: 'Mango'
		})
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

	it('writes the zoom and turn buttons to the scene, and says what they do', async () => {
		const store = renderSection()
		fireEvent.click(switchOf('Zoom and turn buttons'))
		expect(store.get(presentationAtom).showViewButtons).toBe(true)
		expect(await aboutOf('Zoom and turn buttons')).toBe(
			"Right edge, above full screen. Lets visitors who can't drag or pinch zoom, turn the view and reset it, one press at a time."
		)
	})

	it('offers the zoom and turn buttons only while a camera lets visitors zoom or turn', async () => {
		renderSection((store) => {
			// Turning is scene-wide; zoom is each camera's own.
			store.set(controlsAtom, (previous) => ({
				...previous,
				enableRotate: false
			}))
			store.set(cameraAtom, (previous) => ({
				...previous,
				cameras: previous.cameras?.map((camera) => ({
					...camera,
					constraints: { ...camera.constraints, zoom: { enabled: false } }
				}))
			}))
		})
		expect(switchOf('Zoom and turn buttons').hasAttribute('disabled')).toBe(
			true
		)
		expect(await aboutOf('Zoom and turn buttons')).toBe(
			'Shown while a camera lets visitors zoom or turn.'
		)
	})

	it('turns playback on for a scene that animates', () => {
		const store = renderSection((store) => store.set(animationAtom, ANIMATED))
		fireEvent.click(switchOf('Playback'))
		expect(store.get(animationAtom)?.showControls).toBe(true)
	})

	it('offers no switch that would change nothing yet, and says why', async () => {
		renderSection()
		expect(switchOf('Camera switcher').hasAttribute('disabled')).toBe(true)
		expect(await aboutOf('Camera switcher')).toContain(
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

		// Its info button too: the keyboard reaches the row through it first.
		const about = screen.getByRole('button', { name: 'About Hints' })
		fireEvent.focus(about)
		expect(store.get(litVisitorControlAtom)).toBe('hints')
		fireEvent.blur(about)
		expect(store.get(litVisitorControlAtom)).toBeNull()
	})

	it('is the shared row: a one-line title, its info tooltip and its switch', () => {
		renderSection()
		for (const control of [
			'info',
			'hints',
			'fullscreen',
			'switcher',
			'playback',
			'back'
		]) {
			const buttons = [...row(control).querySelectorAll('button')]
			expect(buttons.map((button) => button.getAttribute('role'))).toEqual([
				null,
				'switch'
			])
			expect(row(control).className).toBe('')
		}
	})

	it('says where each control sits, and names the tool it also lives in', async () => {
		renderSection((store) => store.set(animationAtom, ANIMATED))
		expect(await aboutOf('Full screen')).toBe(
			"Bottom right, where the visitor's browser allows it."
		)
		expect(await aboutOf('Playback')).toBe(
			'Bottom right, for a scene with animation. Also in the Animation tool.'
		)
		expect(await aboutOf('Camera switcher')).toMatch(
			/Also in the Camera tool\.$/
		)
		expect(await aboutOf('Back to scene view')).toMatch(
			/Also in the Hotspots tool\.$/
		)
		expect(await aboutOf('Hints')).not.toContain('Also in')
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
