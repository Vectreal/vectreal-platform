import type { Camera, Object3D, Vector3 } from 'three'

/**
 * Where `world` (projected in place: pass a copy to keep it) lands in a
 * viewer `width` by `height` CSS pixels, through `camera`, whose world
 * matrices must be current.
 */
export function projectToViewer(
	world: Vector3,
	camera: Camera,
	width: number,
	height: number
): { x: number; y: number; onScreen: boolean } {
	const ndc = world.project(camera)
	const x = ((ndc.x + 1) / 2) * width
	const y = ((1 - ndc.y) / 2) * height
	return {
		x,
		y,
		// Past the far plane or behind the camera, z leaves [-1, 1], and x and
		// y then mirror through the center rather than meaning anything.
		onScreen:
			ndc.z >= -1 && ndc.z <= 1 && x >= 0 && x <= width && y >= 0 && y <= height
	}
}

/**
 * Whether the first thing a ray toward `node` meets hides it: something,
 * and not part of the node itself. The ray ends at the point followed, which
 * for a node usually lies inside it, so its own surface is the expected
 * first hit and means the node is in view.
 */
export function hidesNode(hit: null | Object3D, node: Object3D): boolean {
	for (let object = hit; object; object = object.parent) {
		if (object === node) return false
	}
	return hit !== null
}
