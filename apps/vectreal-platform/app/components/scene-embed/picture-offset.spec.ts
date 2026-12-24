/**
 * An embed's picture is drawn `offset` of the view's width beside the middle,
 * whatever the lens and the view's shape, and stays there while the viewer
 * sets and clears a view offset of its own at rest.
 */
import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { filmOffsetFor } from './picture-offset'

/** Where the point the camera looks at is drawn, in widths from the middle. */
const drawnAt = (camera: PerspectiveCamera) => {
	camera.updateMatrixWorld()
	return new Vector3(0, 0, 0).project(camera).x / 2
}

const cameraWith = (fov: number, aspect: number, zoom = 1) => {
	const camera = new PerspectiveCamera(fov, aspect, 0.1, 100)
	camera.zoom = zoom
	camera.position.set(1, 1, 2)
	camera.lookAt(0, 0, 0)
	camera.filmOffset = filmOffsetFor(camera, 0.125)
	camera.updateProjectionMatrix()
	return camera
}

describe('filmOffsetFor', () => {
	it.each([
		['a wide view', 50, 1.6, 1],
		['a long lens', 35, 1.6, 1],
		['a tall view', 50, 0.5, 1],
		['a zoomed camera', 50, 1.3, 2]
	])('moves the picture by the same share of %s', (_, fov, aspect, zoom) => {
		expect(drawnAt(cameraWith(fov, aspect, zoom))).toBeCloseTo(0.125, 6)
	})

	it('holds while the viewer jitters the still, and once it stops', () => {
		const camera = cameraWith(50, 1.6)
		camera.setViewOffset(1600, 1000, 0.5, 0, 1600, 1000)
		expect(drawnAt(camera)).toBeCloseTo(0.125 - 0.5 / 1600, 6)
		camera.clearViewOffset()
		expect(drawnAt(camera)).toBeCloseTo(0.125, 6)
	})

	it('leaves the picture alone at zero', () => {
		const camera = new PerspectiveCamera(50, 1.6)
		expect(filmOffsetFor(camera, 0)).toBeCloseTo(0, 12)
	})
})
