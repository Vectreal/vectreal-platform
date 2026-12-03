import { useCallback, useRef, useState } from 'react'

import type { EnvironmentKey } from '@vctrl/core'

/** An environment map: the files it loads from, and the hosted map it is. */
export interface EnvironmentChoice {
	files: string | string[]
	map: EnvironmentKey
}

/** The map the scene shows, and how many times it has been tried again. */
export interface ShownEnvironment extends EnvironmentChoice {
	/**
	 * Counts the times a map that failed settled again (picked away from and
	 * back before anything else settled), for the scene's environment to
	 * remount on, so the map is tried again rather than left on its fallback.
	 * A map that loaded never remounts: that would dispose its texture and
	 * build its lighting again for nothing.
	 */
	retries: number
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
 * failed: a failure is shown too, as the scene's room fallback. `failed` and
 * `loaded` are for the scene's environment to say how the map it shows did.
 */
export function useShownEnvironment(
	requested: EnvironmentChoice,
	prewarmed: boolean
): {
	shown: ShownEnvironment
	settle: () => void
	failed: (files: readonly string[]) => void
	loaded: () => void
} {
	const [settled, setSettled] = useState<ShownEnvironment | null>(null)
	// The map the scene last failed to show, by its files' value.
	const failedKey = useRef<string | null>(null)
	const filesKey = String(requested.files)
	const settle = useCallback(
		() =>
			setSettled((previous) => {
				const retries = previous?.retries ?? 0
				const retry =
					previous !== null &&
					String(previous.files) === filesKey &&
					failedKey.current === filesKey
				return { ...requested, retries: retry ? retries + 1 : retries }
			}),
		// Keyed on the file list's value: the caller rebuilds it on every render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[filesKey, requested.map]
	)
	const failed = useCallback((files: readonly string[]) => {
		failedKey.current = String(files)
	}, [])
	const loaded = useCallback(() => {
		failedKey.current = null
	}, [])
	return {
		shown:
			prewarmed && settled
				? settled
				: { ...requested, retries: settled?.retries ?? 0 },
		settle,
		failed,
		loaded
	}
}
