// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	imageSrcSet,
	placeholderBackground,
	useSettledImage
} from './image-loading'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('an image srcset', () => {
	const versions = [
		{ src: '/640.webp', width: 640 },
		{ src: '/1280.webp', width: 1280 }
	]

	it('lists the versions, then the full image when its width is known', () => {
		expect(imageSrcSet('/full.webp', versions, 2560)).toBe(
			'/640.webp 640w, /1280.webp 1280w, /full.webp 2560w'
		)
		expect(imageSrcSet('/full.webp', versions, undefined)).toBe(
			'/640.webp 640w, /1280.webp 1280w'
		)
	})

	it('is nothing for an image without versions', () => {
		expect(imageSrcSet('/full.webp', [], 2560)).toBeUndefined()
	})
})

describe('a placeholder background', () => {
	it('cannot end its URL, whatever the placeholder holds', () => {
		const style = placeholderBackground(
			'data:x") , url("https://elsewhere\\',
			'contain',
			false
		)
		const url = /url\("(.*)"\)$/.exec(String(style.background))?.[1]
		expect(url).not.toMatch(/["\\]/)
	})

	it('goes once its image has faded in over it', () => {
		expect(placeholderBackground('data:a', 'cover', false).opacity).toBe(1)
		const covered = placeholderBackground('data:a', 'cover', true)
		expect(covered.opacity).toBe(0)
		expect(covered.transition).toBe('opacity 0s linear 250ms')
	})
})

function Probe({ src }: { src: string }) {
	const ref = useRef<HTMLImageElement>(null)
	const image = useSettledImage(ref, src)
	return (
		<img
			ref={ref}
			src={src}
			alt=""
			data-status={image.status}
			style={image.fade}
			onLoad={image.onLoad}
			onError={image.onError}
		/>
	)
}

const stubImage = (complete: boolean, naturalWidth: number) => {
	vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(
		complete
	)
	vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(
		naturalWidth
	)
}

describe('a settled image', () => {
	it('fades in once loaded when it had drawn nothing yet', () => {
		stubImage(false, 0)
		const { container } = render(<Probe src="/a.webp" />)
		const image = container.querySelector('img')!
		expect(image.style.opacity).toBe('0')

		fireEvent.load(image)
		expect(image.style.opacity).toBe('1')
		expect(image.getAttribute('data-status')).toBe('loaded')
	})

	it('is left as it is while partly drawn', () => {
		stubImage(false, 1280)
		const { container } = render(<Probe src="/a.webp" />)
		expect(container.querySelector('img')!.getAttribute('style')).toBeNull()
	})

	it('is left as it is when it loaded before the page took over', () => {
		stubImage(true, 1280)
		const { container } = render(<Probe src="/a.webp" />)
		const image = container.querySelector('img')!
		expect(image.getAttribute('style')).toBeNull()
		expect(image.getAttribute('data-status')).toBe('loaded')
	})
})
