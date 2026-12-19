/*
  How large each bake map is: by how much surface it holds and how much of
  that a viewer can see, at a texel density relative to the scene, so a
  bolt is not drawn at a body panel's size nor a body panel at a bolt's.
  The maps of one bake then fit its budgets, of GPU memory and of file size.
*/

/** Texels along the scene diagonal the publisher bakes at: see `OcclusionBakeOptions.texelDensity`. */
export const DEFAULT_TEXEL_DENSITY = 512
/** The smallest side a map takes: below it, a gutter would be most of the map. */
export const MIN_SHEET_SIZE = 64
/** The largest side a map takes, whatever its surface: 16 MB of GPU memory with mips. */
export const MAX_SHEET_SIZE = 2048
/**
 * GPU memory one bake's maps may take together, RGBA8 with mips: a ceiling
 * the file budget keeps well below today, as a viewer loads both bakes.
 */
export const BAKE_GPU_BUDGET_BYTES = 64 * 1024 * 1024
/**
 * Encoded bytes one bake's maps (occlusion's, or the lights') should add to
 * the published file, about. A PNG's size is known only once encoded, so it
 * is held as texels at `ENCODED_BYTES_PER_TEXEL`: the densest map on the
 * F40, occlusion on its paint at 1024, encoded at 0.59 bytes a texel, its
 * light map at 0.33. 3 MB leaves room for one `MAX_SHEET_SIZE` map.
 */
export const BAKE_FILE_BUDGET_BYTES = 3 * 1024 * 1024
const ENCODED_BYTES_PER_TEXEL = 0.6
/** The texels one bake may draw: its tighter budget. */
export const BAKE_TEXEL_BUDGET = Math.min(
	BAKE_GPU_BUDGET_BYTES / ((4 * 4) / 3),
	BAKE_FILE_BUDGET_BYTES / ENCODED_BYTES_PER_TEXEL
)
/** Share of its texels a surface keeps when nothing outside can see it. */
const HIDDEN_WEIGHT = 0.1
/** Points and directions a map's visibility is judged by. */
const VISIBILITY_POINTS = 128
const VISIBILITY_DIRECTIONS = 32

/** What a map's size is judged by. */
export interface SheetSurface {
	/** World area of the triangles the map holds. */
	worldArea: number
	/** Their area in the map's UV square, at most 1 where islands overlap. */
	uvArea: number
	/** Share of rays leaving its surface that escape the model, 0 to 1. */
	visibility: number
}

/** The triangles one map holds: world positions, UVs, and their indices. */
export interface SheetTriangles {
	positions: ArrayLike<number>
	uvs: ArrayLike<number>
	indices: ArrayLike<number>
}

/**
 * The surface of a map's triangles, and how much of it is seen: rays from
 * points spread over it by area, over the hemisphere each faces, that
 * `blocked` says hit nothing. `blocked` is given a point already lifted off
 * its surface. Deterministic, so the same model is always sized the same.
 */
