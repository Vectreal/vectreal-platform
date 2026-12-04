// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import LoadingShadowPlane from './loading-shadow-plane'

describe('the loading shadow plane', () => {
	// A guard against removing the layer, not a test of compositing, which
	// jsdom does not do: see the comment on the plane.
	it('keeps its blur in a compositing layer of its own', () => {
		const { container } = render(<LoadingShadowPlane />)
		expect(
			container.firstElementChild?.getAttribute('class')?.split(' ')
		).toContain('vv:will-change-transform')
	})
})
