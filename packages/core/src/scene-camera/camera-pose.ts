import { Euler, Vector3, type Box3, type Vector3Tuple } from 'three'

import {
	isCameraFov,
	isCameraNarrowScreens
} from '../camera-schema/camera-rules'
import {
	DEFAULT_CAMERA,
	DEFAULT_CAMERA_FOV,
	isSceneCamera
} from './camera-settings'
import { withOpeningPose } from './opening-pose'
import {
	fittedFov,
	framingScale,
	isInteriorPosition,
	MAX_WIDENED_FOV,
	resolveFramingAspect,
	scaleOrbitOffset,
	widenedFov
} from './viewport-framing'

import type { CameraConfig, CameraNarrowScreens, CameraProps } from '../types'
import type { OpeningPose } from './opening-pose'
import type { ViewportFraming } from './viewport-framing'

/**
 * Where a stored camera puts the view.
 *
 * A stored camera may say less than a full pose: a position without a target,
 * a rotation without a position, or nothing but a field of view. The missing
 * parts are completed from the live camera, so a partial camera means "move
 * only what I say". Pure, so the viewer flies to it, a capture renders from it
 * and anything without a canvas can ask where a camera stands.
 */

/** The live camera a partial stored camera is completed from. */
export interface LiveCameraState {
	position: Vector3
	/** The orbit target the live camera looks at. */
	target: Vector3
	/**
	 * The viewport's width over its height (for a capture, its output's). With
	 * it, a stored position is fitted to the viewport (`framingScale`); without
	 * it, the pose is returned as stored.
	 */
	viewportAspect?: number
	/**
	 * The model's bounds in world space. A camera stored inside them (an
	 * interior shot, `isInteriorPosition`) is fitted by widening its lens
	 * rather than by backing off; without them every camera backs off.
	 */
	modelBounds?: Box3
}

export interface ResolvedCameraPose {
	/** The camera the pose belongs to, after the fallbacks below. */
	cameraId: string
	position: Vector3
	rotation: Euler
	target: Vector3
	fov: number
	/**
	 * The fit `position` carries. Null when the camera stores no position, so
	 * its position is the live camera's and carries whatever fit is in view.
	 */
	framing: ViewportFraming | null
}

function hasSerializableVector3(value: unknown): boolean {
	return (
		(Array.isArray(value) && value.length >= 3) ||
		value instanceof Vector3 ||
		(typeof value === 'object' &&
			value !== null &&
			'x' in value &&
			'y' in value &&
			'z' in value)
	)
}

function toVector3(value: unknown, fallback = new Vector3(0, 0, 0)): Vector3 {
	if (Array.isArray(value) && value.length >= 3) {
		const [x, y, z] = value as Vector3Tuple
		return new Vector3(Number(x) || 0, Number(y) || 0, Number(z) || 0)
	}

	if (
		typeof value === 'object' &&
		value !== null &&
		'x' in value &&
		'y' in value &&
		'z' in value
	) {
		const vectorLike = value as { x: unknown; y: unknown; z: unknown }
		return new Vector3(
			Number(vectorLike.x) || 0,
			Number(vectorLike.y) || 0,
			Number(vectorLike.z) || 0
		)
	}

	if (value instanceof Vector3) {
		return value.clone()
	}

	return fallback.clone()
}

function toEuler(value: unknown): Euler {
	if (Array.isArray(value) && value.length >= 3) {
		const [x, y, z] = value as Vector3Tuple
		return new Euler(Number(x) || 0, Number(y) || 0, Number(z) || 0)
	}

	if (
		typeof value === 'object' &&
		value !== null &&
		'x' in value &&
		'y' in value &&
		'z' in value
	) {
		const eulerLike = value as { x: unknown; y: unknown; z: unknown }
		return new Euler(
			Number(eulerLike.x) || 0,
			Number(eulerLike.y) || 0,
			Number(eulerLike.z) || 0
		)
	}

	if (value instanceof Euler) {
		return value.clone()
	}

	if (value instanceof Vector3) {
		return new Euler(value.x, value.y, value.z)
	}

	return new Euler(0, 0, 0)
}

/**
 * The camera `cameraId` resolves to: the one asked for, else the scene's
 * initial camera, else its first scene camera, else its first camera.
 * Undefined only for a scene with no cameras. The camera layer stands at it,
 * so anything asking which camera is in view before the first view is framed
 * asks this.
 */
