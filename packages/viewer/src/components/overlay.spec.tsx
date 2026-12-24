// @vitest-environment jsdom
/**
 * Whether the viewer's DOM chrome is on screen, asserted where the decision is
 * actually made.
 *
 * `overlay-chrome-visibility.spec.ts` pins the rule, and passing it proves
 * nothing about this: the defect was never a wrong predicate, it was a
 * component that consulted one for the playback controls and not for the info
 * popover. So this renders the component and reads the tree.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CHROME_PLACEMENT } from './chrome-classes'
import Overlay from './overlay'

import type { LoadingState } from '../hooks/use-viewer-loading'

const POPOVER = <div>info popover</div>
const CONTROLS = <div>playback controls</div>
const CAMERAS = <div>camera switcher</div>
const VARIANTS = <div>variant picker</div>
const FULLSCREEN = <div>full screen button</div>
const HINT = <div>interaction hint</div>
const TAP_START = <div>tap to rotate</div>
const TAP_DONE = <div>done</div>

function renderOverlay(loadingState: LoadingState) {
	render(
		<Overlay
			loadingState={loadingState}
			loader={<div>loading spinner</div>}
			popover={POPOVER}
			animationControls={CONTROLS}
			cameraControls={CAMERAS}
			materialVariantPicker={VARIANTS}
			fullscreenControl={FULLSCREEN}
			interactionHint={HINT}
			tapToActivate={TAP_START}
			tapToDeactivate={TAP_DONE}
		/>
	)

	return {
		popover: screen.queryByText('info popover'),
		controls: screen.queryByText('playback controls'),
		cameras: screen.queryByText('camera switcher'),
		variants: screen.queryByText('variant picker'),
		fullscreen: screen.queryByText('full screen button'),
		hint: screen.queryByText('interaction hint'),
		tapStart: screen.queryByText('tap to rotate'),
		tapDone: screen.queryByText('done'),
		loader: screen.queryByText('loading spinner')
	}
}

describe('Overlay', () => {
	it('shows the loader alone while the scene is loading', () => {
		const { popover, controls, cameras, fullscreen, hint, loader } =
			renderOverlay('loading')

		expect(loader).not.toBeNull()
		expect(fullscreen).toBeNull()
		expect(hint).toBeNull()
		// The defect: this popover used to be rendered outside the loader gate,
		// and its `z-[100]` root painted over the spinner for the whole load.
		expect(popover).toBeNull()
		expect(controls).toBeNull()
		expect(cameras).toBeNull()
	})

	it('still shows no chrome during the loader cross-fade', () => {
		const { popover, controls, cameras, loader } = renderOverlay('loaded')

		expect(loader).not.toBeNull()
		expect(popover).toBeNull()
		expect(controls).toBeNull()
		expect(cameras).toBeNull()
	})

	it('shows chrome and no loader once the scene is ready', () => {
		const { popover, controls, cameras, fullscreen, hint, loader } =
			renderOverlay('ready')

		expect(loader).toBeNull()
		expect(fullscreen).not.toBeNull()
		expect(hint).not.toBeNull()
		expect(popover).not.toBeNull()
		expect(controls).not.toBeNull()
		expect(cameras).not.toBeNull()
	})

	it('stacks the full screen button above playback in one corner', () => {
		const { fullscreen, controls } = renderOverlay('ready')

		expect(fullscreen?.parentElement).toBe(controls?.parentElement)
		expect(fullscreen?.nextElementSibling).toBe(controls)
	})

	it('shows the tap-to-rotate button only once the scene is ready', () => {
		expect(renderOverlay('loading').tapStart).toBeNull()
	})

	it('puts the way back to scrolling on top of the corner stack', () => {
		const { tapStart, tapDone, fullscreen } = renderOverlay('ready')

		expect(tapStart).not.toBeNull()
		expect(tapDone?.parentElement).toBe(fullscreen?.parentElement)
		expect(tapDone?.nextElementSibling).toBe(fullscreen)
	})

	it('places every control in the one layer a host insets from the right', () => {
		const found = renderOverlay('ready')
		const layer = found.popover?.closest('.vctrl-viewer-chrome')

		expect(layer?.className).toContain(
			'vv:right-[var(--vctrl-viewer-chrome-inset-right,0px)]'
		)
		for (const [name, element] of Object.entries(found)) {
			if (name === 'loader') continue
			expect(layer?.contains(element), name).toBe(true)
		}
	})

	it('lets a drag through the layer and the hint, and presses reach the controls', () => {
		const { popover, controls, cameras, tapStart, hint } =
			renderOverlay('ready')
		const layer = popover?.closest('.vctrl-viewer-chrome')
		const takesPresses = (element: HTMLElement | null) =>
			element?.closest('.vv\\:pointer-events-auto') != null

		expect(layer?.className).toContain('vv:pointer-events-none')
		for (const control of [popover, controls, cameras, tapStart]) {
			expect(takesPresses(control)).toBe(true)
		}
		expect(takesPresses(hint)).toBe(false)
	})

	it('stacks the variant picker above the camera switcher, in a column that takes no presses', () => {
		const { variants, cameras } = renderOverlay('ready')
		const column = cameras?.parentElement

		expect(variants?.parentElement).toBe(column)
		expect(variants?.nextElementSibling).toBe(cameras)
		expect(column?.className).toContain('vv:flex-col')
		expect(column?.className).toContain('vv:pointer-events-none')
		// So the switcher the viewer puts there takes its presses itself.
		expect(CHROME_PLACEMENT.cameraControls).toContain('vv:pointer-events-auto')
	})
})
