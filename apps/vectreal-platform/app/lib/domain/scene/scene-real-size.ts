import {
	computeBakeSignature,
	groundBakeSignatureOptions,
	NORMALIZATION_DEFAULT_MAX_SIZE,
	NORMALIZATION_DEFAULT_MIN_SIZE,
	resolveLighting,
	resolveNormalizedScale,
	type ModelDiagonal,
	type SceneSettings
} from '@vctrl/core'

import { reanchorLocalLightsForScale } from './scene-local-light-placement'

type Point = [number, number, number]

/** A stored vector is JSON, so a tuple; the wider three.js forms never persist. */
const isPoint = (value: unknown): value is Point =>
	Array.isArray(value) &&
	value.length === 3 &&
	value.every((n) => typeof n === 'number')

/** What converting a scene to its model's own size gives, and leaves undone. */
export interface RealSizeConversion {
	settings: SceneSettings
	/**
	 * The stored ground bake has no basis to rescale: it was saved before one
	 * was recorded, and is checked against the model it is shown with, which
	 * no longer measures what it was baked on. A viewer bakes it again.
	 */
	rebake: boolean
}

/**
 * A normalized scene's settings in its model's own units: what the viewer
 * shows once `normalization` is gone and the model is drawn at the size it
 * was delivered at.
 *
 * Normalization scaled the model by `scale` about the centered origin, and
 * every position the author placed was stored in that scaled space. Scaling
 * them all by `1 / scale` about the same origin is exact: the centering offset
 * scales with the model (`scene-hotspot-reanchor.ts` derives why), so nothing
 * else moves. A plain multiply of every stored point, never a re-placement:
 * `reanchorSceneForScale` re-aims a hotspot's camera at its marker, which is
 * right for an author moving a marker and wrong for a conversion that must
 * leave each view exactly as it was framed.
 *
 * What moves: hotspots, every stored camera position, target and legacy
 * `lookAt`, the local
 * lights and their reach, the legacy absolute camera distances, and the
 * ground bake's measured basis. What does not: a camera's zoom limits, which
 * are relative to its own distance, and the environment lights, which stand
 * in directions, not places.
 */
export function toRealSize(
	settings: SceneSettings,
	scale: number
): RealSizeConversion {
	const ratio = 1 / scale
	const point = ([x, y, z]: Point): Point => [x * ratio, y * ratio, z * ratio]
	const distance = (value: number | undefined) =>
		value !== undefined && Number.isFinite(value) ? value * ratio : value

	const { camera, controls, lighting, shadows } = settings

	const baked = shadows?.baked
	let rebake = false
	let realBaked = baked
	if (baked?.basis) {
		const { footprint, radius, vertexCount, nonCasting } = baked.basis
		const options = groundBakeSignatureOptions(resolveLighting(settings))
		const wasValid =
			computeBakeSignature(
				options,
				footprint,
				radius,
				vertexCount,
				nonCasting
			) === baked.signature
		const basis = {
			...baked.basis,
			footprint: footprint * ratio,
			radius: radius * ratio
		}
		realBaked = {
			...baked,
			basis,
			// A token that matched its basis is recomputed for the new one; any
			// other (stale, or an older format checked without it) stays as it is.
			signature: wasValid
				? computeBakeSignature(
						options,
						basis.footprint,
						basis.radius,
						vertexCount,
						nonCasting
					)
				: baked.signature
		}
	} else if (baked) {
		rebake = true
	}

	return {
		rebake,
		settings: {
			...settings,
			normalization: undefined,
			hotspots: settings.hotspots?.map((hotspot) => ({
				...hotspot,
				worldPosition: point(hotspot.worldPosition)
			})),
			camera: camera && {
				...camera,
				cameras: camera.cameras?.map((entry) => ({
					...entry,
					...(isPoint(entry.position)
						? { position: point(entry.position) }
						: {}),
					...(isPoint(entry.target) ? { target: point(entry.target) } : {}),
					// Older cameras aim here when they have no `target`.
					...(isPoint(entry.lookAt) ? { lookAt: point(entry.lookAt) } : {})
				}))
			},
			controls: controls && {
				...controls,
				minDistance: distance(controls.minDistance),
				maxDistance: distance(controls.maxDistance)
			},
			lighting: lighting && reanchorLocalLightsForScale(lighting, scale, 1),
			shadows: shadows && { ...shadows, baked: realBaked }
		}
	}
}

/**
 * How close, as a fraction, a diagonal may come to the range's ends before
 * the scale it was given there is in doubt: just inside, the viewer applied
 * no scale; just outside, it applied one. A measurement a hair off the
 * viewer's would pick the wrong side.
 */
const BOUNDARY_MARGIN = 0.01

/**
 * The published GLB is Draco-compressed, so its bounds differ from the saved
 * model's by the quantization. Beyond this, it is a different model, and the
 * embed would be converted against a size it does not have.
 */
const PUBLISHED_TOLERANCE = 0.001

export type RealSizePlan =
	| ({ action: 'convert'; scale: number } & RealSizeConversion)
	| { action: 'refuse'; reason: string }

/**
 * What converting one normalized scene would do, from its settings and the
 * measured diagonals of the model the Publisher opens and, when the scene is
 * published, the model the embed shows. Refuses rather than guesses.
 */
export function planRealSize(
	settings: SceneSettings,
	saved: ModelDiagonal,
	published: ModelDiagonal | null
): RealSizePlan {
	if ('refused' in saved) {
		return { action: 'refuse', reason: `saved model: ${saved.refused}` }
	}
	if (published) {
		if ('refused' in published) {
			return {
				action: 'refuse',
				reason: `published model: ${published.refused}`
			}
		}
		const gap = Math.abs(published.diagonal - saved.diagonal) / saved.diagonal
		if (gap > PUBLISHED_TOLERANCE) {
			return {
				action: 'refuse',
				reason: `the published model measures ${published.diagonal}, the saved one ${saved.diagonal}`
			}
		}
	}

	const min = settings.normalization?.minSize ?? NORMALIZATION_DEFAULT_MIN_SIZE
	const max = settings.normalization?.maxSize ?? NORMALIZATION_DEFAULT_MAX_SIZE
	const nearEnd = [min, max].find(
		(end) => Math.abs(saved.diagonal - end) / end <= BOUNDARY_MARGIN
	)
	if (nearEnd !== undefined) {
		return {
			action: 'refuse',
			reason: `the model measures ${saved.diagonal}, within ${BOUNDARY_MARGIN * 100}% of the range's end at ${nearEnd}`
		}
	}

	const scale = resolveNormalizedScale(saved.diagonal, settings.normalization)
	return { action: 'convert', scale, ...toRealSize(settings, scale) }
}
