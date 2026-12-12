import { isTap, type Tap } from './double-tap'

import type { NodePickedInteractionEvent } from '../../types/viewer-interactions'
import type { Object3D, Vector3 } from 'three'

/**
 * How far a mouse or pen may move between press and release and still pick.
 * The orbit controls turn the view from the first pixel of movement, so a
 * press that travels further than a click's jitter has turned it, and is a
 * drag. A finger is held to `isTap`, the rule a double-tap uses.
 */
export const PICK_SLOP_PX = 4

/** Whether a press and its release are a click rather than a drag. */
export function isPick(down: Tap, up: Tap, pointerType: string): boolean {
	if (pointerType === 'touch') return isTap(down, up)
	return Math.hypot(up.x - down.x, up.y - down.y) <= PICK_SLOP_PX
}

/**
 * The pick event for `object`, hit at `worldPoint`, inside the model `root`.
 * Reads `root.matrixWorld`, so it must be current.
 */
export function pickedNode(
	root: Object3D,
	object: Object3D,
	worldPoint: Vector3
): NodePickedInteractionEvent {
	const path: string[] = []
	for (let node: Object3D | null = object; node; node = node.parent) {
		path.unshift(node.name)
		if (node === root) break
	}
	const point = root.worldToLocal(worldPoint.clone())
	return {
		type: 'node_picked',
		node: object.name,
		path,
		point: [point.x, point.y, point.z]
	}
}
