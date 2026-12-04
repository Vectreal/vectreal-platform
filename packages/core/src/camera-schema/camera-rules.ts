/**
 * The camera rules a reader needs, with no dependency at all, so the viewer
 * and every other bundle that reads a stored camera carries them for free.
 * The zod schema in `./index.ts` builds the write contract on these same
 * rules; only the platform and the SDK, which validate writes, load zod.
 */
import { isFramingAspect } from '../scene-camera/viewport-framing'

import type { CameraNarrowScreens } from '../types'

/**
 * Scene cameras are the ones a viewer can open on and switch between. Entries
 * with another `kind` (a hotspot's close-up) are reached through their marker.
 * A missing `kind` predates the field and means "scene".
 */
export const isSceneCamera = (camera: { kind?: string }): boolean =>
	!camera.kind || camera.kind === 'scene'

/**
 * A perspective lens's vertical field of view is in degrees, inside the open
 * range (0, 180). Outside it the projection is degenerate or inverted, and the
 * viewer draws nothing usable.
 */
export const CAMERA_FOV_MIN = 0
export const CAMERA_FOV_MAX = 180

/** Whether `value` is a field of view the viewer can set on its lens. */
export const isCameraFov = (value: unknown): value is number =>
	typeof value === 'number' &&
	Number.isFinite(value) &&
	value > CAMERA_FOV_MIN &&
	value < CAMERA_FOV_MAX

/** The camera fields that hold a vector. `lookAt` is the legacy `target`. */
export const CAMERA_VECTOR_FIELDS = [
	'position',
	'target',
	'rotation',
	'lookAt'
] as const

export const CAMERA_TRANSITION_TYPES = [
	'linear',
	'object_avoidance',
	'none'
] as const
export const CAMERA_TRANSITION_EASINGS = [
	'linear',
	'ease_in',
	'ease_out',
	'ease_in_out'
] as const

/** What a camera may do on a narrower viewport (`CameraNarrowScreens`). */
export const CAMERA_NARROW_SCREENS = [
	'move-back',
	'widen',
	'keep'
] as const satisfies readonly CameraNarrowScreens[]

/** Whether `value` is a `narrowScreens` choice the viewer knows. */
export const isCameraNarrowScreens = (
	value: unknown
): value is CameraNarrowScreens =>
	(CAMERA_NARROW_SCREENS as readonly unknown[]).includes(value)

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value)

const isOptional = (value: unknown, rule: (value: unknown) => boolean) =>
	value === undefined || rule(value)

/**
 * Whether `value` is a transition the viewer can play: `cameraTransitionSchema`
 * as a predicate, for readers that carry no zod. `camera-schema.spec.ts` holds
 * the two to the same answers.
 */
export function isCameraTransition(value: unknown): boolean {
	if (!isRecord(value)) return false
	if (
		!(CAMERA_TRANSITION_TYPES as readonly unknown[]).includes(value['type'])
	) {
		return false
	}
	if (!isOptional(value['duration'], (d) => isFiniteNumber(d) && d >= 0)) {
		return false
	}
	if (
		!isOptional(value['easing'], (e) =>
			(CAMERA_TRANSITION_EASINGS as readonly unknown[]).includes(e)
		)
	) {
		return false
	}
	// Only the type that uses them reads its avoidance settings.
	if (
		value['type'] !== 'object_avoidance' ||
		value['objectAvoidance'] === undefined
	) {
		return true
	}
	const avoidance = value['objectAvoidance']
	return (
		isRecord(avoidance) &&
		isOptional(avoidance['clearance'], isFiniteNumber) &&
		isOptional(avoidance['arcHeight'], isFiniteNumber) &&
		isOptional(avoidance['tension'], isFiniteNumber) &&
		isOptional(avoidance['samples'], (n) => isFiniteNumber(n) && n >= 2)
	)
}

/** Tilt is an elevation: level is 0, straight down 90, straight up -90. */
export const CAMERA_TILT_MIN = -90
export const CAMERA_TILT_MAX = 90
/** Orbit turns at most half way round to each side; past that is all round. */
export const CAMERA_ORBIT_MAX = 180

const isZoomFactor = (value: unknown) => isFiniteNumber(value) && value >= 1
const isTilt = (value: unknown) =>
	isFiniteNumber(value) && value >= CAMERA_TILT_MIN && value <= CAMERA_TILT_MAX
