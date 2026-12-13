// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ProgressiveImage } from './progressive-image'

const PLACEHOLDER = 'data:image/webp;base64,AAAA'

const VERSIONS = [
	{ src: '/640.webp', width: 640 },
	{ src: '/1280.webp', width: 1280 }
]

let reducedMotion = false

beforeEach(() => {
	reducedMotion = false
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({
			matches: reducedMotion,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		}))
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

const image = (container: HTMLElement, src: string) => {
	const found = Array.from(container.querySelectorAll('img')).find(
		(candidate) => candidate.getAttribute('src') === src
	)
	if (!found) throw new Error(`no image ${src}`)
	return found
}

const opacities = (container: HTMLElement, ...sources: string[]) =>
	sources.map((src) => image(container, src).style.opacity)

describe('ProgressiveImage', () => {
	it('is a plain image that shows once it has loaded', () => {
		const { container } = render(
			<ProgressiveImage src="/full.webp" alt="A chair" loading="lazy" />
		)
		const full = screen.getByAltText('A chair') as HTMLImageElement

		expect(container.querySelectorAll('img')).toHaveLength(1)
		expect(full.getAttribute('loading')).toBe('lazy')
		expect(full.hasAttribute('srcset')).toBe(false)
		expect(full.style.opacity).toBe('0')

		fireEvent.load(full)

		expect(full.style.opacity).toBe('1')
	})

	it('shows the fallback when there is no image or it fails', () => {
		const { rerender } = render(
			<ProgressiveImage src={null} alt="" fallback={<span>none</span>} />
		)
		expect(screen.getByText('none')).toBeTruthy()

		rerender(
			<ProgressiveImage
				src="/missing.webp"
				alt="Gone"
				fallback={<span>none</span>}
			/>
		)
		expect(screen.queryByText('none')).toBeNull()

		fireEvent.error(screen.getByAltText('Gone'))
		expect(screen.getByText('none')).toBeTruthy()
	})

	it('tries a new source after the last one failed', () => {
		const { rerender } = render(
			<ProgressiveImage
				src="/missing.webp"
				alt="Scene"
				fallback={<span>none</span>}
			/>
		)
		fireEvent.error(screen.getByAltText('Scene'))

		rerender(
			<ProgressiveImage
				src="/fresh.webp"
				alt="Scene"
				fallback={<span>none</span>}
			/>
		)

		expect(screen.queryByText('none')).toBeNull()
		fireEvent.load(screen.getByAltText('Scene'))
		expect(screen.getByAltText('Scene').style.opacity).toBe('1')
	})

	it('keeps the image it shows until a new source has loaded', () => {
		const { container, rerender } = render(
			<ProgressiveImage src="/old.webp" alt="Scene" />
		)
		const old = image(container, '/old.webp')
		fireEvent.load(old)

		rerender(<ProgressiveImage src="/new.webp" alt="Scene" />)

		// The same element, still painted, under the new one.
		expect(image(container, '/old.webp')).toBe(old)
		expect(opacities(container, '/old.webp', '/new.webp')).toEqual(['1', '0'])

		fireEvent.load(image(container, '/new.webp'))
		expect(opacities(container, '/old.webp', '/new.webp')).toEqual(['0', '1'])
	})

	it('loads a source shown before again rather than trusting its old status', async () => {
		const { container, rerender } = render(
			<ProgressiveImage src="/a.webp" alt="Scene" />
		)
		fireEvent.load(image(container, '/a.webp'))
		rerender(<ProgressiveImage src="/b.webp" alt="Scene" />)
		fireEvent.load(image(container, '/b.webp'))
		// Past the fade, so the image B covered is gone.
		await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
		expect(() => image(container, '/a.webp')).toThrow()

		rerender(<ProgressiveImage src="/a.webp" alt="Scene" />)

		expect(opacities(container, '/b.webp', '/a.webp')).toEqual(['1', '0'])
	})

	it('leaves nothing running once it unmounts mid-fade', () => {
		vi.useFakeTimers()
		try {
			const { container, unmount } = render(
				<ProgressiveImage src="/a.webp" alt="Scene" />
			)
			fireEvent.load(image(container, '/a.webp'))
			expect(vi.getTimerCount()).toBe(1)

			unmount()

			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('tries a failed source again once it comes back', () => {
		const fallback = <span>none</span>
		const { rerender } = render(
			<ProgressiveImage src="/x.webp" alt="Scene" fallback={fallback} />
		)
		fireEvent.error(screen.getByAltText('Scene'))
		expect(screen.getByText('none')).toBeTruthy()

		rerender(<ProgressiveImage src={null} alt="Scene" fallback={fallback} />)
		rerender(<ProgressiveImage src="/x.webp" alt="Scene" fallback={fallback} />)

		expect(screen.queryByText('none')).toBeNull()
	})

	it('reports each settled image once', () => {
		const onLoad = vi.fn()
		render(<ProgressiveImage src="/full.webp" alt="Scene" onLoad={onLoad} />)
		const full = screen.getByAltText('Scene')

		fireEvent.load(full)
		fireEvent.load(full)

		expect(onLoad).toHaveBeenCalledTimes(1)
	})

	it('keeps the placeholder and the smallest version apart when they share a source', () => {
		const { container } = render(
			<ProgressiveImage
				src="/full.webp"
				width={2560}
				versions={[{ src: '/640.webp', width: 640 }]}
				placeholder="/640.webp"
				alt="Scene"
			/>
		)

		const [placeholder, preview] = Array.from(container.querySelectorAll('img'))
		fireEvent.load(placeholder)

		expect(placeholder.style.opacity).toBe('1')
		expect(preview.style.opacity).toBe('0')
	})

	it('drops an image that left the screen instead of bringing it back', () => {
		const { container, rerender } = render(
			<ProgressiveImage
				src="/a.webp"
				alt="Scene"
				placeholder={PLACEHOLDER}
				fallback={<span>none</span>}
			/>
		)
		fireEvent.load(image(container, '/a.webp'))

		rerender(
			<ProgressiveImage
				src={null}
				alt="Scene"
				placeholder={PLACEHOLDER}
				fallback={<span>none</span>}
			/>
		)
		rerender(
			<ProgressiveImage
				src="/b.webp"
				alt="Scene"
				placeholder={PLACEHOLDER}
				fallback={<span>none</span>}
			/>
		)

		expect(() => image(container, '/a.webp')).toThrow()
		expect(image(container, PLACEHOLDER)).toBeTruthy()
	})

	it('stops showing the old image once the new one fails', () => {
		const { container, rerender } = render(
			<ProgressiveImage
				src="/a.webp"
				alt="Scene"
				fallback={<span>none</span>}
			/>
		)
		fireEvent.load(image(container, '/a.webp'))
		rerender(
			<ProgressiveImage
				src="/b.webp"
				alt="Scene"
				fallback={<span>none</span>}
			/>
		)
		fireEvent.error(image(container, '/b.webp'))

		expect(screen.getByText('none')).toBeTruthy()
		expect(image(container, '/a.webp').style.opacity).toBe('0')
	})

	it('reports a load once when the source returns to an image still on screen', () => {
		const onLoad = vi.fn()
		const { container, rerender } = render(
			<ProgressiveImage src="/a.webp" alt="Scene" onLoad={onLoad} />
		)
		fireEvent.load(image(container, '/a.webp'))
		rerender(<ProgressiveImage src="/b.webp" alt="Scene" onLoad={onLoad} />)
		rerender(<ProgressiveImage src="/a.webp" alt="Scene" onLoad={onLoad} />)

		expect(onLoad).toHaveBeenCalledTimes(1)
	})

	it('lets the browser pick among the versions and the full image', () => {
		render(
			<ProgressiveImage
				src="/full.webp"
				width={2560}
				height={1440}
				versions={VERSIONS}
				sizes="320px"
				alt="A chair"
			/>
		)
		const full = screen.getByAltText('A chair')

		expect(full.getAttribute('srcset')).toBe(
			'/640.webp 640w, /1280.webp 1280w, /full.webp 2560w'
		)
		expect(full.getAttribute('sizes')).toBe('320px')
	})

	it('cross-fades placeholder, smallest version, then the picked image', () => {
		const { container } = render(
			<ProgressiveImage
				src="/full.webp"
				width={2560}
				versions={VERSIONS}
				placeholder={PLACEHOLDER}
				alt="A chair"
			/>
		)
		const layers = [PLACEHOLDER, '/640.webp', '/full.webp'] as const

		expect(image(container, PLACEHOLDER).style.filter).toContain('blur')
		// Nothing is drawn before it has loaded, the placeholder included.
		expect(opacities(container, ...layers)).toEqual(['0', '0', '0'])

		fireEvent.load(image(container, PLACEHOLDER))
		expect(opacities(container, ...layers)).toEqual(['1', '0', '0'])

		fireEvent.load(image(container, '/640.webp'))
		expect(opacities(container, ...layers)).toEqual(['0', '1', '0'])
		// A covered layer waits for the one above to finish fading in.
		expect(image(container, PLACEHOLDER).style.transition).toBe(
			'opacity 0s linear 250ms'
		)

		fireEvent.load(image(container, '/full.webp'))
		expect(opacities(container, ...layers)).toEqual(['0', '0', '1'])
	})

	it('keeps waiting for the smaller version when the full image fails first', () => {
		const { container } = render(
			<ProgressiveImage
				src="/full.webp"
				width={2560}
				versions={[{ src: '/640.webp', width: 640 }]}
				alt="A chair"
				fallback={<span>none</span>}
			/>
		)
		fireEvent.error(screen.getByAltText('A chair'))
		expect(screen.queryByText('none')).toBeNull()

		fireEvent.load(image(container, '/640.webp'))
		expect(image(container, '/640.webp').style.opacity).toBe('1')

		fireEvent.error(image(container, '/640.webp'))
		expect(screen.getByText('none')).toBeTruthy()
	})

	it('goes straight from the placeholder to the picked image when asked to', () => {
		const { container } = render(
			<ProgressiveImage
				src="/full.webp"
				width={2560}
				versions={VERSIONS}
				smallestFirst={false}
				placeholder={PLACEHOLDER}
				alt="A chair"
			/>
		)

		expect(
			Array.from(container.querySelectorAll('img')).map((img) =>
				img.getAttribute('src')
			)
		).toEqual([PLACEHOLDER, '/full.webp'])
	})

	it('does not fade under reduced motion', () => {
		reducedMotion = true
		render(<ProgressiveImage src="/full.webp" alt="A chair" />)

		expect(screen.getByAltText('A chair').style.transition).toBe('none')
	})

	it('sizes its box to the image when given its size', () => {
		const { container } = render(
			<ProgressiveImage src="/full.webp" width={1600} height={900} alt="" />
		)

		expect((container.firstChild as HTMLElement).style.aspectRatio).toBe(
			'1600 / 900'
		)
	})
})

describe('an image rendered on the server', () => {
	const element = (
		<ProgressiveImage
			src="/full.webp"
			width={2560}
			versions={VERSIONS}
			placeholder={PLACEHOLDER}
			smallestFirst={false}
			alt="A chair"
		/>
	)

	/**
	 * The server's HTML, hydrated with the full image in the state `stub` sets.
	 * The placeholder, a data URL in the HTML, has long been drawn.
	 */
	let roots: Root[] = []

	const hydrate = (stub: { complete: boolean; naturalWidth: number }) => {
		const drawn = (element: HTMLImageElement) =>
			element.getAttribute('src')?.startsWith('data:') ?? false
		vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(
			function (this: HTMLImageElement) {
				return drawn(this) || stub.complete
			}
		)
		vi.spyOn(
			HTMLImageElement.prototype,
			'naturalWidth',
			'get'
		).mockImplementation(function (this: HTMLImageElement) {
			return drawn(this) ? 32 : stub.naturalWidth
		})
		const container = document.createElement('div')
		container.innerHTML = renderToString(element)
		document.body.append(container)
		act(() => {
			roots.push(hydrateRoot(container, element))
		})
		return container
	}

	afterEach(() => {
		// Unmounted like the ones `render` mounts, so none outlives its test.
		act(() => roots.forEach((root) => root.unmount()))
		roots = []
		vi.restoreAllMocks()
		document.body.innerHTML = ''
	})

	it('paints from the HTML: the picked image over its placeholder', () => {
		const page = new DOMParser().parseFromString(
			renderToString(element),
			'text/html'
		)
		const [placeholder, full] = Array.from(page.querySelectorAll('img'))
		expect(placeholder.style.opacity).toBe('1')
		expect(full.style.opacity).toBe('1')
		expect(full.getAttribute('srcset')).toContain('/full.webp 2560w')
	})

	it('hides an image that had drawn nothing when the page took over, until it loads', () => {
		const container = hydrate({ complete: false, naturalWidth: 0 })
		const full = image(container, '/full.webp')
		expect(full.style.opacity).toBe('0')
		expect(image(container, PLACEHOLDER).style.opacity).toBe('1')

		fireEvent.load(full)
		expect(full.style.opacity).toBe('1')
	})

	it('stops drawing an image that failed before the page took over', async () => {
		HTMLImageElement.prototype.decode = vi.fn(() =>
			Promise.reject(new Error('EncodingError'))
		)
		const container = hydrate({ complete: true, naturalWidth: 0 })
		await act(async () => {
			await Promise.resolve()
		})
		expect(image(container, '/full.webp').style.opacity).toBe('0')
		Reflect.deleteProperty(HTMLImageElement.prototype, 'decode')
	})

	it('leaves an image that is partly drawn as it is', () => {
		const container = hydrate({ complete: false, naturalWidth: 2560 })
		expect(image(container, '/full.webp').style.opacity).toBe('1')
	})

	it('keeps an image that loaded before the page took over, and lets the placeholder go', () => {
		const container = hydrate({ complete: true, naturalWidth: 2560 })
		expect(image(container, '/full.webp').style.opacity).toBe('1')
		expect(image(container, PLACEHOLDER).style.opacity).toBe('0')
	})
})
