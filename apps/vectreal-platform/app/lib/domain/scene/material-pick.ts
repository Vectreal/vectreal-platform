import type { MaterialDescription } from '@vctrl/core/material-overrides'
import type { Material, Object3D, Ray, Raycaster } from 'three'

/**
 * The source materials the shown model's materials can be traced back to:
 * by name, for a name no other source material has. The shown model is the
 * source optimized, which keeps names but may merge, reorder or drop
 * materials, so a name is all that links them, and only when it is unique.
 */
export function uniquelyNamed(
	sources: readonly MaterialDescription[]
): Map<string, number> {
	const count = new Map<string, number>()
	for (const { name } of sources) count.set(name, (count.get(name) ?? 0) + 1)
	const places = new Map<string, number>()
	sources.forEach(({ name }, place) => {
		if (name && count.get(name) === 1) places.set(name, place)
	})
	return places
}

const isShown = (object: Object3D | null): boolean =>
	object === null || (object.visible && isShown(object.parent))

/**
 * The materials a ray crosses on the shown model, nearest first, each once:
 * for a mesh with several, the one its hit face is drawn with. Hidden parts
 * are passed through, as the author cannot see them.
 */
export function materialsUnderRay(
	raycaster: Raycaster,
	model: Object3D
): Material[] {
	const found: Material[] = []
	for (const hit of raycaster.intersectObject(model, true)) {
		if (!isShown(hit.object)) continue
		const material: unknown = Reflect.get(hit.object, 'material')
		const drawn = Array.isArray(material)
			? material[hit.face?.materialIndex ?? 0]
			: material
		if (isMaterial(drawn) && !found.includes(drawn)) found.push(drawn)
	}
	return found
}

/**
 * The material a hit's face is drawn with, as the list `pickedMaterial` reads:
 * empty for no hit. For the viewer's `nearestIntersection`, which finds only
 * the nearest hit, already passing what is not drawn.
 */
export function hitMaterials(
	hit: { object: Object3D; materialIndex: number } | null
): Material[] {
	if (!hit) return []
	const material: unknown = Reflect.get(hit.object, 'material')
	const drawn = Array.isArray(material) ? material[hit.materialIndex] : material
	return isMaterial(drawn) ? [drawn] : []
}

const isMaterial = (value: unknown): value is Material =>
	typeof value === 'object' &&
	value !== null &&
	Reflect.get(value, 'isMaterial') === true

/**
 * Whether two clicks were made at the same place: rays a few pixels apart at
 * most (about 3e-3 rad at a common field of view and canvas size), from a
 * camera that has at most settled a little since.
 */
export const sameRay = (a: Ray, b: Ray) =>
	a.direction.angleTo(b.direction) < 3e-3 &&
	a.origin.distanceTo(b.origin) < 1e-3 * Math.max(1, a.origin.length())

/**
 * The source material a click picks: the nearest under it; clicked again at
 * the same place, the next one behind the current pick that can be traced,
 * so a part under another can be reached. Null when the nearest cannot be
 * traced to one source material: answering with a part hidden behind it
 * would point at something the author cannot see.
 */
export function pickedMaterial({
	underRay,
	sources,
	current,
	again
}: {
	underRay: readonly Material[]
	sources: readonly MaterialDescription[]
	current: number | null
	/** The click was made where the last one was. */
	again: boolean
}): number | null {
	const named = uniquelyNamed(sources)
	if (underRay.length === 0 || !named.has(underRay[0].name)) return null
	const places = [
		...new Set(
			underRay.flatMap(({ name }) => {
				const place = named.get(name)
				return place === undefined ? [] : [place]
			})
		)
	]
	if (places.length === 0) return null
	const at = current === null ? -1 : places.indexOf(current)
	return again && at >= 0 ? places[(at + 1) % places.length] : places[0]
}
