import { useEffect, useState } from 'react'

import type { Object3D } from 'three'

/** The answer until the swatches are drawn: every spot neutral. */
const UNDRAWN: Readonly<Record<string, string>> = {}

/** Drawn at twice the 16 px it shows at, for a sharp swatch on a 2x screen. */
const SWATCH_SIZE = 32

/**
 * Each material variant's swatch by name, for the picker: loaded with the
 * swatch code itself only once the picker shows, and drawn again for each
 * model. Empty until drawn, so the picker holds a neutral spot for each.
 */
export function useVariantSwatches(
	model: Object3D | undefined,
	enabled: boolean
): Readonly<Record<string, string>> {
	const [drawn, setDrawn] = useState<{
		model: Object3D
		swatches: Record<string, string>
	}>()

	useEffect(() => {
		if (!enabled || !model) return
		let current = true
		import('@vctrl/core/material-swatches')
			.then(({ materialVariantSwatches }) => {
				if (current) {
					setDrawn({
						model,
						swatches: materialVariantSwatches(model, SWATCH_SIZE)
					})
				}
			})
			// A chunk that does not arrive leaves the names, which still choose.
			.catch(() => undefined)
		return () => {
			current = false
		}
	}, [model, enabled])

	return drawn && drawn.model === model ? drawn.swatches : UNDRAWN
}
