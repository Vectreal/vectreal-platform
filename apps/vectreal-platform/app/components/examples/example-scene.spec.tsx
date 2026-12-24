// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ExampleScene } from './example-scene'

const capture = vi.fn()
vi.mock('../../lib/posthog/posthog-react', () => ({
	usePostHog: () => ({ capture })
}))
vi.mock('../consent/consent-context', () => ({
	useConsent: () => ({ consent: { analytics: true } })
}))
/* The real chunk is three.js and a WebGL canvas; what matters here is when it is asked for. */
vi.mock('./example-scene-client', () => ({
	default: () => <div data-testid="viewer" />
}))
/* Whether the figure has been on screen, as the page would report it. */
const seen = vi.hoisted(() => ({ value: false }))
vi.mock('../../hooks/use-mount-when-visible-and-idle', () => ({
	useMountWhenVisibleAndIdle: () => seen.value
}))

function setWideScreen(wide: boolean) {
	window.matchMedia = vi.fn().mockReturnValue({ matches: wide })
}

function renderScene(id = 'camera-shadows', loadOnSight = false) {
	const Stub = createRoutesStub([
		{
			path: '/news-room/article',
			Component: () => (
				<ExampleScene
					id={id}
					caption="Both shadows on."
					loadOnSight={loadOnSight}
				/>
			)
		},
		{ path: '/publisher', Component: () => <p>publisher</p> }
	])
	render(<Stub initialEntries={['/news-room/article']} />)
}

describe('ExampleScene', () => {
	it('starts as a picture, and loads the viewer only when asked', async () => {
		renderScene()
		expect(screen.queryByTestId('viewer')).toBeNull()

		fireEvent.click(screen.getByRole('button', { name: /load 3d scene/i }))

		expect(await screen.findByTestId('viewer')).toBeTruthy()
		expect(capture).toHaveBeenCalledWith('example_scene_activated', {
			example: 'camera-shadows',
			path: '/news-room/article'
		})
	})

	it('moves focus to the scene once the button it replaced is gone', async () => {
		renderScene()
		const button = screen.getByRole('button', { name: /load 3d scene/i })
		button.focus()
		fireEvent.click(button)

		await screen.findByTestId('viewer')
		const frame = screen.getByRole('group', {
			name: /camera with a cast shadow and a ground shadow/i
		})
		expect(document.activeElement).toBe(frame)
	})

	it('says what loading costs before it is pressed', () => {
		renderScene()
		expect(
			screen.getByRole('button', { name: /load 3d scene/i }).textContent
		).toMatch(/\d+(\.\d+)? (KB|MB)/)
	})

	it('opens the same scene in the publisher', () => {
		renderScene()
		const link = screen.getByRole('link', {
			name: /open this scene in the publisher/i
		})
		expect(link.getAttribute('href')).toBe('/publisher?example=camera-shadows')

		fireEvent.click(link)
		expect(capture).toHaveBeenCalledWith('example_opened_in_publisher', {
			example: 'camera-shadows',
			path: '/news-room/article'
		})
	})

	it('fails the render for an id no example has, so a typo cannot ship', () => {
		// Bare: a route stub would catch it in its own error boundary.
		expect(() => render(<ExampleScene id="camera-shadow" />)).toThrow(
			/camera-shadow/
		)
	})

	describe('on a page whose point is the scene', () => {
		afterEach(() => {
			seen.value = false
		})

		it('loads it once seen on a wide screen, without a press', async () => {
			setWideScreen(true)
			seen.value = true
			renderScene('sheen-chair-compressed', true)
			expect(await screen.findByTestId('viewer')).toBeTruthy()
		})

		it('keeps the press on a phone', () => {
			setWideScreen(false)
			seen.value = true
			renderScene('sheen-chair-compressed', true)
			expect(screen.queryByTestId('viewer')).toBeNull()
			expect(
				screen.getByRole('button', { name: /load 3d scene/i })
			).toBeTruthy()
		})

		it('keeps the press in an article, wide screen or not', () => {
			setWideScreen(true)
			seen.value = true
			renderScene('sheen-chair-compressed')
			expect(screen.queryByTestId('viewer')).toBeNull()
		})
	})

	it("stands the picture on the scene's own backdrop, so the scene does not change ground when it loads", () => {
		renderScene('sheen-chair-compressed')
		const frame = screen.getByRole('button', {
			name: /load 3d scene/i
		}).parentElement
		expect(frame?.style.background).toContain('linear-gradient')
		expect(frame?.style.background).toMatch(/#fafafa|250, 250, 250/i)
	})
})
