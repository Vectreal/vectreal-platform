import type { Document, mat4, vec3 } from '@gltf-transform/core'

/** A model's measured diagonal, or why it cannot be measured here. */
export type ModelDiagonal = { diagonal: number } | { refused: string }

const transform = (x: number, y: number, z: number, m: mat4): vec3 => [
	m[0] * x + m[4] * y + m[8] * z + m[12],
	m[1] * x + m[5] * y + m[9] * z + m[13],
	m[2] * x + m[6] * y + m[10] * z + m[14]
]

/**
 * The bounding-box diagonal of a document's scene, measured the way the viewer
 * measures the model three.js loads from it (`measureModel`): each mesh's own
 * box, its eight corners carried into the scene by the node's world matrix,
 * and the union of those. That is three's `Box3.setFromObject`, which is not
 * the tightest box of a rotated mesh, so a tighter measure would disagree with
 * the viewer, and a size derived from the viewer's measure would be off by the
 * difference.
 *
 * A skinned, morphing or instanced mesh is refused rather than measured:
 * three bounds those from the bind pose, the morph weights or every instance,
 * which a box of the stored positions does not reproduce.
 */
export function measureModelDiagonal(document: Document): ModelDiagonal {
	const root = document.getRoot()
	const scene = root.getDefaultScene() ?? root.listScenes()[0]
	if (!scene) return { refused: 'the document has no scene' }

	const min: vec3 = [Infinity, Infinity, Infinity]
	const max: vec3 = [-Infinity, -Infinity, -Infinity]
	let refused: string | null = null

	scene.traverse((node) => {
		const mesh = node.getMesh()
		if (!mesh || refused) return
		if (node.getSkin()) {
			refused = `node "${node.getName()}" is skinned`
			return
		}
		// three bounds an instanced mesh over every instance it draws.
		if (node.getExtension('EXT_mesh_gpu_instancing')) {
			refused = `node "${node.getName()}" is instanced`
			return
		}
		const world = node.getWorldMatrix()
		for (const primitive of mesh.listPrimitives()) {
			if (primitive.listTargets().length > 0) {
				refused = `mesh "${mesh.getName()}" has morph targets`
				return
			}
			const position = primitive.getAttribute('POSITION')
			if (!position) continue
			const low = position.getMinNormalized([])
			const high = position.getMaxNormalized([])
			for (const corner of [0, 1, 2, 3, 4, 5, 6, 7]) {
				const point = transform(
					corner & 1 ? high[0] : low[0],
					corner & 2 ? high[1] : low[1],
					corner & 4 ? high[2] : low[2],
					world
				)
				for (const axis of [0, 1, 2]) {
					min[axis] = Math.min(min[axis], point[axis])
					max[axis] = Math.max(max[axis], point[axis])
				}
			}
		}
	})

	if (refused) return { refused }
	if (!Number.isFinite(min[0])) return { refused: 'the scene has no geometry' }
	return {
		diagonal: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])
	}
}
