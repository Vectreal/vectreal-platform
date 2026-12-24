// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { Object3D } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { useVariantSwatches } from './use-variant-swatches'

const draw = vi.hoisted(() =>
	vi.fn((model: { name: string }) => ({ Velvet: `swatch of ${model.name}` }))
)
vi.mock('@vctrl/core/material-swatches', () => ({
	materialVariantSwatches: draw
}))

const named = (name: string) => Object.assign(new Object3D(), { name })

describe('useVariantSwatches', () => {
	it('is empty until drawn, then holds the model’s swatches, drawn again for the next model', async () => {
		const first = named('chair')
		const { result, rerender } = renderHook(
			({ model }) => useVariantSwatches(model, true),
			{ initialProps: { model: first } }
		)
		expect(result.current).toEqual({})
		await waitFor(() =>
			expect(result.current).toEqual({ Velvet: 'swatch of chair' })
		)

		rerender({ model: named('sofa') })
		expect(result.current).toEqual({})
		await waitFor(() =>
			expect(result.current).toEqual({ Velvet: 'swatch of sofa' })
		)
	})

	it('loads nothing while the picker is hidden', async () => {
		draw.mockClear()
		renderHook(() => useVariantSwatches(named('chair'), false))
		await new Promise((resolve) => setTimeout(resolve, 0))
		expect(draw).not.toHaveBeenCalled()
	})
})
