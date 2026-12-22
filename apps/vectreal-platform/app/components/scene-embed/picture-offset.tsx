import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { PerspectiveCamera } from 'three'

/**
 * The film offset that draws `camera`'s picture `offset` of the view's width
 * to the right. It depends on the lens and the view's shape, so it is worked
 * out again whenever either changes.
 *
 * A film offset rather than `setViewOffset`: the viewer sets and clears that
 * one itself at rest, to supersample the still, while three adds the film
 * offset on top of whatever view offset there is.
 */
export function filmOffsetFor(
	camera: PerspectiveCamera,
	offset: number
): number {
	const lensWidth =
		(2 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) / camera.zoom
	return -offset * lensWidth * camera.getFilmWidth()
}

/**
 * Draws the whole picture beside the middle of the viewer, by `offset` of its
 * width (positive to the right), and leaves the camera, its controls and
 * everything drawn over the canvas where they are.
 */
export default function PictureOffset({ offset }: { offset: number }) {
	const camera = useThree((state) => state.camera)
	const invalidate = useThree((state) => state.invalidate)

	// Every frame, because a camera move can change the lens on each one.
	useFrame(() => {
		if (!(camera instanceof PerspectiveCamera)) return
		const filmOffset = filmOffsetFor(camera, offset)
		if (camera.filmOffset === filmOffset) return
		camera.filmOffset = filmOffset
		camera.updateProjectionMatrix()
	})
	useEffect(() => {
		invalidate()
	}, [invalidate, offset])

	return null
}
