/*
  A bake drawn with a few dozen rays a texel carries their noise: a grain
  that a map stretched over a body panel shows as cloudy patches. Averaging
  each texel with its neighbors on the same surface removes it without
  blurring what the bake found: a neighbor counts only where it lies on the
  texel's own surface in the world, so a crease, a panel gap or another UV
  island that happens to sit beside it in the map stays apart.
*/

/** Texels either side a texel is averaged over. */
const RADIUS = 3
/** Spread of the average's weights, in texels. */
const SIGMA = 2
/** How alike two texels' normals are to share a surface: within about 25 degrees. */
const SAME_FACING = 0.9
/**
 * How far off a texel's surface plane a neighbor may lie, in texel widths
 * on the model: a gentle curve stays in, a step or a gap does not.
 */
const PLANE_TOLERANCE = 0.75
/** How much farther than its place in the map a neighbor may lie in the world. */
const REACH = 2

/** Where each texel of a map lies on the model, as a bake draws it. */
export interface BakeGuide {
	/** World position per texel, xyz and 1 where a triangle covers it, else 0. */
	positions: Float32Array
	/** World normal per texel, xyz, unnormalized. */
	normals: Float32Array
}

/** Rows smoothed between two calls to `onRows`. */
const ROWS_PER_BAND = 32

/** Each neighbor's weight by its place in the map, center first. */
const TAPS = Array.from({ length: (2 * RADIUS + 1) ** 2 }, (_, k) => {
	const dx = (k % (2 * RADIUS + 1)) - RADIUS
	const dy = Math.floor(k / (2 * RADIUS + 1)) - RADIUS
	return {
		dx,
		dy,
		weight: Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA * SIGMA)),
		apart: Math.hypot(dx, dy)
	}
})

/**
 * `pixels` (RGBA, `size` a side) with each covered texel's RGB averaged over
 * its neighbors on the same surface; alpha and uncovered texels stay as they
 * are. Returns a new array. `onRows` is awaited every few rows, so a large
 * map can report progress and yield.
 */
export async function smoothBake(
	pixels: Uint8Array,
	size: number,
	{ positions, normals }: BakeGuide,
	onRows?: () => Promise<void>
): Promise<Uint8Array> {
	const out = pixels.slice()
	const step = texelWidth(positions, size)
	if (step === 0) return out
	const plane = PLANE_TOLERANCE * step
	// Unit normals once, not per neighbor.
	const unit = new Float32Array(size * size * 3)
	for (let i = 0; i < size * size; i++) {
		const x = normals[i * 4]
		const y = normals[i * 4 + 1]
		const z = normals[i * 4 + 2]
		const length = Math.hypot(x, y, z)
		if (length === 0) continue
		unit[i * 3] = x / length
		unit[i * 3 + 1] = y / length
		unit[i * 3 + 2] = z / length
	}
	for (let y = 0; y < size; y++) {
		if (y > 0 && y % ROWS_PER_BAND === 0) await onRows?.()
		for (let x = 0; x < size; x++) {
			const i = y * size + x
			if (positions[i * 4 + 3] < 0.5) continue
			const nx = unit[i * 3]
			const ny = unit[i * 3 + 1]
			const nz = unit[i * 3 + 2]
			const px = positions[i * 4]
			const py = positions[i * 4 + 1]
			const pz = positions[i * 4 + 2]
			let weight = 0
			let r = 0
			let g = 0
			let b = 0
			for (const tap of TAPS) {
				const qx = x + tap.dx
				const qy = y + tap.dy
				if (qx < 0 || qy < 0 || qx >= size || qy >= size) continue
				const j = qy * size + qx
				if (positions[j * 4 + 3] < 0.5) continue
				const facing =
					nx * unit[j * 3] + ny * unit[j * 3 + 1] + nz * unit[j * 3 + 2]
				if (facing < SAME_FACING) continue
				const ox = positions[j * 4] - px
				const oy = positions[j * 4 + 1] - py
				const oz = positions[j * 4 + 2] - pz
				if (Math.abs(nx * ox + ny * oy + nz * oz) > plane) continue
				const reach = REACH * (tap.apart + 1) * step
				if (ox * ox + oy * oy + oz * oz > reach * reach) continue
				weight += tap.weight
				r += tap.weight * pixels[j * 4]
				g += tap.weight * pixels[j * 4 + 1]
				b += tap.weight * pixels[j * 4 + 2]
			}
			// A texel with no usable normal has no surface to share: kept.
			if (weight === 0) continue
			out[i * 4] = Math.round(r / weight)
			out[i * 4 + 1] = Math.round(g / weight)
			out[i * 4 + 2] = Math.round(b / weight)
		}
	}
	return out
}

/**
 * How wide a texel is on the model, the median over covered neighbors in a
 * row: one number per map, robust to the few that straddle a seam.
 */
function texelWidth(positions: Float32Array, size: number): number {
	const widths: number[] = []
	for (let y = 0; y < size; y += 2) {
		for (let x = 0; x + 1 < size; x += 2) {
			const i = (y * size + x) * 4
			const j = i + 4
			if (positions[i + 3] < 0.5 || positions[j + 3] < 0.5) continue
			widths.push(
				Math.hypot(
					positions[j] - positions[i],
					positions[j + 1] - positions[i + 1],
					positions[j + 2] - positions[i + 2]
				)
			)
		}
	}
	if (widths.length === 0) return 0
	widths.sort((a, b) => a - b)
	return widths[Math.floor(widths.length / 2)]
}
