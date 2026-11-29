import { useLayoutEffect } from 'react'

import type { Vector3 } from 'three'

/*
  Apart from the clip-plane fitting, so a drawing loaded on its own (the
  camera limits) registers its extent without carrying that code.
*/

/**
 * Something the viewer draws besides the model, in world space, that the
 * camera's clip range has to contain: a flat piece of the stage such as the
 * shadow ground (a convex planar polygon), or a handle (a sphere).
 */
export type ClipExtent =
	| {
			kind: 'sphere'
			center: Vector3
			radius: number
			/**
			 * Extra reach in CSS pixels, for parts drawn at a fixed size on screen
			 * (the light handle's move arrows), whose world size grows with depth.
			 */
			screenRadius?: number
	  }
	| { kind: 'polygon'; corners: readonly Vector3[] }

/**
 * The extents currently drawn. Each drawing component adds its own while it is
 * mounted (`useClipExtents`); the clip-plane owner reads them every frame.
 */
export type ClipExtentRegistry = Set<readonly ClipExtent[]>

/**
 * Registers `extents` for as long as the caller is mounted and keeps passing
 * the same array. Callers memoize the array, so a registration changes only
 * when what they draw does.
 */
export const useClipExtents = (
	registry: ClipExtentRegistry | undefined,
	extents: readonly ClipExtent[] | null
) => {
	useLayoutEffect(() => {
		if (!registry || !extents) return
		registry.add(extents)
		return () => {
			registry.delete(extents)
		}
	}, [registry, extents])
}
