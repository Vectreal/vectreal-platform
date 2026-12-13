// @vitest-environment jsdom
/**
 * A scene set to load on click shows its poster and mounts nothing of the
 * scene until a visitor presses it; every other scene loads at once. The
 * viewer and the load are stubbed as in `embed-scene-interaction-hint.spec.tsx`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import SceneEmbedPage from '../app/components/scene-embed/scene-embed-page'

import type { SceneEmbedManifestResponse } from '../app/types/api'
import type { VectrealViewerProps } from '@vctrl/viewer'

const captured: VectrealViewerProps[] = []
const load = { calls: 0, failed: false, fromServer: [] as unknown[] }

vi.mock('../app/components/viewer/client-vectreal-viewer', () => ({
	ClientVectrealViewer: (props: VectrealViewerProps) => {
		captured.push(props)
		return null
	}
}))

vi.mock('../app/components/scene-embed/use-scene-embed-scene', () => ({
	useSceneEmbedScene: (params: { fromServer?: boolean }) => {
		load.calls++
		load.fromServer.push(params.fromServer)
		return {
			file: load.failed ? null : { model: {} },
			sceneData: {},
			loadError: load.failed ? { code: 'url_http', recoverable: true } : null,
			loadProgress: null,
			retrySceneLoad: () => Promise.resolve()
		}
	}
}))

vi.mock('../app/lib/domain/embed/hosted-preview-bridge', () => ({
	useHostedPreviewBridge: () => ({})
}))

vi.mock('react-router', () => ({
	useLocation: () => ({ pathname: '/embed/project/scene' }),
	useSearchParams: () => [new URLSearchParams(), () => undefined],
	// The viewer reports a render failure, which asks this of the error.
	isRouteErrorResponse: () => false
}))

const manifest = (
	presentation: NonNullable<
		SceneEmbedManifestResponse['settings']
	>['presentation']
): SceneEmbedManifestResponse => ({
	sceneId: 's',
	meta: { name: 'Vase', description: '', thumbnailUrl: '' },
	publishedModel: {
		url: '/model.glb',
		fileName: 'model.glb',
		mimeType: 'model/gltf-binary',
		byteSize: 1
	},
	assetRefs: {
		thumb: {
			url: '/thumb.webp',
			fileName: 'scene-thumbnail.webp',
			mimeType: 'image/webp',
			byteSize: 1
		}
	},
	settings: { presentation },
	settingsUpdatedAt: null
})

const onClick = () => manifest({ interactionStart: 'tap', altText: 'A vase' })

const PLACEHOLDER = 'data:image/webp;base64,UklGRhQAAABXRUJQ'

/** A manifest whose thumbnail was saved with its sizes and placeholder. */
const withSizes = (
	base: SceneEmbedManifestResponse
): SceneEmbedManifestResponse => ({
	...base,
	assetRefs: {
		...base.assetRefs,
		size: {
			url: '/thumb-1280.webp',
			fileName: 'scene-thumbnail-1280.webp',
			mimeType: 'image/webp',
			byteSize: 1
		}
	},
	thumbnailPlaceholder: PLACEHOLDER
})

