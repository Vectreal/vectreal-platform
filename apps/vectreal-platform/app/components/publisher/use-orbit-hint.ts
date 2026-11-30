import { atom } from 'jotai'
import { useAtom } from 'jotai/react'
import { useCallback, useEffect, useState } from 'react'

import { useConsent } from '../consent/consent-context'

/** The browser's memory that it has seen the orbit hint: a functional preference. */
export const ORBIT_HINT_STORAGE_KEY = 'vectreal-orbit-hint'

/** Seen in this page view, kept without consent so it never comes back on a remount. */
const orbitHintSeenAtom = atom(false)

function storedAsSeen(): boolean {
	try {
		return localStorage.getItem(ORBIT_HINT_STORAGE_KEY) === 'seen'
	} catch {
		// Storage blocked: the hint shows once per page view instead.
		return false
	}
}

/**
 * Whether the scene shows the one-time orbit hint beside a knob, and what
 * to call once it is done. Done is remembered for the page view always, and
 * across visits only with functional consent, as the theme is. Until the
 * browser's memory is read after mount the hint counts as seen, so the
 * server's HTML never carries it.
 */
export function useOrbitHint(): { show: boolean; done: () => void } {
	const { consent } = useConsent()
	const remember = consent?.functional === true
	const [seen, setSeen] = useAtom(orbitHintSeenAtom)
	const [stored, setStored] = useState(true)
	useEffect(() => setStored(storedAsSeen()), [])

	const done = useCallback(() => {
		setSeen(true)
		if (!remember) return
		try {
			localStorage.setItem(ORBIT_HINT_STORAGE_KEY, 'seen')
		} catch {
			// Storage blocked: remembered for this page view only.
		}
	}, [remember, setSeen])

	return { show: !seen && !stored, done }
}
