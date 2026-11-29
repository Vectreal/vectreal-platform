// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import LoadingThumbnailBackdrop from './loading-thumbnail-backdrop'

const imageFit = (objectFit?: 'contain' | 'cover') => {
	const { container } = render(
		<LoadingThumbnailBackdrop
			thumbnail={{ src: '/thumb.webp', objectFit }}
			isLoaded={false}
		/>
	)
	return container.querySelector('img')?.style.objectFit
}

describe('the loading thumbnail backdrop', () => {
	it('fits the whole image into the viewer when asked to contain it', () => {
		expect(imageFit('contain')).toBe('contain')
	})

	it('fills the viewer by default', () => {
		expect(imageFit()).toBe('cover')
	})
})

const classesOf = (element: Element | null) =>
	(element?.getAttribute('class') ?? '').split(' ')

const stubCanvas = () => {
	const context = {
		canvas: { width: 0, height: 0 },
		globalCompositeOperation: 'source-over',
		clearRect: vi.fn(),
		drawImage: vi.fn(),
		save: vi.fn(),
		restore: vi.fn(),
		beginPath: vi.fn(),
		rect: vi.fn(),
		clip: vi.fn()
	}
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		() => context as unknown as CanvasRenderingContext2D
	)
	// A 1:1 viewer: a 16:9 thumbnail leaves bands above and below.
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
	return context
}

const renderContained = (src = '/thumb.webp') =>
	render(
		<LoadingThumbnailBackdrop
			thumbnail={{ src, objectFit: 'contain' }}
			isLoaded={false}
		/>
	)

const load = (image: HTMLImageElement) => {
	Object.defineProperty(image, 'complete', {
		value: true,
		configurable: true
	})
	Object.defineProperty(image, 'naturalWidth', {
		value: 1280,
		configurable: true
	})
	Object.defineProperty(image, 'naturalHeight', {
		value: 720,
		configurable: true
	})
	fireEvent.load(image)
}

describe('the bands a contained thumbnail leaves', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('are painted from the image, behind it, once it loads', () => {
		const context = stubCanvas()
		const { container } = renderContained()
		const canvas = container.querySelector('canvas')
		const image = container.querySelector('img') as HTMLImageElement
		const box = canvas?.nextElementSibling as HTMLElement
		// Both positioned, the image's box later in the DOM: it paints on top.
		expect(box.contains(image)).toBe(true)
		expect(classesOf(canvas)).toContain('vv:absolute')
		expect(box.style.position).toBe('relative')
		expect(canvas?.getAttribute('aria-hidden')).toBe('true')

		load(image)
		expect(context.drawImage.mock.calls[0][0]).toBe(image)

		const targets = context.drawImage.mock.calls.map((call) => call.slice(5))
		// 400x400 canvas pixels: the contained image is 400x225 at y 87.5,
		// snapped to 400x224 at y 88. The top band starts at the viewer's top
		// edge and the bottom one ends at its bottom edge, each reaching a pixel
		// under the image: nothing of the page shows above or below.
		expect(targets).toContainEqual([0, 0, 400, 89])
		expect(targets).toContainEqual([0, 311, 400, 89])
	})

	it('are left to a host that styles the image itself', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{
					src: '/thumb.webp',
					objectFit: 'contain',
					className: 'object-top'
				}}
				isLoaded={false}
			/>
		)
		expect(container.querySelector('canvas')).toBeNull()
	})

	it('are painted from the placeholder until the image loads', () => {
		const context = stubCanvas()
		// The placeholder the bands decode for themselves.
		const decoded: HTMLImageElement[] = []
		const RealImage = window.Image
		vi.stubGlobal(
			'Image',
			class extends RealImage {
				constructor() {
					super()
					decoded.push(this)
				}
			}
		)
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{
					src: '/thumb.webp',
					objectFit: 'contain',
					placeholder: 'data:image/webp;base64,UklGRhQAAABXRUJQ'
				}}
				isLoaded={false}
			/>
		)
		expect(context.drawImage).not.toHaveBeenCalled()

		load(decoded[0])
		expect(context.drawImage.mock.calls[0][0]).toBe(decoded[0])

		context.drawImage.mockClear()
		const [, image] = Array.from(container.querySelectorAll('img'))
		load(image)
		expect(context.drawImage.mock.calls[0][0]).toBe(image)
		vi.unstubAllGlobals()
	})

	it('are cleared when the image fails to load', () => {
		const context = stubCanvas()
		const { container, rerender } = renderContained('/first.webp')
		load(container.querySelector('img') as HTMLImageElement)
		expect(context.drawImage).toHaveBeenCalled()

		context.drawImage.mockClear()
		context.clearRect.mockClear()
		rerender(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/second.webp', objectFit: 'contain' }}
				isLoaded={false}
			/>
		)
		const next = Array.from(container.querySelectorAll('img')).find(
			(element) => element.getAttribute('src') === '/second.webp'
		) as HTMLImageElement
		fireEvent.error(next)

		expect(context.clearRect).toHaveBeenCalled()
		expect(context.drawImage).not.toHaveBeenCalled()
	})

	it('are left alone when the thumbnail covers the viewer', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/thumb.webp' }}
				isLoaded={false}
			/>
		)
		expect(container.querySelector('canvas')).toBeNull()
	})
})

describe('the loading thumbnail image', () => {
	it('stays invisible until it has loaded, then shows', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/thumb.webp', alt: 'Scene loading thumbnail' }}
				isLoaded={false}
			/>
		)
		const image = container.querySelector('img') as HTMLImageElement
		expect(image.getAttribute('alt')).toBe('Scene loading thumbnail')
		expect(image.style.opacity).toBe('0')

		fireEvent.load(image)
		expect(image.style.opacity).toBe('1')
	})

	it('loads the size the viewer needs over the placeholder', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{
					src: '/thumb.webp',
					versions: [
						{ src: '/thumb-640.webp', width: 640 },
						{ src: '/thumb-1280.webp', width: 1280 }
					],
					width: 2560,
					placeholder: 'data:image/webp;base64,UklGRhQAAABXRUJQ'
				}}
				isLoaded={false}
			/>
		)
		const images = Array.from(container.querySelectorAll('img'))
		expect(images).toHaveLength(2)
		expect(images[1].getAttribute('srcset')).toBe(
			'/thumb-640.webp 640w, /thumb-1280.webp 1280w, /thumb.webp 2560w'
		)
		expect(images[1].getAttribute('sizes')).toBe('100vw')
	})

	it('never draws one that fails to load', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/thumb.webp' }}
				isLoaded={false}
			/>
		)
		const image = container.querySelector('img') as HTMLImageElement
		fireEvent.error(image)
		expect(image.style.opacity).toBe('0')
	})
})
