// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SceneThumbnail } from './scene-thumbnail'

const STORED = '/api/scenes/s1/thumbnail/a1'
const PLACEHOLDER = 'data:image/webp;base64,UklGRhQAAABXRUJQ'

const images = (container: HTMLElement) =>
	Array.from(container.querySelectorAll('img'))

describe('a scene thumbnail', () => {
	it('lets the browser pick a stored size for the card, never the full poster', () => {
		const { container } = render(<SceneThumbnail src={STORED} />)
		const full = images(container).find((image) => image.srcset)

		expect(full?.getAttribute('srcset')).toBe(
			`${STORED}?w=640 640w, ${STORED}?w=1280 1280w`
		)
		expect(full?.getAttribute('sizes')).toBe('(max-width: 640px) 100vw, 420px')
	})

	it('draws the saved placeholder until an image arrives', () => {
		const { container } = render(
			<SceneThumbnail src={STORED} placeholder={PLACEHOLDER} />
		)

		// The placeholder, then the picked size; no 640 fetched on the way.
		expect(images(container).map((image) => image.getAttribute('src'))).toEqual(
			[PLACEHOLDER, STORED]
		)
	})

	it('shows a capture still in memory as it is', () => {
		const capture = 'data:image/webp;base64,AAAA'
		const { container } = render(<SceneThumbnail src={capture} />)

		expect(images(container)).toHaveLength(1)
		expect(images(container)[0].hasAttribute('srcset')).toBe(false)
	})
})