beforeEach(() => {
	captured.length = 0
	load.calls = 0
	load.failed = false
	load.fromServer = []
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({
			matches: false,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		}))
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('a scene that loads right away', () => {
	it('loads at once and shows no poster', () => {
		render(
			<SceneEmbedPage
				projectId="p"
				sceneId="s"
				initialManifest={manifest({})}
			/>
		)
		expect(load.calls).toBeGreaterThan(0)
		expect(captured.length).toBeGreaterThan(0)
		expect(screen.queryByRole('button', { name: /in 3D/ })).toBeNull()
	})

	it('hands the viewer the thumbnail with its sizes to draw while loading', () => {
		render(
			<SceneEmbedPage
				projectId="p"
				sceneId="s"
				initialManifest={withSizes(manifest({ showLoadingThumbnail: true }))}
			/>
		)
		expect(captured.at(-1)?.loadingThumbnail).toMatchObject({
			src: '/thumb.webp',
			versions: [{ src: '/thumb-1280.webp', width: 1280 }],
			width: 2560,
			placeholder: PLACEHOLDER
		})
	})

	it('loads at once without a manifest in the document', () => {
		render(<SceneEmbedPage projectId="p" sceneId="s" />)
		expect(load.calls).toBeGreaterThan(0)
	})
})

describe('a scene that loads on click', () => {
	it('shows its poster and loads nothing until the click', () => {
		const { container } = render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)

		expect(load.calls).toBe(0)
		expect(captured).toHaveLength(0)
		expect(container.querySelector('img')?.getAttribute('src')).toBe(
			'/thumb.webp'
		)
		// The poster's button is the only thing on the page that takes input.
		expect(screen.getAllByRole('button')).toHaveLength(1)
		screen.getByRole('button', { name: 'View A vase in 3D' })
	})

	it('draws the placeholder, then the size its frame needs', () => {
		const { container } = render(
			<SceneEmbedPage
				projectId="p"
				sceneId="s"
				initialManifest={withSizes(onClick())}
			/>
		)
		const image = container.querySelector('img')!
		expect(
			(image.previousElementSibling as HTMLElement).style.background
		).toContain(PLACEHOLDER)
		expect(image.getAttribute('srcset')).toBe(
			'/thumb-1280.webp 1280w, /thumb.webp 2560w'
		)
	})

	it('loads the scene behind the poster on the click, and shows it once the viewer is ready', () => {
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))

		expect(load.calls).toBeGreaterThan(0)
		const viewer = captured.at(-1)
		expect(viewer).toBeDefined()
		// The button turned into the loader; the poster still covers the load.
		expect(screen.queryByRole('button')).toBeNull()
		expect(screen.getByRole('progressbar')).toBeTruthy()
		// No more "Tap to rotate": nothing withholds input once it shows.
		expect(viewer?.interactionStart).toBeUndefined()
		// The poster covers the load, so the viewer draws no thumbnail of its
		// own behind the loader, which the author did not choose here.
		expect(viewer?.loadingThumbnail).toBeUndefined()

		// Framed, but still behind the viewer's loader: the poster stays.
		act(() => viewer?.onInteractionEvent?.({ type: 'viewer_ready' }))
		expect(screen.getByRole('progressbar')).toBeTruthy()
		expect(document.querySelector('img[src="/thumb.webp"]')).not.toBeNull()

		act(() => viewer?.onInteractionEvent?.({ type: 'scene_shown' }))
		expect(screen.queryByRole('progressbar')).toBeNull()
		expect(document.querySelector('img[src="/thumb.webp"]')).toBeNull()
	})

	it("lifts for the viewer's own failure when the scene cannot be drawn here", () => {
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))
		const viewer = captured.at(-1)

		act(() =>
			viewer?.onInteractionEvent?.({
				type: 'render_failed',
				reason: 'context_lost'
			})
		)
		expect(screen.queryByRole('progressbar')).toBeNull()
		expect(document.querySelector('img[src="/thumb.webp"]')).toBeNull()
	})

	it('draws the thumbnail once, as the poster, when the author also shows it while loading', () => {
		render(
			<SceneEmbedPage
				projectId="p"
				sceneId="s"
				initialManifest={manifest({
					interactionStart: 'tap',
					showLoadingThumbnail: true
				})}
			/>
		)
		fireEvent.click(screen.getByRole('button', { name: /in 3D/ }))

		// The viewer behind the poster draws none of its own: the poster leaves
		// once the viewer is ready, and would uncover it mid-fade.
		expect(captured.at(-1)?.loadingThumbnail).toBeUndefined()
	})

	it('puts the poster back with a retry when the load fails, and loads again on it', () => {
		load.failed = true
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))

		const retry = screen.getByRole('button', {
			name: "Couldn't load, try again"
		})
		expect(captured).toHaveLength(0)
		const callsBefore = load.calls
		load.failed = false
		fireEvent.click(retry)
		expect(load.calls).toBeGreaterThan(callsBefore)
		expect(captured.length).toBeGreaterThan(0)
	})

	it('loads from the server on the click, not from the signed URLs in the document', () => {
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))
		expect(load.fromServer.every(Boolean)).toBe(true)
	})

	it("keeps the surface's chrome above the poster before the scene shows", () => {
		render(
			<SceneEmbedPage
				projectId="p"
				sceneId="s"
				initialManifest={onClick()}
				chrome={<a href="/back">Back</a>}
			/>
		)
		expect(screen.getByRole('link', { name: 'Back' })).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))
		expect(screen.getAllByRole('link', { name: 'Back' })).toHaveLength(1)
	})

	it("speaks the scene's language in its first paint", () => {
		render(
			<SceneEmbedPage
				projectId="p"
				sceneId="s"
				initialManifest={manifest({ interactionStart: 'tap', locale: 'de' })}
			/>
		)
		expect(screen.getByRole('button').textContent).toBe('In 3D ansehen')
	})
})

