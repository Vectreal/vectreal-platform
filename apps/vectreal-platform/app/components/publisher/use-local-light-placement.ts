import { useStore } from 'jotai/react'
import { useCallback } from 'react'

import {
	modelRadiusOf,
	surfaceHitOf
} from '../../lib/domain/scene/scene-local-light-placement'
import {
	localLightPickAtom,
	localLightPlacementAtom
} from '../../lib/stores/publisher-config-store'

import type { Object3D, Raycaster } from 'three'

/**
 * Catches a click on the model for the armed local light placement and
 * disarms: placing is one deliberate act, as it is for a hotspot. The
 * Lighting panel applies the click through its draft (see
 * `localLightPickAtom`). A click that misses the model leaves it armed, so
 * the author can try again.
 *
 * Read through the store so the callback keeps one identity, which
 * `ClickToPlace` would otherwise re-subscribe for.
 */
export function useLocalLightPlacement(modelRoot: Object3D | null) {
	const store = useStore()
	return useCallback(
		(ray: Raycaster) => {
			const request = store.get(localLightPlacementAtom)
			if (!request || !modelRoot) return
			// The model alone, as for a hotspot: see `resolveHotspotAnchor`.
			const hit = ray.intersectObject(modelRoot, true)[0]
			const surface = hit && surfaceHitOf(hit, ray.ray.direction)
			if (!surface) return
			store.set(localLightPickAtom, {
				request,
				hit: surface,
				radius: modelRadiusOf(modelRoot)
			})
			store.set(localLightPlacementAtom, null)
		},
		[modelRoot, store]
	)
}
