import {
	cameraAtom,
	hotspotsAtom,
	lightingAtom
} from '../../../stores/scene-settings-store'
import { reanchorSceneForScale } from '../scene-hotspot-reanchor'
import { reanchorLocalLightsForScale } from '../scene-local-light-placement'

import type { createStore } from 'jotai'

type PublisherStore = ReturnType<typeof createStore>

/**
 * Commits a normalization re-anchor to the atoms it spans: hotspots and
 * cameras, and the local lights, which stand in the same space.
 *
 * The same shape as `applyHotspotPlacement`, and here for the same reason: this
 * is the wiring, and dropping the camera write leaves the marker moving on its
 * own without failing anything. Writing through the store keeps the caller's
 * handler referentially stable.
 *
 * A scale that did not change needs no guard here: `reanchorSceneForScale`
 * returns the state it was given by identity, and jotai compares with `Object.is`
 * before notifying, so setting the same reference back is already a no-op. An
 * early return would be a line no test could ever hold.
 */
export function applySceneReanchor(
	store: PublisherStore,
	previousScale: number,
	nextScale: number
): void {
	const state = {
		camera: store.get(cameraAtom),
		hotspots: store.get(hotspotsAtom)
	}

	const next = reanchorSceneForScale(state, previousScale, nextScale)

	store.set(hotspotsAtom, next.hotspots)
	store.set(cameraAtom, next.camera)
	store.set(
		lightingAtom,
		reanchorLocalLightsForScale(
			store.get(lightingAtom),
			previousScale,
			nextScale
		)
	)
}
