// @vitest-environment jsdom
/**
 * Every place keeps its own layout, in this browser only, and nothing is
 * stored for someone who has not agreed to functional storage.
 */
import { act, renderHook } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { encodeConsentCookieValue } from '../lib/consent/consent-cookie'

const STORAGE_KEY = 'vr_list_views'

function consent(functional: boolean) {
	const value = encodeConsentCookieValue({
		version: '1',
		choices: { necessary: true, functional, analytics: false, marketing: false }
	})
	document.cookie = `consent_prefs=${value}; path=/`
}

let endPage = () => {}

/** A page load: module state starts over, the browser's storage does not. */
async function load() {
	endPage()
	vi.resetModules()
	const listening = vi.spyOn(window, 'addEventListener')
	const { useCollectionView } = await import('./use-collection-view')
	const added = listening.mock.calls.filter(([type]) => type === 'storage')
	listening.mockRestore()
	endPage = () =>
		added.forEach(([type, listener]) =>
			window.removeEventListener(type, listener)
		)
	return useCollectionView
}

type Hook = Awaited<ReturnType<typeof load>>

const viewOf = (hook: Hook, place: string) =>
	renderHook(() => hook(place)).result.current[0]

const choose = (hook: Hook, place: string, view: 'grid' | 'table') => {
	const { result } = renderHook(() => hook(place))
	act(() => result.current[1](view))
}

beforeEach(() => {
	localStorage.clear()
	document.cookie = 'consent_prefs=; path=/; max-age=0'
})

describe('with consent', () => {
	beforeEach(() => consent(true))

	it('keeps a folder a list while its project keeps cards, after a reload too', async () => {
		const before = await load()
		choose(before, 'folder-1', 'table')
		expect(viewOf(before, 'folder-1')).toBe('table')
		expect(viewOf(before, 'project-1')).toBe('grid')

		const after = await load()
		expect(viewOf(after, 'folder-1')).toBe('table')
		expect(viewOf(after, 'project-1')).toBe('grid')
	})

	it('goes back to cards and forgets the place', async () => {
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		choose(hook, 'folder-1', 'grid')
		expect(viewOf(await load(), 'folder-1')).toBe('grid')
		expect(localStorage.getItem(STORAGE_KEY)).toBe('[]')
	})

	it('follows the place when the page stays mounted', async () => {
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		const { result, rerender } = renderHook(({ place }) => hook(place), {
			initialProps: { place: 'folder-1' }
		})
		expect(result.current[0]).toBe('table')
		rerender({ place: 'folder-2' })
		expect(result.current[0]).toBe('grid')
	})

	it('keeps the 200 places changed last', async () => {
		const hook = await load()
		for (let index = 0; index <= 200; index++) {
			choose(hook, `folder-${index}`, 'table')
		}
		expect(viewOf(hook, 'folder-0')).toBe('grid')
		expect(viewOf(hook, 'folder-1')).toBe('table')
		expect(viewOf(hook, 'folder-200')).toBe('table')
	})

	const otherTabStores = (value: string) => {
		localStorage.setItem(STORAGE_KEY, value)
		act(() => {
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: STORAGE_KEY,
					oldValue: '[]',
					newValue: value
				})
			)
		})
	}

	it('gives up a view another tab took back', async () => {
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		otherTabStores('[]')
		expect(viewOf(hook, 'folder-1')).toBe('grid')
		expect(localStorage.getItem(STORAGE_KEY)).toBe('[]')
	})

	it('takes over what another tab stored', async () => {
		const hook = await load()
		const { result } = renderHook(() => hook('folder-1'))
		otherTabStores('["folder-1"]')
		expect(result.current[0]).toBe('table')
	})

	it('keeps what another tab stored while no collection was on screen', async () => {
		const hook = await load()
		renderHook(() => hook('folder-1')).unmount()
		otherTabStores('["folder-1"]')
		choose(hook, 'folder-2', 'table')
		expect(localStorage.getItem(STORAGE_KEY)).toBe('["folder-1","folder-2"]')
	})

	it.each(['{', '{"a":1}', '[1]'])(
		'reads %s as nothing stored',
		async (raw) => {
			localStorage.setItem(STORAGE_KEY, raw)
			expect(viewOf(await load(), 'folder-1')).toBe('grid')
		}
	)
})

describe('without consent', () => {
	it('keeps the choice for the visit and stores nothing', async () => {
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		expect(viewOf(hook, 'folder-1')).toBe('table')
		expect(localStorage.length).toBe(0)
		expect(viewOf(await load(), 'folder-1')).toBe('grid')
	})

	it('removes what an earlier consent had stored', async () => {
		localStorage.setItem(STORAGE_KEY, '["folder-1"]')
		consent(false)
		expect(viewOf(await load(), 'folder-1')).toBe('grid')
		expect(localStorage.length).toBe(0)
	})
})

describe('consent answered during the visit', () => {
	it('granted in another tab: the views of both are kept and stored', async () => {
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		const { result } = renderHook(() => hook('folder-1'))

		consent(true)
		const newValue = '["folder-2"]'
		localStorage.setItem(STORAGE_KEY, newValue)
		act(() => {
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: STORAGE_KEY,
					oldValue: null,
					newValue
				})
			)
		})

		expect(result.current[0]).toBe('table')
		expect(localStorage.getItem(STORAGE_KEY)).toBe('["folder-2","folder-1"]')
	})

	const otherTabRemoves = () => {
		const oldValue = localStorage.getItem(STORAGE_KEY)
		localStorage.clear()
		act(() => {
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: STORAGE_KEY,
					oldValue,
					newValue: null
				})
			)
		})
	}

	it('withdrawn in another tab: this one keeps its views on screen', async () => {
		consent(true)
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		consent(false)
		otherTabRemoves()
		expect(viewOf(hook, 'folder-1')).toBe('table')
	})

	it('signed out in another tab: this one brings nothing back', async () => {
		consent(true)
		const hook = await load()
		choose(hook, 'folder-1', 'table')
		otherTabRemoves()
		expect(viewOf(hook, 'folder-1')).toBe('grid')
		choose(hook, 'folder-2', 'table')
		expect(localStorage.getItem(STORAGE_KEY)).toBe('["folder-2"]')
	})
})

it('does not guess on the server', async () => {
	const useCollectionView = await load()
	const Probe = () => <p>{String(useCollectionView('folder-1')[0])}</p>
	expect(renderToString(<Probe />)).toBe('<p>null</p>')
})
