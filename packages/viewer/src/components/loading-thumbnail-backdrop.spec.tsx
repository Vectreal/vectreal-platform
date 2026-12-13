// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import LoadingThumbnailBackdrop from './loading-thumbnail-backdrop'

const imageClasses = (objectFit?: 'contain' | 'cover') => {
	const { container } = render(
		<LoadingThumbnailBackdrop
			thumbnail={{ src: '/thumb.webp', objectFit }}
			isLoaded={false}
		/>
	)
	return (container.querySelector('img')?.getAttribute('class') ?? '').split(
		' '
	)
}

describe('the loading thumbnail backdrop', () => {
	it('fits the whole image into the viewer when asked to contain it', () => {
		const classes = imageClasses('contain')
		expect(classes).toContain('vv:object-contain')
		expect(classes).not.toContain('vv:object-cover')
	})

	it('fills the viewer by default', () => {
		expect(imageClasses()).toContain('vv:object-cover')
	})

	// A guard against removing the layer, not a test of compositing, which
	// jsdom does not do: see the comment on the backdrop's root.
	it('keeps its blurred layers in a compositing layer of their own', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/thumb.webp', objectFit: 'contain' }}
				isLoaded={false}
			/>
		)
		const root = container.firstElementChild as HTMLElement
		expect(root.getAttribute('class')?.split(' ')).toContain(
			'vv:will-change-[opacity]'
		)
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

const load = (image: HTMLImageElement, width = 1280, height = 720) => {
	Object.defineProperty(image, 'complete', {
		value: true,
		configurable: true
	})
	Object.defineProperty(image, 'naturalWidth', {
		value: width,
		configurable: true
	})
	Object.defineProperty(image, 'naturalHeight', {
		value: height,
		configurable: true
	})
	fireEvent.load(image)
}

/** Every `new Image()` the fill makes: the placeholder, then the picked file. */
const recordImages = () => {
	const made: HTMLImageElement[] = []
	const RealImage = window.Image
	vi.stubGlobal(
		'Image',
		class extends RealImage {
			constructor() {
				super()
				made.push(this)
			}
		}
	)
	return made
}

/**
 * The image picks `file` from its srcset, shown at `shown` CSS pixels (its
 * natural size, the file's divided by the density it was picked at). Returns
 * the fill's copy of that file, not loaded yet.
 */
const pickOnly = (
	image: HTMLImageElement,
	made: HTMLImageElement[],
	file: { src: string; width: number; height: number },
	shown = { width: file.width, height: file.height }
) => {
	Object.defineProperty(image, 'currentSrc', {
		value: file.src,
		configurable: true
	})
	load(image, shown.width, shown.height)
	const copy = made.find((candidate) => candidate.src === file.src)
	if (!copy) throw new Error(`no copy of ${file.src}`)
	return copy
}

/** As `pickOnly`, then the copy loads at the file's own pixel size. */
const pick = (...args: Parameters<typeof pickOnly>) => {
	const copy = pickOnly(...args)
	load(copy, args[2].width, args[2].height)
	return copy
}

const FILE = { src: 'https://cdn.test/thumb.webp', width: 1280, height: 720 }

describe('the bands a contained thumbnail leaves', () => {
	afterEach(() => {
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it('are painted from the image, behind it, once it loads', () => {
		const context = stubCanvas()
		const made = recordImages()
		const { container } = renderContained()
		const canvas = container.querySelector('canvas')
		const image = container.querySelector('img') as HTMLImageElement
		// Both positioned, the image later in the DOM: it paints on top.
		expect(canvas?.nextElementSibling).toBe(image)
		expect(classesOf(canvas)).toContain('vv:absolute')
		expect(classesOf(image)).toContain('vv:relative')
		expect(canvas?.getAttribute('aria-hidden')).toBe('true')

		pick(image, made, FILE)

		const targets = context.drawImage.mock.calls.map((call) => call.slice(5))
		// 400x400 canvas pixels: the contained image is 400x225 at y 87.5,
		// snapped to 400x224 at y 88. The top band starts at the viewer's top
		// edge and the bottom one ends at its bottom edge, each reaching a pixel
		// under the image: nothing of the page shows above or below.
		expect(targets).toContainEqual([0, 0, 400, 89])
		expect(targets).toContainEqual([0, 311, 400, 89])
	})

	it('stretch the edge rows of the file the image picked from its sizes', () => {
		const context = stubCanvas()
		const made = recordImages()
		const { container } = renderContained()
		const image = container.querySelector('img') as HTMLImageElement
		// A 2560x1440 file picked at a density of 2: the image reports half.
		const file = {
			src: 'https://cdn.test/thumb.webp',
			width: 2560,
			height: 1440
		}
		const copy = pick(image, made, file, { width: 1280, height: 720 })

		const draws = context.drawImage.mock.calls
		expect(draws.every(([source]) => source === copy)).toBe(true)
		const sources = draws.map((call) => call.slice(1, 5))
		// The file's own first and last rows, whole.
		expect(sources).toContainEqual([0, 0, 2560, 1])
		expect(sources).toContainEqual([0, 1439, 2560, 1])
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
		// Still the image's own class, its fit included.
		expect(classesOf(container.querySelector('img'))).toContain('object-top')
	})

	it('keep the file they have until a newly picked one has loaded', () => {
		const context = stubCanvas()
		const made = recordImages()
		let resize = () => {}
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: () => void) {
					resize = callback
				}
				observe() {}
				disconnect() {}
			}
		)
		const { container } = renderContained()
		const image = container.querySelector('img') as HTMLImageElement
		const first = pick(image, made, FILE)
		const larger = {
			src: 'https://cdn.test/thumb-2560.webp',
			width: 2560,
			height: 1440
		}
		const second = pickOnly(image, made, larger)

		context.drawImage.mockClear()
		resize()
		expect(context.drawImage.mock.calls[0][0]).toBe(first)

		context.drawImage.mockClear()
		load(second, larger.width, larger.height)
		const draws = context.drawImage.mock.calls
		expect(draws.every(([source]) => source === second)).toBe(true)
		expect(draws.map((call) => call.slice(1, 5))).toContainEqual([
			0, 1439, 2560, 1
		])
	})

	it('are painted from an image that had loaded before they were set up', () => {
		const context = stubCanvas()
		const made = recordImages()
		vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(
			true
		)
		vi.spyOn(HTMLImageElement.prototype, 'currentSrc', 'get').mockReturnValue(
			FILE.src
		)
		renderContained()
		const copy = made.find((candidate) => candidate.src === FILE.src)
		if (!copy) throw new Error('no copy of the loaded image')
		Object.defineProperty(copy, 'naturalWidth', { value: FILE.width })
		Object.defineProperty(copy, 'naturalHeight', { value: FILE.height })
		fireEvent.load(copy)
		expect(context.drawImage.mock.calls[0][0]).toBe(copy)
	})

	it('are painted at once from a copy the cache has decoded already', () => {
		const context = stubCanvas()
		const made = recordImages()
		vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(
			true
		)
		vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(
			FILE.width
		)
		vi.spyOn(
			HTMLImageElement.prototype,
			'naturalHeight',
			'get'
		).mockReturnValue(FILE.height)
		vi.spyOn(HTMLImageElement.prototype, 'currentSrc', 'get').mockReturnValue(
			FILE.src
		)
		renderContained()
		const copy = made.find((candidate) => candidate.src === FILE.src)
		expect(copy).toBeDefined()
		expect(context.drawImage.mock.calls[0][0]).toBe(copy)
	})

	it('never take the previous thumbnail once the next one is set', () => {
		const context = stubCanvas()
		const made = recordImages()
		const { container, rerender } = renderContained('/first.webp')
		const image = container.querySelector('img') as HTMLImageElement
		const late = pickOnly(image, made, FILE)
		Object.defineProperty(image, 'complete', {
			value: false,
			configurable: true
		})
		rerender(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/second.webp', objectFit: 'contain' }}
				isLoaded={false}
			/>
		)

		// The image still reports the previous file until the next one loads:
		// neither the copy made before nor one made after may paint.
		context.drawImage.mockClear()
		for (const copy of made.filter(({ src }) => src === FILE.src)) {
			load(copy, FILE.width, FILE.height)
		}
		expect(made.filter(({ src }) => src === FILE.src)).toEqual([late])
		expect(context.drawImage).not.toHaveBeenCalled()
	})

	it('are painted from the placeholder until the image loads', () => {
		const context = stubCanvas()
		const decoded = recordImages()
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
		const image = container.querySelector('img') as HTMLImageElement
		const copy = pick(image, decoded, FILE)
		expect(context.drawImage.mock.calls[0][0]).toBe(copy)
	})

	it('drop the previous thumbnail while the next one loads', () => {
		const context = stubCanvas()
		const made = recordImages()
		const { container, rerender } = renderContained('/first.webp')
		const image = container.querySelector('img') as HTMLImageElement
		pick(image, made, FILE)
		expect(context.drawImage).toHaveBeenCalled()

		Object.defineProperty(image, 'complete', {
			value: false,
			configurable: true
		})
		context.drawImage.mockClear()
		context.clearRect.mockClear()
		rerender(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/second.webp', objectFit: 'contain' }}
				isLoaded={false}
			/>
		)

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

describe('the loading thumbnail never shows as a broken image', () => {
	const renderBackdrop = (src = '/thumb.webp') =>
		render(
			<LoadingThumbnailBackdrop
				thumbnail={{ src, alt: 'Scene loading thumbnail' }}
				isLoaded={false}
			/>
		)

	it('stays invisible until the image has loaded, then shows', () => {
		const { container } = renderBackdrop()
		const image = container.querySelector('img')
		expect(classesOf(image)).toContain('vv:invisible')

		fireEvent.load(image as HTMLImageElement)
		expect(classesOf(container.querySelector('img'))).not.toContain(
			'vv:invisible'
		)
		// Classes only, so a host's opacity or transition class still applies.
		expect(container.querySelector('img')?.getAttribute('style')).toBeNull()
	})

	it('leaves the image out when it fails to load', () => {
		const { container } = renderBackdrop()
		fireEvent.error(container.querySelector('img') as HTMLImageElement)
		expect(container.querySelector('img')).toBeNull()
	})

	it('hides again while a new thumbnail loads, and tries one that replaced a failure', () => {
		const { container, rerender } = renderBackdrop('/a.webp')
		fireEvent.load(container.querySelector('img') as HTMLImageElement)

		rerender(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/b.webp', alt: 'Scene loading thumbnail' }}
				isLoaded={false}
			/>
		)
		expect(classesOf(container.querySelector('img'))).toContain('vv:invisible')
		fireEvent.error(container.querySelector('img') as HTMLImageElement)
		expect(container.querySelector('img')).toBeNull()

		rerender(
			<LoadingThumbnailBackdrop
				thumbnail={{ src: '/c.webp', alt: 'Scene loading thumbnail' }}
				isLoaded={false}
			/>
		)
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/c.webp')
	})
})

describe('a loading thumbnail saved with its sizes', () => {
	it('loads the size the viewer needs over its blurred placeholder', () => {
		const { container } = render(
			<LoadingThumbnailBackdrop
				thumbnail={{
					src: '/thumb.webp',
					versions: [{ src: '/thumb-1280.webp', width: 1280 }],
					width: 2560,
					placeholder: 'data:image/webp;base64,UklGRhQAAABXRUJQ'
				}}
				isLoaded={false}
			/>
		)
		const image = container.querySelector('img') as HTMLImageElement
		expect(image.getAttribute('srcset')).toBe(
			'/thumb-1280.webp 1280w, /thumb.webp 2560w'
		)
		expect(image.getAttribute('sizes')).toBe('100vw')
		const blur = image.previousElementSibling as HTMLElement
		expect(blur.style.background).toContain('data:image/webp')
		expect(blur.style.opacity).toBe('1')

		fireEvent.load(image)
		expect(blur.style.opacity).toBe('0')
	})
})
