// @vitest-environment jsdom
/**
 * Everything that shapes how a visitor moves lives in the Interaction tool:
 * moving, starting, and getting between cameras.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { describe, expect, it } from 'vitest'

import {
	cameraAtom,
	presentationAtom
} from '../../../../lib/stores/scene-settings-store'
import { PublisherViewerCaptureProvider } from '../../publisher-viewer-capture-context'
import InteractionControlsSettingsPanel from './interaction-controls-settings-panel'

// The panel's sliders measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const renderPanel = (store = createStore()) => {
	render(
		<Provider store={store}>
			<PublisherViewerCaptureProvider>
				<InteractionControlsSettingsPanel />
			</PublisherViewerCaptureProvider>
		</Provider>
	)
	return store
}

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

describe('the Interaction tool, starting', () => {
	it('leaves when the scene loads to the Publish view', () => {
		// Load decides what a page downloads, so it moved out of this tool.
		renderPanel()

		expect(screen.queryByRole('switch', { name: 'Loads on click' })).toBeNull()
	})

	it('shows visitors how to interact on a new scene, until the author turns it off', () => {
		const store = renderPanel()
		const toggle = screen.getByRole('switch', { name: /Show how to interact/ })
		expect(toggle).toBeChecked()
		fireEvent.click(toggle)
		expect(store.get(presentationAtom).showInteractionHint).toBe(false)
	})
})

describe('the Interaction tool, between cameras', () => {
	it('leaves the camera switcher to the Camera tool', () => {
		renderPanel(twoViews())
		expect(screen.queryByRole('switch', { name: /Camera switcher/ })).toBeNull()
	})

	it('leaves the transitions and the feel to the Camera tool', () => {
		renderPanel(twoViews())
		expect(screen.queryByRole('button', { name: /Transitions/ })).toBeNull()
		expect(screen.queryByRole('group', { name: 'Feel' })).toBeNull()
		expect(screen.queryByRole('button', { name: /Fine-tune/ })).toBeNull()
	})

	it("leaves the way back from a hotspot's camera to the Hotspots tool", () => {
		renderPanel(twoViews())
		expect(
			screen.queryByRole('switch', { name: /Back to scene view/ })
		).toBeNull()
	})
})

describe('the Interaction tool, moving', () => {
	it('leaves auto rotate and double-click focus to each camera', () => {
		renderPanel()
		expect(screen.queryByRole('switch', { name: /Auto rotate/ })).toBeNull()
		expect(screen.queryByRole('switch', { name: /Double-click/ })).toBeNull()
	})

	it('leaves zoom and angle limits to each camera, and says so', () => {
		renderPanel()
		expect(screen.queryByRole('switch', { name: /^Zoom/ })).toBeNull()
		expect(screen.queryByRole('button', { name: /^Advanced/ })).toBeNull()
		expect(
			screen.getByText(
				/Feel, transitions and each camera's limits and motion are in the Camera tool\./
			)
		).toBeTruthy()
	})
})
