// @vitest-environment jsdom
/**
 * Which of a drawing's handles is dragged: what draws the guide of the
 * property it changes whole until it lets go.
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useLitHandles } from './fading-line'

describe('useLitHandles', () => {
	it('names the handle a drag is on, and none once it lets go', () => {
		const { result } = renderHook(() => useLitHandles())
		expect(result.current.dragged).toBeNull()
		act(() => result.current.reportDrag('distance')(true))
		expect(result.current.dragged).toBe('distance')
		act(() => result.current.reportDrag('distance')(false))
		expect(result.current.dragged).toBeNull()
	})

	it('keeps the dragged handle when another one reports it stopped', () => {
		const { result } = renderHook(() => useLitHandles())
		act(() => result.current.reportDrag('aim')(true))
		// A handle unmounting tells it is not dragged, which leaves the drag on.
		act(() => result.current.reportDrag('knob')(false))
		expect(result.current.dragged).toBe('aim')
	})
})
