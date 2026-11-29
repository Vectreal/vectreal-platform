/**
 * Where a local light lands when the author clicks the model, and what a new
 * one starts as.
 *
 * Its points are in the space hotspots use (world space after the viewer's
 * centering and normalization), so the hit a hotspot placement reads is the
 * one a light reads too. A light needs the surface's facing as well, to stand
 * off it rather than inside it.
 */

import { MAX_LOCAL_LIGHTS, resolveLighting } from '@vctrl/core'
import { Box3, Matrix3, Matrix4, Vector3 } from 'three'

import type {
	LightingSettings,
	SceneLocalLight,
	SceneLocalLightType
} from '@vctrl/core'
import type { InstancedMesh, Intersection, Object3D } from 'three'

type Point = [number, number, number]

/** A click on the model: where it landed and which way the surface faces. */
export interface SurfaceHit {
	point: Point
	/** Unit length, in world space, toward the side the click came from. */
	normal: Point
}

/*
  How far off the surface each type stands, and how far it reaches, in shares
  of the model's bounding radius. A Glow sits close, like a bulb in a lamp or
  a cabin light; a Spot stands back and aims at the point clicked, so its cone
  covers the area around it.
*/
const PLACEMENT = {
	glow: { offset: 0.15, reach: 1 },
	spot: { offset: 0.5, reach: 1.5 }
} as const

/*
  Strength a new light starts with. Brightness 1 lights a surface half the
  reach away as much as the whole environment does, so a Glow right by the
  surface at 1 would wash it out.
*/
const START_INTENSITY: Record<SceneLocalLightType, number> = {
	glow: 0.3,
	spot: 0.5
}

/**
 * The surface a ray along `direction` hit, facing back toward the ray, or
 * `null` when the hit has no face (a point or line primitive).
 */
export function surfaceHitOf(
	hit: Intersection,
	direction: Vector3
): SurfaceHit | null {
	if (!hit.face) return null
	// The normal matrix, not the world matrix: a glTF node scaled unevenly
	// would tilt a normal moved like a direction. An instance carries its own
	// transform under the mesh's.
	const world = hit.object.matrixWorld.clone()
	const instanced = hit.object as InstancedMesh
	if (instanced.isInstancedMesh && hit.instanceId !== undefined) {
		const instance = new Matrix4()
		instanced.getMatrixAt(hit.instanceId, instance)
		world.multiply(instance)
	}
	const normal = hit.face.normal
		.clone()
		.applyMatrix3(new Matrix3().getNormalMatrix(world))
		.normalize()
	// Inside a car the click lands on a back face, whose normal points away
	// from the author: the light belongs on the side they clicked from.
	if (normal.dot(direction) > 0) normal.negate()
	return {
		point: [hit.point.x, hit.point.y, hit.point.z],
		normal: [normal.x, normal.y, normal.z]
	}
}

/** The model's bounding radius in world space, as the viewer draws it. */
export function modelRadiusOf(model: Object3D): number {
	return new Box3().setFromObject(model).getSize(new Vector3()).length() / 2
}

const offsetAlong = (point: Point, normal: Point, distance: number): Point => [
	point[0] + normal[0] * distance,
	point[1] + normal[1] * distance,
	point[2] + normal[2] * distance
]

/** Where a light of `type` stands for a click on `hit`, and how far it reaches. */
export function placementFor(
	type: SceneLocalLightType,
	hit: SurfaceHit,
	radius: number
): Pick<SceneLocalLight, 'position' | 'target' | 'reach'> {
	const { offset, reach } = PLACEMENT[type]
	return {
		position: offsetAlong(hit.point, hit.normal, offset * radius),
		reach: reach * radius,
		...(type === 'spot' ? { target: hit.point } : {})
	}
}

const TYPE_LABELS: Record<SceneLocalLightType, string> = {
	glow: 'Glow',
	spot: 'Spot'
}

