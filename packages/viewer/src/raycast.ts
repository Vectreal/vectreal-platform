/**
 * The viewer's bounds-tree raycast, for a host that casts against the model
 * itself: a publisher that finds the part under the pointer every frame.
 * `raycaster.intersectObject` tests every triangle and collects every hit; on
 * a 700k-triangle model that is 5 to 19 ms a ray. These test a tree built
 * once per geometry.
 *
 * A separate entry because it brings three-mesh-bvh, which the viewer itself
 * loads only on demand: re-exported from the package root, it would land in
 * the chunk every viewer loads.
 *
 * Call `buildTrees` once a frame until it returns true before casting, so a
 * large model's trees are built a slice at a time rather than all in the
 * frame of the first cast.
 */
export {
	buildTrees,
	nearestIntersection,
	TREE_BUILD_BUDGET_MS,
	type NearestIntersection,
	type RaycastOptions
} from './components/scene/occlusion-raycast'
