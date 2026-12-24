import { useCallback, useSyncExternalStore } from 'react'

import { readConsentCookie } from '../lib/consent/consent-cookie'

/** How a collection is laid out. Grid reads visually, table reads densely. */
export type CollectionView = 'grid' | 'table'

/** Listed in the privacy policy's storage table. */
const STORAGE_KEY = 'vr_list_views'
const MAX_PLACES = 200

/*
  Cards are the default everywhere, so only the places shown as a list are
  kept, the one changed last at the end. Read from storage once per page load
  and held here, which is also all there is without functional consent.
*/
let listPlaces: readonly string[] | null = null
const listeners = new Set<() => void>()

const mayStore = () => readConsentCookie()?.choices.functional === true

function readStored(): readonly string[] {
	try {
		if (!mayStore()) {
			localStorage.removeItem(STORAGE_KEY)
			return []
		}
		const stored: unknown = JSON.parse(
			localStorage.getItem(STORAGE_KEY) ?? '[]'
		)
		return Array.isArray(stored)
			? stored.filter((place) => typeof place === 'string')
			: []
	} catch {
		// Storage switched off, or a value this code did not write.
		return []
	}
}

const getListPlaces = () => (listPlaces ??= readStored())

function setPlaceView(place: string, view: CollectionView) {
	const others = getListPlaces().filter((other) => other !== place)
	listPlaces = (view === 'table' ? [...others, place] : others).slice(
		-MAX_PLACES
	)
	try {
		if (mayStore()) {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(listPlaces))
		}
	} catch {
		// Storage full or switched off: the choice holds for this visit.
	}
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
	const onStorage = ({ key }: StorageEvent) => {
		if (key !== STORAGE_KEY) return
		listPlaces = null
		listener()
	}
	listeners.add(listener)
	window.addEventListener('storage', onStorage)
	return () => {
		listeners.delete(listener)
		window.removeEventListener('storage', onStorage)
	}
}

/**
 * The layout of one place: the list of projects, a project or a folder. Each
 * keeps its own, in this browser.
 *
 * `null` on the server and until hydration, because only the browser knows.
 * Draw no layout then, rather than cards that jump to rows.
 */
export function useCollectionView(
	place: string
): readonly [CollectionView | null, (view: CollectionView) => void] {
	const view = useSyncExternalStore(
		subscribe,
		() => (getListPlaces().includes(place) ? 'table' : 'grid'),
		() => null
	)
	const setView = useCallback(
		(next: CollectionView) => setPlaceView(place, next),
		[place]
	)
	return [view, setView]
}