describe('a scene that loads on click, inside a page using the SDK', () => {
	const parent = { postMessage: vi.fn() }
	const fromParent = (data: object) =>
		act(() => {
			window.dispatchEvent(
				new MessageEvent('message', {
					data,
					origin: 'https://shop.example',
					source: parent as unknown as Window
				})
			)
		})

	beforeEach(() => {
		parent.postMessage.mockClear()
		vi.spyOn(window, 'parent', 'get').mockReturnValue(
			parent as unknown as Window
		)
	})

	it('answers a ping with waiting_for_visitor, to the page that asked', () => {
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fromParent({ source: 'vectreal-host', type: 'ping' })
		expect(parent.postMessage).toHaveBeenCalledWith(
			{ source: 'vectreal-preview', type: 'waiting_for_visitor', sceneId: 's' },
			'https://shop.example'
		)
	})

	it('loads when the page sends load_scene', () => {
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fromParent({ source: 'vectreal-host', type: 'load_scene' })
		expect(load.calls).toBeGreaterThan(0)
		expect(captured.length).toBeGreaterThan(0)
	})

	it('tells the page a failed load, then offers the scene again', () => {
		load.failed = true
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fromParent({ source: 'vectreal-host', type: 'ping' })
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))

		expect(parent.postMessage).toHaveBeenCalledWith(
			{
				source: 'vectreal-preview',
				type: 'load_failed',
				sceneId: 's',
				code: 'url_http',
				recoverable: true
			},
			'https://shop.example'
		)
		parent.postMessage.mockClear()
		fromParent({ source: 'vectreal-host', type: 'ping' })
		expect(parent.postMessage).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'waiting_for_visitor' }),
			'https://shop.example'
		)
	})

	it('tells the page a failure that came before its first ping, on that ping', () => {
		load.failed = true
		render(
			<SceneEmbedPage projectId="p" sceneId="s" initialManifest={onClick()} />
		)
		fireEvent.click(screen.getByRole('button', { name: 'View A vase in 3D' }))
		expect(parent.postMessage).not.toHaveBeenCalled()

		fromParent({ source: 'vectreal-host', type: 'ping' })
		const types = parent.postMessage.mock.calls.map(
			([message]) => (message as { type: string }).type
		)
		expect(types).toEqual(['load_failed', 'waiting_for_visitor'])

		// Told once, not on every ping.
		parent.postMessage.mockClear()
		fromParent({ source: 'vectreal-host', type: 'ping' })
		expect(
			parent.postMessage.mock.calls.map(
				([message]) => (message as { type: string }).type
			)
		).toEqual(['waiting_for_visitor'])
	})
})
