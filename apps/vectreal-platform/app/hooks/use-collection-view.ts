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

/**
 * Brings storage in line with the consent cookie: keeps the views held here,
 * or removes what is stored. Called again once a new answer has been saved.
 * The visit keeps its views either way.
 */
export function syncStoredViews() {
	const places = getListPlaces()
	try {
		if (mayStore()) {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(places))
		} else {
			localStorage.removeItem(STORAGE_KEY)
		}
	} catch {
		// Storage full or switched off: the choice holds for this visit.
	}
}

/** The next person in this browser starts with cards everywhere. */
export function forgetViews() {
	listPlaces = []
	try {
		localStorage.removeItem(STORAGE_KEY)
	} catch {
		// Storage switched off: nothing was stored.
	}
}

function setPlaceView(place: string, view: CollectionView) {
	const others = getListPlaces().filter((other) => other !== place)
	listPlaces = (view === 'table' ? [...others, place] : others).slice(
		-MAX_PLACES
	)
	syncStoredViews()
	notify()
}

const notify = () => listeners.forEach((listener) => listener())

/*
  Another tab's change replaces what is held here. Listened to for as long as
  the page lives, not only while a collection is on screen: a change missed in
  between would be overwritten by the next one made here.

  Removed while consent stands means signed out there, so nothing is held on
  to here. Removed with the consent, this visit keeps its views.

  The first write of all follows consent given in that tab. This one may hold
  views from before it, so they are added instead of lost.
*/
if (typeof window !== 'undefined') {
	window.addEventListener('storage', ({ key, oldValue, newValue }) => {
		if (key !== STORAGE_KEY || (newValue === null && !mayStore())) return
		const held = oldValue === null ? getListPlaces() : []
		listPlaces = [...new Set([...readStored(), ...held])].slice(-MAX_PLACES)
		if (held.length > 0) syncStoredViews()
		notify()
	})
}

function subscribe(listener: () => void) {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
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
