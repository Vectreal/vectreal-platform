import type { Camera, Object3D, Vector3 } from 'three'

/** Where a point lands in the viewer. */
export interface ViewerPoint {
	x: number
	y: number
	onScreen: boolean
}

/**
 * Where `world` (projected in place: pass a copy to keep it) lands in a
 * viewer `width` by `height` CSS pixels, through `camera`, whose world
 * matrices must be current. Written into `out`, which is returned, so a
 * caller running every frame allocates nothing.
 */
export function projectToViewer(
	world: Vector3,
	camera: Camera,
	width: number,
	height: number,
	out: ViewerPoint
): ViewerPoint {
	const ndc = world.project(camera)
	out.x = ((ndc.x + 1) / 2) * width
	out.y = ((1 - ndc.y) / 2) * height
	// Past the far plane or behind the camera, z leaves [-1, 1], and x and y
	// then mirror through the center rather than meaning anything.
	out.onScreen =
		ndc.z >= -1 &&
		ndc.z <= 1 &&
		out.x >= 0 &&
		out.x <= width &&
		out.y >= 0 &&
		out.y <= height
	return out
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
