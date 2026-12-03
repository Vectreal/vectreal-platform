// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
	type EnvironmentChoice,
	useShownEnvironment
} from './use-shown-environment'

const studio: EnvironmentChoice = {
	files: '/env/studio.hdr',
	map: 'studio-natural'
}
const sunset: EnvironmentChoice = {
	files: '/env/sunset.hdr',
	map: 'outdoor-noon'
}

const renderShown = (requested: EnvironmentChoice, prewarmed = true) =>
	renderHook(
		({ requested, prewarmed }) => useShownEnvironment(requested, prewarmed),
		{ initialProps: { requested, prewarmed } }
	)

describe('useShownEnvironment', () => {
	it('shows the first map asked for, before any is ready, so the scene waits for it behind the loader', () => {
		const { result } = renderShown(studio)

		expect(result.current.shown).toMatchObject(studio)
	})

	it('stays on the map shown until the next one is ready', () => {
		const { result, rerender } = renderShown(studio)
		act(() => result.current.settle())

		rerender({ requested: sunset, prewarmed: true })
		expect(result.current.shown).toMatchObject(studio)

		act(() => result.current.settle())
		expect(result.current.shown).toMatchObject(sunset)
	})

	it('counts every settle, the same map again included, so a failed map picked again is retried', () => {
		const { result, rerender } = renderShown(studio)
		act(() => result.current.settle())
		const first = result.current.shown.settles

		// Away and back before the other map settled: the same map settles again.
		rerender({ requested: sunset, prewarmed: true })
		rerender({ requested: studio, prewarmed: true })
		act(() => result.current.settle())

		expect(result.current.shown).toMatchObject(studio)
		expect(result.current.shown.settles).toBe(first + 1)
	})

	it('compares files by value, as the caller rebuilds the list each render', () => {
		const cube = { files: ['px.hdr', 'nx.hdr'], map: 'studio-natural' as const }
		const { result, rerender } = renderShown(cube)
		const settle = result.current.settle

		rerender({
			requested: { ...cube, files: [...cube.files] },
			prewarmed: true
		})

		expect(result.current.settle).toBe(settle)
	})

	it('follows the map asked for when nothing prewarms, which nothing would report ready', () => {
		const { result, rerender } = renderShown(studio, false)

		rerender({ requested: sunset, prewarmed: false })

		expect(result.current.shown).toMatchObject(sunset)
	})
})
