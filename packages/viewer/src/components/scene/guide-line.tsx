import { useThree } from '@react-three/fiber'
import {
	forwardRef,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	type ComponentProps
} from 'react'
import { Color, Vector2, Vector3, Vector4 } from 'three'
import {
	Line2,
	LineGeometry,
	LineMaterial,
	LineSegments2,
	LineSegmentsGeometry
} from 'three-stdlib'

import type { Line as DreiLine } from '@react-three/drei'

/** drei's `Line` props, which every editor drawing already passes. */
export type GuideLineProps = ComponentProps<typeof DreiLine>

type Point = GuideLineProps['points'][number]

const toXYZ = (point: Point): number[] => {
	if (point instanceof Vector3 || point instanceof Vector4) {
		return [point.x, point.y, point.z]
	}
	if (point instanceof Vector2) return [point.x, point.y, 0]
	if (Array.isArray(point)) {
		const [x, y, z = 0] = point as readonly number[]
		return [x, y, z]
	}
	// A flat list of numbers, three to a point, as drei also takes.
	return [point as number]
}

/**
 * A screen-space line for the editor's drawings: drei's `Line` (MIT,
 * pmndrs/drei) with one change, that its material lives as long as the line.
 *
 * drei disposes the material with the geometry, which it rebuilds whenever
 * `points` change, and a disposed material releases its shader program, so
 * every guide that moved (a light's circle and meridian while its knob is
 * dragged, a camera's guides, the fading guides) linked a new program on the
 * next frame, twice per drawing per move: about 90 synchronous links in a
 * three-second drag. Here the geometry is still rebuilt per change and
 * disposed with it, and the material only on unmount.
 */
export const GuideLine = forwardRef<Line2 | LineSegments2, GuideLineProps>(
	function GuideLine(
		{
			points,
			color = 0xffffff,
			vertexColors,
			linewidth,
			lineWidth,
			segments,
			dashed,
			...rest
		},
		ref
	) {
		const size = useThree((state) => state.size)
		const line = useMemo(
			() => (segments ? new LineSegments2() : new Line2()),
			[segments]
		)
		const [material] = useState(() => new LineMaterial())
		useEffect(() => () => material.dispose(), [material])

		const first = vertexColors?.[0]
		const itemSize = Array.isArray(first) && first.length === 4 ? 4 : 3
		const geometry = useMemo(() => {
			const built = segments ? new LineSegmentsGeometry() : new LineGeometry()
			built.setPositions(points.flatMap(toXYZ))
			if (vertexColors) {
				built.setColors(
					vertexColors.flatMap((value) =>
						value instanceof Color ? value.toArray() : [...value]
					),
					itemSize
				)
			}
			return built
		}, [points, segments, vertexColors, itemSize])
		useEffect(() => () => geometry.dispose(), [geometry])

		useLayoutEffect(() => {
			line.computeLineDistances()
		}, [geometry, line])

		useLayoutEffect(() => {
			if (dashed) material.defines.USE_DASH = ''
			else delete material.defines.USE_DASH
			material.needsUpdate = true
		}, [dashed, material])

		return (
			<primitive object={line} ref={ref} {...rest}>
				<primitive object={geometry} attach="geometry" />
				<primitive
					object={material}
					attach="material"
					// Per-point colors need white under them (drei #1813).
					color={vertexColors ? 0xffffff : color}
					vertexColors={Boolean(vertexColors)}
					resolution={[size.width, size.height]}
					linewidth={linewidth ?? lineWidth ?? 1}
					dashed={dashed}
					transparent={itemSize === 4}
					{...rest}
				/>
			</primitive>
		)
	}
)
