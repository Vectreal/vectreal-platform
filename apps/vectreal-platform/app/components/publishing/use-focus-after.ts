import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Hands focus on once something a button started has ended. The button is off
 * meanwhile, and may be gone after, which leaves focus on the page. Focus the
 * reader moved elsewhere stays there.
 *
 * Call what it returns with the state update that ends the wait, so `target`
 * is read from what is on screen then.
 */
export function useFocusAfter(
	target: () => HTMLElement | null | undefined
): () => void {
	const [endings, setEndings] = useState(0)
	const targetRef = useRef(target)
	targetRef.current = target
	useEffect(() => {
		const active = document.activeElement
		if (endings === 0 || (active && active !== document.body)) return
		targetRef.current()?.focus()
	}, [endings])
	return useCallback(() => setEndings((count) => count + 1), [])
}
