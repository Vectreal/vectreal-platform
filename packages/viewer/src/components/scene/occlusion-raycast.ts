import { BufferGeometry, Mesh, Matrix4, Ray, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'

import type {
	BufferAttribute,
	InterleavedBufferAttribute,
	Intersection,
	Object3D,
	Raycaster
} from 'three'

/**
 * A geometry's bounds tree, and the attributes it was built from.
 *
 * Both the attribute objects and their versions, because a host can change a
 * geometry either way: replace an attribute with `setAttribute`, or edit it in
 * place and flag `needsUpdate`. Either one leaves a tree describing triangles
 * that are no longer there.
 */
interface CachedTree {
	tree: MeshBVH
	position: BufferAttribute | InterleavedBufferAttribute
	positionVersion: number
	index: BufferAttribute | null
	indexVersion: number
}

/**
 * Keyed on the geometry rather than held by a component, so the trees go when
 * the geometry does and nothing has to remember to dispose of them. Nothing is
 * written onto the host's geometry either: this package renders models it was
 * handed, and a `boundsTree` property appearing on them would change how the
 * host's own raycasts behave if the host happens to use three-mesh-bvh too.
 */
const trees = new WeakMap<BufferGeometry, CachedTree>()

const versionOf = (attribute: BufferAttribute | InterleavedBufferAttribute) =>
	'isInterleavedBufferAttribute' in attribute &&
	attribute.isInterleavedBufferAttribute
		? attribute.data.version
		: (attribute as BufferAttribute).version

/** The tree for `geometry` if one was built from its current positions. */
function cachedTree(geometry: BufferGeometry): MeshBVH | null {
	const position = geometry.attributes.position
	const index = geometry.index
	const cached = trees.get(geometry)
	return cached &&
		cached.position === position &&
		cached.positionVersion === versionOf(position) &&
		cached.index === index &&
		cached.indexVersion === (index?.version ?? -1)
		? cached.tree
		: null
}

function buildTree(geometry: BufferGeometry): MeshBVH {
	const position = geometry.attributes.position
	const index = geometry.index

	/*
	  Built over a geometry of our own that shares the positions, because a
	  tree sorts the index it is built from and gives an unindexed geometry one,
	  and the host's geometry has to come out of this as it went in.

	  Without the host's groups, on purpose: only single-material meshes reach
	  a tree (see `isAccelerable`), and for those three tests every triangle in
	  the draw range whatever the groups say, so a tree built per group would
	  skip the triangles no group covers.
	*/
	const source = new BufferGeometry()
	source.setAttribute('position', position)
	if (index) source.setIndex(index.clone())
	const tree = new MeshBVH(source)
	trees.set(geometry, {
		tree,
		position,
		positionVersion: versionOf(position),
		index,
		indexVersion: index?.version ?? -1
	})
	return tree
}

/**
 * Whether a tree answers for this mesh exactly as `Mesh.raycast` would.
 *
 * Everything else falls through to three's own raycast. Only meshes still on
 * `Mesh.prototype.raycast` qualify, which keeps out skinned, instanced and
 * batched meshes - each brings a raycast of its own, because a tree over the
 * stored geometry cannot see skinning or a geometry drawn many times - and a
 * mesh whose `raycast` the host replaced: R3F's `raycast={() => null}` is the
 * usual way to make something unpickable, and it has to keep meaning the same
 * thing here. Morph targets and a draw range change the drawn triangles without
 * changing the stored ones, so they fall through too.
 *
 * So does a material array. three tests each group with its own material, and
 * the tree is built without the host's groups (`buildTree`), so it has no
 * groups to pair an array with, while a tree built with them leaves out the
 * triangles no group covers. glTF never produces an array - each primitive is
 * a mesh of its own - so this costs the formats that do, FBX and OBJ, only the
 * speed they had before.
 */
function isAccelerable(object: Object3D): object is Mesh<BufferGeometry> {
	const mesh = object as Mesh<BufferGeometry>
	if (!mesh.isMesh || mesh.raycast !== Mesh.prototype.raycast) return false
	if (mesh.material === undefined || Array.isArray(mesh.material)) return false

	const geometry = mesh.geometry
	if (!geometry?.attributes.position) return false
	if (geometry.morphAttributes.position) return false
	return geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity
}

/**
 * How long `buildTrees` may spend in one call, in milliseconds: half a frame
 * at 60Hz, leaving the other half to draw it.
 */
export const TREE_BUILD_BUDGET_MS = 8

/**
 * Builds the bounds trees `root` is missing, for as long as `budgetMs` allows,
 * and says whether every mesh a tree answers for now has one.
 *
 * For a caller that casts on a cadence: called once a frame, it spreads the
 * build of a large model over as many frames as it takes, where a query left
 * to build them on first use built them all in one frame. A 1,068-mesh,
 * 1.7M-triangle model stalled its first occlusion pass for over a second that
 * way. The caller casts once it returns true, and until then reads the answer
 * as unknown. Always builds one tree when one is missing, so a mesh larger
 * than the budget still gets one, in a frame of its own.
 *
 * Hidden meshes too: a host that shows a part later should not wait for it.
 */
export function buildTrees(
	root: Object3D,
	budgetMs = TREE_BUILD_BUDGET_MS,
	now: () => number = () => performance.now()
): boolean {
	const start = now()
	let built = false
	const pending: Object3D[] = [root]

	while (pending.length > 0) {
		const object = pending.pop() as Object3D
		pending.push(...object.children)
		if (!isAccelerable(object) || cachedTree(object.geometry)) continue
		if (built && now() - start >= budgetMs) return false
		buildTree(object.geometry)
		built = true
	}
	return true
}

/** How a query walks the model. */
export interface RaycastOptions {
	/**
	 * Skip what is not drawn: an object whose `visible` is false, with
	 * everything under it. Off, the walk follows three, which tests invisible
	 * objects too.
	 */
	visibleOnly?: boolean
	/**
	 * Off, a mesh without a tree is tested by three's own raycast, exact and
	 * slower, rather than having its tree built there and then. For a caller
	 * that casts once, on a click, and must not stall on a model whose trees
	 * `buildTrees` has not finished. Default true.
	 */
	buildMissing?: boolean
}

const inverse = new Matrix4()
const localRay = new Ray()
const worldPoint = new Vector3()
const hits: Intersection[] = []

/**
 * The nearest hit on one mesh, tested against `raycaster.far` in world space,
 * in world space (a shared vector: copy it to keep it), or null.
 *
 * The nearest hit along the ray in the mesh's own space is the nearest in world
 * space too, because the matrix maps the ray to a line and keeps the order of
 * points on it. So the distance is measured on that one point after mapping it
 * back, which is exact under any matrix, shear included, where scaling the
 * bounds into local space would only be exact for translate-rotate-scale.
 */
function nearestOnMesh(
	mesh: Mesh<BufferGeometry>,
	tree: MeshBVH,
	raycaster: Raycaster
): Vector3 | null {
	inverse.copy(mesh.matrixWorld).invert()
	localRay.copy(raycaster.ray).applyMatrix4(inverse)

	const hit = tree.raycastFirst(localRay, mesh.material)
	if (!hit) return null

	worldPoint.copy(hit.point).applyMatrix4(mesh.matrixWorld)
	return raycaster.ray.origin.distanceTo(worldPoint) <= raycaster.far
		? worldPoint
		: null
}

/**
 * Hands `visit` the hits in `root` along the raycaster's ray, with the object
 * hit and the index of its material the face is drawn with, each object's
 * nearest first where a tree answers for it, until `visit` returns true.
 *
 * The walk follows `Raycaster.intersectObject`: layers are tested per
 * object, invisible objects still count unless `visibleOnly` says otherwise,
 * and an object whose `raycast` returns `false` keeps its children out. Plain
 * meshes are tested against a bounds tree built once per geometry, rather
 * than every triangle on every call.
 */
function visitHits(
	root: Object3D,
	raycaster: Raycaster,
	visit: (point: Vector3, object: Object3D, materialIndex: number) => boolean,
	{ visibleOnly = false, buildMissing = true }: RaycastOptions = {}
): void {
	const pending: Object3D[] = [root]

	while (pending.length > 0) {
		const object = pending.pop() as Object3D
		if (visibleOnly && !object.visible) continue
		let descend = true

		if (object.layers.test(raycaster.layers)) {
			const tree = isAccelerable(object)
				? (cachedTree(object.geometry) ??
					(buildMissing ? buildTree(object.geometry) : null))
				: null
			if (tree) {
				const point = nearestOnMesh(
					object as Mesh<BufferGeometry>,
					tree,
					raycaster
				)
				// A tree answers only for a mesh with one material (`isAccelerable`).
				if (point && visit(point, object, 0)) return
			} else {
				hits.length = 0
				// Typed as void, but three's own walk reads `false` from it.
				const result = object.raycast(raycaster, hits) as unknown
				const found = hits.map(
					(hit) =>
						[hit.point, hit.object, hit.face?.materialIndex ?? 0] as const
				)
				hits.length = 0
				if (
					found.some(([point, hitObject, materialIndex]) =>
						visit(point, hitObject, materialIndex)
					)
				) {
					return
				}
				if (result === false) descend = false
			}
		}

		if (descend) pending.push(...object.children)
	}
}

/**
 * Whether anything in `root` lies on the raycaster's ray before `far`.
 *
 * The same answer as `raycaster.intersectObject(root, true).length > 0`, for a
 * raycaster whose `near` is 0, at a fraction of the cost (`visitHits`), and
 * the walk stops at the first hit, because the question is whether anything
 * is there, not what is nearest.
 *
 * One deliberate difference: three culls a mesh on the bounds cached on its
 * geometry, which go stale if a host edits positions without recomputing them.
 * A tree is rebuilt from the edited positions, so here the moved triangles
 * still occlude.
 */
export function isRayBlocked(
	root: Object3D,
	raycaster: Raycaster,
	options?: RaycastOptions
): boolean {
	let blocked = false
	visitHits(root, raycaster, () => (blocked = true), options)
	return blocked
}

/** Where a ray first meets a model, as `nearestIntersection` finds it. */
export interface NearestIntersection {
	/** In world space. */
	point: Vector3
	object: Object3D
	/**
	 * The face's index into the object's materials, as three's
	 * `Intersection.face.materialIndex`: 0 for an object with one material.
	 */
	materialIndex: number
}

/**
 * Where the raycaster's ray first meets `root`, the object it meets there and
 * which of its materials the face is drawn with, or null: what
 * `raycaster.intersectObject(root, true)[0]` would give, for a raycaster whose
 * `near` is 0, on the same bounds trees as `isRayBlocked`.
 */
export function nearestIntersection(
	root: Object3D,
	raycaster: Raycaster,
	options?: RaycastOptions
): NearestIntersection | null {
	let nearest: NearestIntersection | null = null
	let nearestDistance = Infinity
	visitHits(
		root,
		raycaster,
		(point, object, materialIndex) => {
			const distance = raycaster.ray.origin.distanceTo(point)
			if (distance < nearestDistance) {
				nearestDistance = distance
				nearest = { point: point.clone(), object, materialIndex }
			}
			return false
		},
		options
	)
	return nearest
}

/** The point of `nearestIntersection`, or null. */
export function nearestHit(
	root: Object3D,
	raycaster: Raycaster
): Vector3 | null {
	return nearestIntersection(root, raycaster)?.point ?? null
}
