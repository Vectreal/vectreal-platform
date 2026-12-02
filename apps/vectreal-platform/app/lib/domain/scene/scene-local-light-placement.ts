/**
 * Where a local light stands: a new one on the light balloon around the
 * model, one moved by a click on the model, and its place read as the
 * balloon's knob reads it (turn, height and distance from the model's center).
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
  How far off the surface each type stands when moved to a point, in shares
  of the model's bounding radius. A Glow sits close, like a bulb in a lamp or
  a cabin light; a Spot stands back and aims at the point clicked, so its cone
  covers the area around it.
*/
const POINT_OFFSET: Record<SceneLocalLightType, number> = {
	glow: 0.15,
	spot: 0.5
}

/*
  How far a new light reaches, in shares of the model's bounding radius: from
  the balloon, past the model's center to its far side, so it lights the near
  half of the model and fades out across it.
*/
const START_REACH: Record<SceneLocalLightType, number> = {
	glow: 1.5,
	spot: 2
}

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

/** The model's bounds center and radius: the light balloon's, in the scene. */
export interface ModelBounds {
	center: Point
	radius: number
}

export function modelBoundsOf(model: Object3D): ModelBounds {
	const box = new Box3().setFromObject(model)
	const center = box.getCenter(new Vector3())
	return {
		center: [center.x, center.y, center.z],
		radius: box.getSize(new Vector3()).length() / 2 || 1
	}
}

/**
 * A local light's place as the balloon's knob reads it: its turn (0 in front,
 * +Z, and 90 to the right, +X, as studio lights count it) and height in
 * degrees, and its distance from the model's center in model radii.
 */
export interface LocalLightPlace {
	azimuth: number
	elevation: number
	distance: number
}

/** The distances a local light keeps to, in model radii, as its Distance grip does. */
export const LOCAL_LIGHT_DISTANCE = { min: 0.15, max: 4 } as const

/** On the balloon, where a new light and Where's "Around the model" put it. */
export const AROUND_DISTANCE = 1

/** Where Where's "Inside the model" puts a light. */
export const INSIDE_DISTANCE = 0.3

/*
  How far under the balloon a light must be to count as inside it: a light
  put on the balloon reads back a hair short of it, as 0.9999999999999999.
*/
const ON_BALLOON_TOLERANCE = 1e-6

/** Whether a light at `place` is inside the balloon, so inside the model. */
export const isInside = (place: LocalLightPlace) =>
	place.distance < AROUND_DISTANCE - ON_BALLOON_TOLERANCE

const DEGREES = 180 / Math.PI

export function placeOf(position: Point, bounds: ModelBounds): LocalLightPlace {
	const [cx, cy, cz] = bounds.center
	const x = position[0] - cx
	const y = position[1] - cy
	const z = position[2] - cz
	const length = Math.hypot(x, y, z)
	if (length === 0) return { azimuth: 0, elevation: 90, distance: 0 }
	return {
		azimuth: Math.atan2(x, z) * DEGREES,
		elevation: Math.asin(y / length) * DEGREES,
		distance: length / bounds.radius
	}
}

export function positionAt(place: LocalLightPlace, bounds: ModelBounds): Point {
	const azimuth = place.azimuth / DEGREES
	const elevation = place.elevation / DEGREES
	const length = place.distance * bounds.radius
	const level = Math.cos(elevation) * length
	return [
		bounds.center[0] + Math.sin(azimuth) * level,
		bounds.center[1] + Math.sin(elevation) * length,
		bounds.center[2] + Math.cos(azimuth) * level
	]
}

/*
  Where new lights go on the balloon: in front and to the right, then round
  the model a quarter turn at a time, at the first of these turns no light
  of the scene stands at.
*/
const START_TURNS = [45, -45, 135, -135] as const
const START_HEIGHT = 35

/** How close in turn two lights count as at one place. */
const SAME_TURN_DEGREES = 10

