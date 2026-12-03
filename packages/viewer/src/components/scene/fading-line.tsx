import { useCallback, useMemo, useState } from 'react'
import { Color, Vector3 } from 'three'

import { GuideLine } from './guide-line'

/**
 * How much of a guide is drawn, as a share of its length from the thing it
 * belongs to: calm at rest, a little more while one of the item's handles is
 * under the pointer or dragged, so the path it moves along reads.
 */
export const FADE_REST = 0.25
export const FADE_LIT = 0.4
/** The points a faded guide is drawn with, for a smooth falloff. */
const SAMPLES = 12
/** An overlay, not part of the scene, as every editor drawing is. */
const OVERLAY = { depthWrite: false, toneMapped: false } as const

/**
 * The part of `path` a faded guide draws: from its first point (the camera,
 * the light, the knob) out to `reach` of its length, with each point's
 * alpha, full at the start and easing to nothing at the end.
 */
export function fadedPath(
	path: readonly Vector3[],
	reach: number
): { points: Vector3[]; alphas: number[] } {
	const lengths = [0]
	for (let index = 1; index < path.length; index++) {
		lengths.push(lengths[index - 1] + path[index - 1].distanceTo(path[index]))
	}
	const total = lengths[lengths.length - 1] ?? 0
	if (total === 0 || reach <= 0) return { points: [], alphas: [] }
	const end = total * Math.min(1, reach)
	const points: Vector3[] = []
	const alphas: number[] = []
	let segment = 1
	for (let sample = 0; sample <= SAMPLES; sample++) {
		const share = sample / SAMPLES
		const along = end * share
		while (segment < path.length - 1 && lengths[segment] < along) segment++
		const from = lengths[segment - 1]
		const span = lengths[segment] - from
		points.push(
			path[segment - 1]
				.clone()
				.lerp(path[segment], span > 0 ? (along - from) / span : 0)
		)
		alphas.push(0.5 * (1 + Math.cos(Math.PI * share)))
	}
	return { points, alphas }
}

/**
 * A guide drawn from where it starts and fading out within `reach` of its
 * length: a hint of a direction or an orbit, not the whole line. `whole`
 * draws all of it with no fade, for the property a drag is changing.
 */
export function FadingLine({
	path,
	reach,
	color,
	opacity = 1,
	whole = false
}: {
	/** The whole line, from the thing it belongs to outward. */
	path: readonly Vector3[]
	reach: number
	color: string
	opacity?: number
	whole?: boolean
}) {
	const line = useMemo(() => {
		const { points, alphas } = whole
			? { points: [...path], alphas: path.map(() => 1) }
			: fadedPath(path, reach)
		const { r, g, b } = new Color(color)
		return {
			points,
			colors: alphas.map((alpha) => [r, g, b, alpha * opacity])
		}
	}, [color, opacity, path, reach, whole])
	if (line.points.length < 2) return null
	// White, so the per-point colors (with their alpha) are what shows.
	return (
		<GuideLine
			points={line.points}
			vertexColors={line.colors as [number, number, number, number][]}
			color="white"
			lineWidth={1}
			{...OVERLAY}
		/>
	)
}

/**
 * Whether any of a drawing's handles is under the pointer or dragged, from
 * each handle's `onActiveChange`: what lengthens its guides' fade. And
 * which one is dragged, from `onDraggingChange` (`reportDrag`): whose
 * guide is drawn whole until it lets go.
 */
export function useLitHandles() {
	const [dragged, setDragged] = useState<string | null>(null)
	const reportDrag = useCallback(
		(key: string) => (dragging: boolean) =>
			setDragged((current) =>
				dragging ? key : current === key ? null : current
			),
		[]
	)
	const [lit, setLit] = useState<ReadonlySet<string>>(() => new Set())
	const report = useCallback(
		(key: string) => (active: boolean) =>
			setLit((current) => {
				if (current.has(key) === active) return current
				const next = new Set(current)
				if (active) next.add(key)
				else next.delete(key)
				return next
			}),
		[]
	)
	return { lit: lit.size > 0, report, dragged, reportDrag }
}