const isOrbitTurn = (value: unknown) =>
	isFiniteNumber(value) && value >= 0 && value <= CAMERA_ORBIT_MAX
const isBoolean = (value: unknown) => typeof value === 'boolean'
/** The write schema is strict here, so the read refuses what it refuses. */
const hasOnly = (value: Record<string, unknown>, keys: readonly string[]) =>
	Object.keys(value).every((key) => keys.includes(key))

/**
 * Whether `value` is a set of camera limits the viewer can apply:
 * `cameraConstraintsSchema` as a predicate, for readers that carry no zod.
 * `camera-schema.spec.ts` holds the two to the same answers.
 */
export function isCameraConstraints(value: unknown): boolean {
	if (!isRecord(value) || !hasOnly(value, ['zoom', 'pan', 'tilt', 'orbit'])) {
		return false
	}
	const { zoom, pan, tilt, orbit } = value
	if (
		zoom !== undefined &&
		!(
			isRecord(zoom) &&
			hasOnly(zoom, ['enabled', 'closer', 'farther']) &&
			isOptional(zoom['enabled'], (e) => typeof e === 'boolean') &&
			isOptional(zoom['closer'], isZoomFactor) &&
			isOptional(zoom['farther'], isZoomFactor)
		)
	) {
		return false
	}
	if (!isOptional(pan, (p) => typeof p === 'boolean')) return false
	if (
		tilt !== undefined &&
		!(
			isRecord(tilt) &&
			hasOnly(tilt, ['lowest', 'highest']) &&
			isOptional(tilt['lowest'], isTilt) &&
			isOptional(tilt['highest'], isTilt) &&
			!(
				isFiniteNumber(tilt['lowest']) &&
				isFiniteNumber(tilt['highest']) &&
				tilt['lowest'] > tilt['highest']
			)
		)
	) {
		return false
	}
	return (
		orbit === undefined ||
		(isRecord(orbit) &&
			hasOnly(orbit, ['left', 'right']) &&
			isOrbitTurn(orbit['left']) &&
			isOrbitTurn(orbit['right']))
	)
}

/** One stored value a read repaired, for whoever logs it. */
export interface CameraRepair {
	/** Absent for a field of the settings rather than of one camera. */
	cameraIndex?: number
	field: string
}

/**
 * What a read checks, field by field: only the numbers the viewer would
 * otherwise draw wrong. Everything else is carried exactly as stored. A
 * vector in particular is never touched: the viewer's reader already falls
 * back for one it cannot read, while the camera's other readers (the opening
 * pose, a hotspot camera's aim) treat any stored vector as "this camera has a
 * pose", so dropping one would change where the camera points.
 */
const READ_RULES: Record<string, (value: unknown) => boolean> = {
	fov: isCameraFov,
	framingAspect: isFramingAspect,
	// The legacy per-camera transition: nothing plays it since
	// `sceneTransition` replaced it, and no save checked it before the write
	// schema, so a stored one can fail that schema. Dropping it costs the
	// viewer nothing and lets the scene's next save through.
	transition: isCameraTransition,
	// Limits the viewer cannot apply: the camera falls back to the scene-wide
	// controls, as it did before it had limits of its own.
	constraints: isCameraConstraints,
	// Anything but a boolean: the camera falls back to the scene-wide choice.
	autoRotate: isBoolean,
	focusOnDoubleClick: isBoolean,
	// An unknown choice: the camera falls back to automatic.
	narrowScreens: isCameraNarrowScreens,
	// Anything but a boolean: automatic.
	keepOutside: isBoolean
}

/**
 * A stored camera with each value the viewer cannot use dropped, so it falls
 * back to its default for that field rather than drawing garbage. Never
 * refuses and never reshapes what it keeps: a published scene keeps opening
 * whatever an older save wrote.
 */
export function repairCameraEntry<Entry extends Record<string, unknown>>(
	entry: Entry,
	cameraIndex: number
): { entry: Entry; repairs: CameraRepair[] } {
	const repairs: CameraRepair[] = []
	for (const [field, readable] of Object.entries(READ_RULES)) {
		if (entry[field] !== undefined && !readable(entry[field])) {
			repairs.push({ cameraIndex, field })
		}
	}
	if (repairs.length === 0) return { entry, repairs }

	const repaired: Record<string, unknown> = { ...entry }
	for (const { field } of repairs) delete repaired[field]
	return { entry: repaired as Entry, repairs }
}