/** "Glow 2": the type and the lowest number no light of the scene uses yet. */
export function nextLocalLightName(
	type: SceneLocalLightType,
	existing: ReadonlyArray<Pick<SceneLocalLight, 'name'>>
): string {
	const taken = new Set(existing.map((light) => light.name))
	let n = 1
	while (taken.has(`${TYPE_LABELS[type]} ${n}`)) n++
	return `${TYPE_LABELS[type]} ${n}`
}

/** A new light of `type` placed for a click on `hit`. */
export function newLocalLight(
	type: SceneLocalLightType,
	hit: SurfaceHit,
	radius: number,
	existing: ReadonlyArray<Pick<SceneLocalLight, 'name'>>,
	id: string
): SceneLocalLight {
	return {
		id,
		name: nextLocalLightName(type, existing),
		type,
		...placementFor(type, hit, radius),
		intensity: START_INTENSITY[type]
	}
}

/** What a click on the model does for the local lights. */
export type LocalLightPlacementRequest =
	| { kind: 'add'; type: SceneLocalLightType; id: string }
	| { kind: 'move' | 'aim'; id: string }

/** A click on the model caught for `request`, to be applied by the panel. */
export interface LocalLightPick {
	request: LocalLightPlacementRequest
	hit: SurfaceHit
	/** The model's bounding radius when it was clicked. */
	radius: number
}

/**
 * The lighting after a click on `hit` carried out `request`: a new light
 * placed there, a light moved there (a Spot aims at the point it was moved
 * to, as a new one does), or a Spot aimed at it. A light that is gone, or an
 * add past {@link MAX_LOCAL_LIGHTS}, leaves the lighting as it was.
 */
export function withLocalLightPlaced(
	lighting: LightingSettings,
	request: LocalLightPlacementRequest,
	hit: SurfaceHit,
	radius: number
): LightingSettings {
	const lights = lighting.localLights ?? []
	if (request.kind === 'add') {
		if (lights.length >= MAX_LOCAL_LIGHTS) return lighting
		return {
			...lighting,
			localLights: [
				...lights,
				newLocalLight(request.type, hit, radius, lights, request.id)
			]
		}
	}
	if (!lights.some((light) => light.id === request.id)) return lighting
	return {
		...lighting,
		localLights: lights.map((light) => {
			if (light.id !== request.id) return light
			if (request.kind === 'aim') return { ...light, target: hit.point }
			const { position, target } = placementFor(light.type, hit, radius)
			return { ...light, position, ...(target ? { target } : {}) }
		})
	}
}

/**
 * The local lights moved to follow a change in the model's normalization
 * scale, as `reanchorSceneForScale` moves hotspots and cameras: their points
 * live in the same space, so the same multiply holds (see there for why the
 * centering offset cancels). Reach is a distance in that space and scales
 * with them, so a light lights the same part of the model.
 *
 * Returned by identity when nothing moves, so an unrelated write does not
 * mark the scene dirty.
 */
export function reanchorLocalLightsForScale(
	lighting: LightingSettings,
	previousScale: number,
	nextScale: number
): LightingSettings {
	const lights = lighting.localLights
	if (
		!lights?.length ||
		!Number.isFinite(previousScale) ||
		!Number.isFinite(nextScale) ||
		previousScale <= 0 ||
		nextScale <= 0 ||
		nextScale === previousScale
	) {
		return lighting
	}
	const ratio = nextScale / previousScale
	const scale = ([x, y, z]: Point): Point => [x * ratio, y * ratio, z * ratio]
	// A light saved without a reach draws the default, which is in scene
	// units like the rest and has to scale with them.
	const reachOf = new Map(
		resolveLighting({ lighting }).localLights.map((light) => [
			light.id,
			light.reach
		])
	)
	return {
		...lighting,
		localLights: lights.map((light) => ({
			...light,
			position: scale(light.position),
			...(light.target ? { target: scale(light.target) } : {}),
			reach: (light.reach ?? reachOf.get(light.id) ?? 0) * ratio
		}))
	}
}