const turnApart = (a: number, b: number) =>
	Math.abs(((((a - b) % 360) + 540) % 360) - 180)

function startTurn(
	lights: ReadonlyArray<Pick<SceneLocalLight, 'position'>>,
	bounds: ModelBounds
): number {
	const taken = lights.map((light) => placeOf(light.position, bounds).azimuth)
	return (
		START_TURNS.find((turn) =>
			taken.every((other) => turnApart(turn, other) >= SAME_TURN_DEGREES)
		) ?? START_TURNS[lights.length % START_TURNS.length]
	)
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
): Pick<SceneLocalLight, 'position' | 'target'> {
	return {
		position: offsetAlong(hit.point, hit.normal, POINT_OFFSET[type] * radius),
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

/**
 * The lighting with a new light of `type` on the balloon around the model,
 * a Spot aimed at its center, or as it was at {@link MAX_LOCAL_LIGHTS}.
 */
export function withLocalLightAdded(
	lighting: LightingSettings,
	type: SceneLocalLightType,
	bounds: ModelBounds,
	id: string
): LightingSettings {
	const lights = lighting.localLights ?? []
	if (lights.length >= MAX_LOCAL_LIGHTS) return lighting
	const light: SceneLocalLight = {
		id,
		name: nextLocalLightName(type, lights),
		type,
		position: positionAt(
			{
				azimuth: startTurn(lights, bounds),
				elevation: START_HEIGHT,
				distance: AROUND_DISTANCE
			},
			bounds
		),
		...(type === 'spot' ? { target: bounds.center } : {}),
		reach: START_REACH[type] * bounds.radius,
		intensity: START_INTENSITY[type]
	}
	return { ...lighting, localLights: [...lights, light] }
}

/** What a click on the model does for a local light: move or aim it. */
export interface LocalLightPlacementRequest {
	kind: 'move' | 'aim'
	id: string
}

/** A click on the model caught for `request`, to be applied by the panel. */
export interface LocalLightPick {
	request: LocalLightPlacementRequest
	hit: SurfaceHit
	/** The model's bounding radius when it was clicked. */
	radius: number
}

/**
 * The lighting after a click on `hit` carried out `request`: a light moved
 * there (a Spot aims at the point it was moved to), or a Spot aimed at it. A
 * light that is gone leaves the lighting as it was.
 */
export function withLocalLightPlaced(
	lighting: LightingSettings,
	request: LocalLightPlacementRequest,
	hit: SurfaceHit,
	radius: number
): LightingSettings {
	const lights = lighting.localLights ?? []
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
 * The lighting turned to `rotation`: the environment, which turns every
 * studio light with it, and each Glow or Spot around the model with them,
 * about the vertical axis through the model's center, its aim too. A light
 * inside the model stays where it is: it belongs to the product, not to the
 * studio. Without `bounds` (no model yet) only the environment turns.
 */
export function withTurn(
	lighting: LightingSettings,
	rotation: number,
	bounds: ModelBounds | null
): LightingSettings {
	const turned = {
		...lighting,
		environment: { ...lighting.environment, rotation }
	}
	const lights = lighting.localLights
	if (!bounds || !lights?.length) return turned
	const by =
		(rotation - resolveLighting({ lighting }).environment.rotation) / DEGREES
	if (by === 0) return turned
	const cos = Math.cos(by)
	const sin = Math.sin(by)
	const [cx, , cz] = bounds.center
	// Turn 0 is +Z and 90 is +X, so turning by `by` takes (x, z) to
	// (x cos + z sin, z cos - x sin) about the center.
	const turn = ([x, y, z]: Point): Point => {
		const dx = x - cx
		const dz = z - cz
		return [cx + dx * cos + dz * sin, y, cz + dz * cos - dx * sin]
	}
	return {
		...turned,
		localLights: lights.map((light) =>
			isInside(placeOf(light.position, bounds))
				? light
				: {
						...light,
						position: turn(light.position),
						...(light.target ? { target: turn(light.target) } : {})
					}
		)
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
