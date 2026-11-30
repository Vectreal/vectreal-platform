// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { act, renderHook } from '@testing-library/react'
import { Provider, createStore } from 'jotai'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ORBIT_HINT_STORAGE_KEY, useOrbitHint } from './use-orbit-hint'

const consent = vi.hoisted(() => ({ current: null as null | object }))
vi.mock('../consent/consent-context', () => ({
	useConsent: () => ({ consent: consent.current })
}))

function render(store = createStore()) {
	const wrapper = ({ children }: { children: ReactNode }) =>
		createElement(Provider, { store }, children)
	return renderHook(() => useOrbitHint(), { wrapper })
}

describe('useOrbitHint', () => {
	beforeEach(() => {
		localStorage.clear()
		consent.current = null
	})

	it('shows the hint to a browser that has not seen it', () => {
		const { result } = render()
		expect(result.current.show).toBe(true)
	})

	it('never shows it to a browser that remembers seeing it', () => {
		localStorage.setItem(ORBIT_HINT_STORAGE_KEY, 'seen')
		const { result } = render()
		expect(result.current.show).toBe(false)
	})

	it('remembers it across visits with functional consent', () => {
		consent.current = { functional: true }
		const { result } = render()
		act(() => result.current.done())
		expect(result.current.show).toBe(false)
		expect(localStorage.getItem(ORBIT_HINT_STORAGE_KEY)).toBe('seen')
	})

	it('remembers it for the page view only without functional consent', () => {
		consent.current = { functional: false }
		const store = createStore()
		const first = render(store)
		act(() => first.result.current.done())
		first.unmount()
		// The Publisher remounts on a client navigation within the page view.
		expect(render(store).result.current.show).toBe(false)
		expect(localStorage.getItem(ORBIT_HINT_STORAGE_KEY)).toBeNull()
	})
})

describe('the orbit hint in the Publisher', () => {
	it('reaches the viewer from the hook', () => {
		const route = readFileSync(
			join(
				import.meta.dirname,
				'../../routes/publisher-page/publisher.$sceneId.tsx'
			),
			'utf8'
		)
		expect(route).toMatch(/const orbitHint = useOrbitHint\(\)/)
		expect(route).toMatch(
			/showOrbitHint=\{orbitHint\.show\}\s+onOrbitHintDone=\{orbitHint\.done\}/
		)
	})
})