export function selectCamera(
	cameras: CameraProps['cameras'],
	cameraId: string | undefined
): CameraConfig | undefined {
	const sceneCameras = cameras?.filter(isSceneCamera)
	return (
		cameras?.find((camera) => camera.cameraId === cameraId) ??
		cameras?.find((camera) => camera.initial) ??
		(sceneCameras && sceneCameras.length > 0 ? sceneCameras[0] : undefined) ??
		cameras?.[0]
	)
}

/**
 * What a stored camera does on a narrower viewport: its own `narrowScreens`,
 * or automatically `widen` inside the model (`isInteriorPosition` on its
 * stored position) and `move-back` anywhere else, or without the model's
 * bounds.
 */
export function narrowScreensOf(
	camera: CameraConfig,
	position: Vector3,
	modelBounds: Box3 | undefined
): CameraNarrowScreens {
	if (isCameraNarrowScreens(camera.narrowScreens)) return camera.narrowScreens
	return modelBounds && isInteriorPosition(position, modelBounds)
		? 'widen'
		: 'move-back'
}

/**
 * Whether a visitor's moves stop at the model's outer box while `camera` is in
 * view: its own `keepOutside`, else on unless its saved position
 * (`storedPosition`) is inside `modelBounds` (`isInteriorPosition`). A camera
 * with no position of its own counts as outside.
 */
export function keepsOutside(
	camera: CameraConfig | undefined,
	storedPosition: Vector3 | null,
	modelBounds: Box3
): boolean {
	if (typeof camera?.keepOutside === 'boolean') return camera.keepOutside
	return !(storedPosition && isInteriorPosition(storedPosition, modelBounds))
}

/**
 * The pose `cameraId` resolves to.
 *
 * The camera is the one asked for, else the scene's initial camera, else its
 * first scene camera, else its first camera, else `DEFAULT_CAMERA`. A camera
 * with no pose of its own stands at `openingPose` when it is the one the scene
 * opened on (`withOpeningPose`).
 */
export function resolveCameraPose(
	cameras: CameraProps['cameras'],
	cameraId: string | undefined,
	live: LiveCameraState,
	openingPose: OpeningPose | null = null
): ResolvedCameraPose {
	const foundCamera = selectCamera(cameras, cameraId) ?? DEFAULT_CAMERA
	const selectedCamera = withOpeningPose(foundCamera, openingPose)

	// `lookAt` is the legacy name for `target`, still found in older scenes.
	const storedTarget: unknown =
		selectedCamera.target ?? (selectedCamera as { lookAt?: unknown }).lookAt
	const rawTargetLookAt = toVector3(storedTarget, live.target)
	const rawRotation = toEuler(selectedCamera.rotation)
	const hasPosition = hasSerializableVector3(selectedCamera.position)
	const hasTarget = hasSerializableVector3(storedTarget)
	const hasRotation = hasSerializableVector3(selectedCamera.rotation)
	const fallbackOrbitRadius = Math.max(live.position.distanceTo(live.target), 1)
	const forward = new Vector3(0, 0, -1).applyEuler(rawRotation).normalize()

	const position = hasPosition
		? toVector3(selectedCamera.position, live.position)
		: hasRotation
			? rawTargetLookAt
					.clone()
					.sub(forward.clone().multiplyScalar(fallbackOrbitRadius))
			: live.position.clone()

	const target = hasTarget
		? rawTargetLookAt
		: hasPosition && hasRotation
			? position
					.clone()
					.add(forward.clone().multiplyScalar(fallbackOrbitRadius))
			: rawTargetLookAt

	// Fitted last, about the target, so the camera only moves along its view.
	// A target derived from the rotation sits at the live distance, which
	// already carries the fit on screen, so that pose counts as framed at the
	// live aspect: fitting it again compounded the fit on every switch.
	const derivedTarget = hasPosition && !hasTarget && hasRotation
	const framing: ViewportFraming | null = hasPosition
		? {
				aspect:
					derivedTarget && live.viewportAspect !== undefined
						? live.viewportAspect
						: resolveFramingAspect(selectedCamera.framingAspect),
				scale: 1
			}
		: null
	// Every camera owns its lens: one it stores, else `DEFAULT_CAMERA_FOV`.
	// Falling back to the live lens instead showed whatever was on screen last
	// (another camera's, the editor's own, one widened for the viewport), so
	// the same camera opened with a different lens depending on the way there.
	const ownFov = isCameraFov(selectedCamera.fov)
		? selectedCamera.fov
		: DEFAULT_CAMERA_FOV
	let fov = ownFov
	if (framing) {
		const scale =
			live.viewportAspect === undefined
				? 1
				: framingScale(framing.aspect, live.viewportAspect)
		const narrow = narrowScreensOf(selectedCamera, position, live.modelBounds)
		if (isCameraNarrowScreens(selectedCamera.narrowScreens)) {
			framing.chosen = selectedCamera.narrowScreens
		}
		// Widening keeps the camera's place and widens its own lens.
		if (narrow === 'keep') {
			framing.fixed = true
		} else if (narrow === 'widen') {
			framing.lens = { fov: ownFov, scale }
			fov = fittedFov(framing.lens)
		} else {
			framing.scale = scale
			scaleOrbitOffset(position, target, scale)
		}
	}

	return {
		cameraId: selectedCamera.cameraId ?? 'default',
		position,
		rotation: rawRotation,
		target,
		fov,
		framing
	}
}

