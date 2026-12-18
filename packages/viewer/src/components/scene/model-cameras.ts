import {
	Camera,
	PerspectiveCamera,
	PropertyBinding,
	Quaternion,
	Vector3
} from 'three'

import type { AnimationClip, Object3D } from 'three'

type Point = [number, number, number]

/** A camera the model itself carries, as the scene would store it. */
export type ModelCamera =
	| {
			name: string
			/** Where it stands, in the scene's space: after the model is centered. */
			position: Point
			/** Straight ahead, as far as the model's center: an orbit point on it. */
			target: Point
			/** Vertical field of view in degrees. */
			fov: number
			/** The aspect ratio the camera was authored for. */
			aspect: number
	  }
	| {
			name: string
			/**
			 * Why it is not offered: an animated camera's pose is a moment in its
			 * clip, an orthographic one has no field of view to keep.
			 */
			skipped: 'animated' | 'orthographic'
	  }

const tuple = (vector: Vector3): Point => [vector.x, vector.y, vector.z]

/** Whether any clip moves `camera` or a node above it within the model. */
function isAnimated(
	camera: Object3D,
	model: Object3D,
	clips: readonly AnimationClip[]
): boolean {
	const moved = new Set(
		clips.flatMap((clip) =>
			clip.tracks.map(
				(track) => PropertyBinding.parseTrackName(track.name).nodeName
			)
		)
	)
	for (let node: Object3D | null = camera; node; node = node.parent) {
		if (moved.has(node.name) || moved.has(node.uuid)) return true
		if (node === model) break
	}
	return false
}

/**
 * The cameras `model` carries, read where the scene draws them: their world
 * matrices are refreshed first, so the viewer's centering and scale are in
 * them and each pose is in the space the scene's own cameras are stored in.
 *
 * GLTFLoader turns a glTF camera's `yfov` from radians into three's degrees,
 * so `fov` is already what a scene camera stores.
 */
export function readModelCameras(
	model: Object3D,
	clips: readonly AnimationClip[],
	modelCenter: Vector3
): ModelCamera[] {
	const cameras: Camera[] = []
	model.traverse((object) => {
		if (object instanceof Camera) cameras.push(object)
	})
	if (cameras.length === 0) return []

	model.updateWorldMatrix(true, true)
	return cameras.map((camera, index): ModelCamera => {
		// GLTFLoader sanitizes node names ("Main Cam" to "Main_Cam") and keeps the
		// author's in `userData.name`; the sanitized one is what tracks target.
		const name =
			(typeof camera.userData.name === 'string' && camera.userData.name) ||
			camera.name ||
			`Camera ${index + 1}`
		if (isAnimated(camera, model, clips)) return { name, skipped: 'animated' }
		if (!(camera instanceof PerspectiveCamera)) {
			return { name, skipped: 'orthographic' }
		}

		const position = new Vector3()
		const rotation = new Quaternion()
		camera.matrixWorld.decompose(position, rotation, new Vector3())
		const forward = new Vector3(0, 0, -1).applyQuaternion(rotation)
		const target = position
			.clone()
			.addScaledVector(forward, position.distanceTo(modelCenter))
		return {
			name,
			position: tuple(position),
			target: tuple(target),
			fov: camera.fov,
			aspect: camera.aspect
		}
	})
}
