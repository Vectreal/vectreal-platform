import { useCallback, useState } from 'react'

import type { EnvironmentKey } from '@vctrl/core'

/** An environment map: the files it loads from, and the hosted map it is. */
export interface EnvironmentChoice {
	files: string | string[]
	map: EnvironmentKey
}

/** The map the scene shows, and how many times a map has settled. */
export interface ShownEnvironment extends EnvironmentChoice {
	/**
	 * Counts every map that settles, the same map again included, for the
	 * scene's environment to remount on: a map that failed and is picked
	 * again, with nothing settling in between, is then tried again rather
	 * than left on its fallback.
	 */
	settles: number
}

/**
 * The environment map the scene is lit by: the one asked for once it is ready
 * to light, and until then the last one that was.
 *
 * Asking for a map that is not loaded yet then never suspends the scene,
 * which hid the model and every light until the download finished. The first
 * map has none before it, so the scene waits for it behind the loader, as
 * ever. Without `prewarmed`, nothing reports a map ready (no prewarm runs
 * until a surface names its environment), so the scene shows what it asks
 * for.
 *
 * `settle` is for the prewarm to call once the map asked for is ready, or has
 * failed: a failure is shown too, as the scene's room fallback.
 */
export function useShownEnvironment(
	requested: EnvironmentChoice,
	prewarmed: boolean
): { shown: ShownEnvironment; settle: () => void } {
	const [settled, setSettled] = useState<ShownEnvironment | null>(null)
	const filesKey = String(requested.files)
	const settle = useCallback(
		() =>
			setSettled((previous) => ({
				...requested,
				settles: (previous?.settles ?? 0) + 1
			})),
		// Keyed on the file list's value: the caller rebuilds it on every render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[filesKey, requested.map]
	)
	return {
		shown:
			prewarmed && settled
				? settled
				: { ...requested, settles: settled?.settles ?? 0 },
		settle
	}
}