/** A view as a capture stores it (`CameraFraming.storedPose`). */
interface StoredView {
	position: Vector3Tuple
	target: Vector3Tuple
	fov: number
	framingAspect: number
	/** The viewport's width over its height at capture. */
	viewportAspect: number
	insideModel?: boolean
	narrowScreens?: CameraNarrowScreens
}

/** Closer than this, in degrees, a lens is at `MAX_WIDENED_FOV`. */
const LENS_EPSILON = 1e-6

/**
 * A captured view stored as framed at `framingAspect` instead of the aspect it
 * was taken at, so that `camera`, holding it, shows it exactly as captured on
 * the viewport it was taken on and keeps that framing everywhere else.
 *
 * For a view taken on a narrower viewport than the camera was framed for (the
 * Publisher's phone frame): stored as taken, the phone's framing became the
 * camera's, and a desktop then showed the phone's backed-off distance.
 *
 * Two steps. The pose shown at capture, from the view as `storedPose` wrote
 * it: as stored for a view the camera on screen chose its fit for (stored as
 * shown), by its lens inside the model, by distance outside. Then the fit
 * `resolveCameraPose` makes for `camera` at `framingAspect`, inverted, decided
 * as `camera` decides on screen (`narrowScreensOf`). A view the fit cannot give
 * back exactly is stored as taken: a lens shown at `MAX_WIDENED_FOV`, which no
 * longer says the lens it widened from, and, for a camera the automatic rule
 * decides, a position the distance fit would bring inside the model, which
 * then shows by its lens.
 */
export function reframedView<T extends StoredView>(
	view: T,
	camera: CameraConfig,
	framingAspect: number,
	modelBounds?: Box3
): T {
	const viewport = view.viewportAspect
	const taken = framingScale(view.framingAspect, viewport)
	const target = new Vector3(...view.target)
	const shown = new Vector3(...view.position)
	let shownFov = view.fov
	if (view.narrowScreens === undefined) {
		if (view.insideModel) shownFov = widenedFov(view.fov, taken)
		else scaleOrbitOffset(shown, target, taken)
	}

	const framed = framingScale(framingAspect, viewport)
	const narrow = narrowScreensOf(camera, shown, modelBounds)
	if (narrow === 'keep') {
		return {
			...view,
			position: shown.toArray(),
			fov: shownFov,
			framingAspect
		}
	}
	if (narrow === 'widen') {
		const fov =
			(2 * Math.atan(Math.tan((shownFov * Math.PI) / 360) / framed) * 180) /
			Math.PI
		// At the cap, the lens shown no longer says the one it widened from. A
		// view taken by its lens keeps its own; any other is stored as shown,
		// which a camera that widens shows exactly where it was taken.
		if (shownFov >= MAX_WIDENED_FOV - LENS_EPSILON) {
			return view.insideModel
				? view
				: {
						...view,
						position: shown.toArray(),
						fov: shownFov,
						framingAspect: viewport
					}
		}
		return { ...view, position: shown.toArray(), fov, framingAspect }
	}
	const position = scaleOrbitOffset(shown.clone(), target, 1 / framed)
	// Only for a camera the automatic rule decides: one that chose to move
	// back does so wherever it stands.
	if (
		!isCameraNarrowScreens(camera.narrowScreens) &&
		modelBounds &&
		isInteriorPosition(position, modelBounds)
	) {
		return view
	}
	return { ...view, position: position.toArray(), fov: shownFov, framingAspect }
}