export function sheetSurface(
	triangles: readonly SheetTriangles[],
	blocked: (origin: Vec3, direction: Vec3) => boolean,
	lift: number
): SheetSurface {
	// The triangles with any area, as their part, first index and area.
	const parts: number[] = []
	const starts: number[] = []
	const areas: number[] = []
	let worldArea = 0
	let uvArea = 0
	triangles.forEach((part, p) => {
		for (let at = 0; at + 2 < part.indices.length; at += 3) {
			const [a, b, c] = corners(part.positions, part.indices, at, 3)
			const area = triangleArea(a, b, c)
			if (area === 0) continue
			const [ua, ub, uc] = corners(part.uvs, part.indices, at, 2)
			uvArea += triangleArea(ua, ub, uc)
			worldArea += area
			parts.push(p)
			starts.push(at)
			areas.push(area)
		}
	})
	if (worldArea === 0) return { worldArea: 0, uvArea, visibility: 0 }

	let escaped = 0
	let cast = 0
	let cumulative = 0
	let next = 0
	for (let t = 0; t < areas.length; t++) {
		const part = triangles[parts[t]]
		const at = starts[t]
		cumulative += areas[t]
		// Points fall on triangles by area: the (k + 0.5)/N quantiles.
		while (
			next < VISIBILITY_POINTS &&
			((next + 0.5) / VISIBILITY_POINTS) * worldArea <= cumulative
		) {
			const [a, b, c] = corners(part.positions, part.indices, at, 3)
			const normal = normalize(cross(sub(b, a), sub(c, a)))
			const point = add(scale(add(add(a, b), c), 1 / 3), scale(normal, lift))
			for (const direction of DIRECTIONS) {
				// A double-sided view of thin parts: either face may be the seen one.
				const facing = dot(direction, normal) >= 0 ? 1 : -1
				const origin = facing > 0 ? point : add(point, scale(normal, -2 * lift))
				cast++
				if (!blocked(origin, direction)) escaped++
			}
			next++
		}
	}
	return {
		worldArea,
		uvArea: Math.min(uvArea, 1),
		visibility: cast === 0 ? 0 : escaped / cast
	}
}

/**
 * A map's side: `density` texels along the scene's diagonal, over as much of
 * its surface as is seen (half the rays escaping counts as fully seen, an
 * open face), spread over the share of the map its UVs cover. A power of two
 * between `MIN_SHEET_SIZE` and `MAX_SHEET_SIZE`.
 */
export function sheetSide(
	{ worldArea, uvArea, visibility }: SheetSurface,
	density: number,
	diagonal: number
): number {
	if (worldArea <= 0 || uvArea <= 0 || diagonal <= 0) return MIN_SHEET_SIZE
	const weight = Math.min(1, Math.max(HIDDEN_WEIGHT, visibility * 2))
	const side = (density / diagonal) * Math.sqrt((worldArea * weight) / uvArea)
	const power = 2 ** Math.round(Math.log2(Math.max(side, 1)))
	return Math.min(MAX_SHEET_SIZE, Math.max(MIN_SHEET_SIZE, power))
}

/**
 * The sides, the largest halved first, until together they draw at most
 * `budget` texels or every one is at the smallest.
 */
export function withinBudget(
	sides: readonly number[],
	budget = BAKE_TEXEL_BUDGET
): number[] {
	const fitted = [...sides]
	const total = () => fitted.reduce((sum, side) => sum + side * side, 0)
	while (total() > budget) {
		const largest = fitted.indexOf(Math.max(...fitted))
		if (fitted[largest] <= MIN_SHEET_SIZE) break
		fitted[largest] /= 2
	}
	return fitted
}

type Vec3 = [number, number, number]

/** Directions spread evenly over the sphere: a Fibonacci lattice. */
const DIRECTIONS: Vec3[] = Array.from(
	{ length: VISIBILITY_DIRECTIONS },
	(_, i) => {
		const y = 1 - ((i + 0.5) / VISIBILITY_DIRECTIONS) * 2
		const radius = Math.sqrt(1 - y * y)
		const theta = i * Math.PI * (3 - Math.sqrt(5))
		return [Math.cos(theta) * radius, y, Math.sin(theta) * radius]
	}
)

function corners(
	values: ArrayLike<number>,
	indices: ArrayLike<number>,
	at: number,
	size: 2 | 3
): [Vec3, Vec3, Vec3] {
	const read = (i: number): Vec3 => {
		const v = indices[at + i] * size
		return [values[v], values[v + 1], size === 3 ? values[v + 2] : 0]
	}
	return [read(0), read(1), read(2)]
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
]
const normalize = (a: Vec3): Vec3 => {
	const length = Math.hypot(...a)
	return length === 0 ? [0, 0, 1] : scale(a, 1 / length)
}
const triangleArea = (a: Vec3, b: Vec3, c: Vec3) =>
	Math.hypot(...cross(sub(b, a), sub(c, a))) / 2
