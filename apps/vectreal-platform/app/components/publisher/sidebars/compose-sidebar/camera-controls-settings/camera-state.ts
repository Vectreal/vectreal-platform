import { slugify } from '@shared/utils'
import { DEFAULT_SCENE_TRANSITION } from '@vctrl/core'
import {
	poseAtOrbitAnchor,
	reframedView,
	resolveFramingAspect,
	resolveHotspotCameraTargets
} from '@vctrl/core/scene-camera'
import { Vector3 } from 'three'

import {
	cameraElevation,
	cameraOrbit,
	withElevationInTilt
} from '../../../../../lib/domain/scene/camera-limits'
import { applyDefaultCameraFlag } from '../../../../../lib/domain/scene/scene-camera'
import { defaultCameraOptions } from './constants'

import type {
	CameraProps,
	CameraTransitionConfig,
	CameraTransitionEasing,
	CameraTransitionType
} from '@vctrl/core'
import type { HotspotDefinition } from '@vctrl/core'
import type { OrbitAnchor } from '@vctrl/core/scene-camera'
import type { SceneCameraSnapshot } from '@vctrl/viewer'
import type { Box3 } from 'three'

export type CameraEntry = NonNullable<CameraProps['cameras']>[number]

export const TRANSITION_TYPE_OPTIONS: {
	value: CameraTransitionType
	label: string
}[] = [
	{ value: 'none', label: 'Instant' },
	{ value: 'linear', label: 'Linear' },
	{ value: 'object_avoidance', label: 'Smart' }
]

export const TRANSITION_EASING_OPTIONS: {
	value: CameraTransitionEasing
	label: string
}[] = [
	{ value: 'linear', label: 'Linear' },
	{ value: 'ease_in', label: 'Ease in' },
	{ value: 'ease_out', label: 'Ease out' },
	{ value: 'ease_in_out', label: 'Smooth' }
]

/**
 * The scene transition with every field its type uses filled in, so the
 * editor can spread it into an edit without re-applying defaults.
 */
export function normalizeTransition(
	transition?: CameraTransitionConfig
): CameraTransitionConfig {
	if (transition?.type === 'none') {
		return { type: 'none' }
	}

	const timing = {
		duration: transition?.duration ?? DEFAULT_SCENE_TRANSITION.duration,
		easing: transition?.easing ?? DEFAULT_SCENE_TRANSITION.easing
	}

	// A saved `objectAvoidance` is dropped: Smart takes its clearance from
	// the model's size, and the viewer no longer reads those fields.
	return {
		type: transition?.type ?? DEFAULT_SCENE_TRANSITION.type,
		...timing
	}
}

/**
 * How a captured view keeps its camera's framing: given while the stage
 * shows the phone frame, which checks how a camera fits a phone and never
 * redefines it (`usePhoneFrameFraming`).
 */
export interface KeptFraming {
	modelBounds?: Box3
}

/**
 * A camera holding a captured view. Every write of a view into a camera goes
 * through here, so its limits always take in the view it is saved at.
 *
 * With `keptFraming`, the view is stored framed as the camera already was
 * (`reframedView`): a phone-shaped capture otherwise became the camera's
 * framing, and a desktop showed the phone's distance.
 */
export function applySnapshotToCamera(
	cameraEntry: CameraEntry,
	captured: null | SceneCameraSnapshot,
	keptFraming: null | KeptFraming = null
): CameraEntry {
	if (!captured) {
		return cameraEntry
	}
	const snapshot = keptFraming
		? reframedView(
				captured,
				cameraEntry,
				resolveFramingAspect(cameraEntry.framingAspect),
				keptFraming.modelBounds
			)
		: captured

	const posed = {
		...cameraEntry,
		position: snapshot.position,
		rotation: snapshot.rotation,
		target: snapshot.target,
		fov: snapshot.fov,
		framingAspect: snapshot.framingAspect
	}
	// The view the camera now holds stays one a visitor can reach.
	return posed.constraints
		? {
				...posed,
				constraints: withElevationInTilt(
					posed.constraints,
					cameraElevation(posed)
				)
			}
		: posed
}

/** The camera the editor is working on: the selection, else the active one, else the first. */
export function resolveEditorTargetCameraId(
	normalizedCamera: CameraProps,
	selectedCameraId?: string
): string {
	return (
		selectedCameraId ??
		normalizedCamera.activeCameraId ??
		normalizedCamera.cameras?.[0]?.cameraId ??
		''
	)
}

export function withDefaultCameraFlag(camera: CameraProps): CameraProps {
	return { ...camera, cameras: applyDefaultCameraFlag(camera.cameras ?? []) }
}

/**
 * Camera state the editor can rely on: at least one camera, every camera
 * named and carrying a unique id, and an active camera that exists.
 */
export function normalizeCameraState(camera: CameraProps): CameraProps {
	const sourceCameras =
		camera.cameras && camera.cameras.length > 0
			? camera.cameras
			: (defaultCameraOptions.cameras ?? [])

	const seenCameraIds = new Set<string>()
	const normalizedCameras = sourceCameras.map((entry, index) => {
		const nameForId =
			typeof entry.name === 'string' && entry.name.trim()
				? entry.name
				: `Camera ${index + 1}`
		const base = entry.cameraId || slugify(nameForId)
		let cameraId = base
		let n = 2
		while (seenCameraIds.has(cameraId)) {
			cameraId = `${base}-${n++}`
		}
		seenCameraIds.add(cameraId)

		return {
			...entry,
			cameraId,
			name: typeof entry.name === 'string' ? entry.name : `Camera ${index + 1}`
		}
	})

	const fallbackCamera = normalizedCameras[0]
	if (!fallbackCamera) {
		return defaultCameraOptions
	}

	const activeCameraId =
		(camera.activeCameraId &&
		normalizedCameras.some((entry) => entry.cameraId === camera.activeCameraId)
			? camera.activeCameraId
			: undefined) ??
		normalizedCameras.find((entry) => entry.initial)?.cameraId ??
		fallbackCamera.cameraId

	return withDefaultCameraFlag({
		...camera,
		activeCameraId,
		cameras: normalizedCameras
	})
}

/**
 * The camera moved to `anchor` around the point it is aimed at
 * (`cameraOrbit`), still aimed there, with its lens and framing kept. Only
 * what the camera already stores is written: a hotspot camera aimed at its
 * hotspot keeps only a position, so it goes on following the hotspot. As
 * with a captured view, its limits widen to take the new height in. A camera
 * without a position or an aim of its own is returned as it is.
 */
export function applyOrbitToCamera(
	cameraEntry: CameraEntry,
	anchor: OrbitAnchor,
	hotspots?: readonly HotspotDefinition[]
): CameraEntry {
	const orbit = cameraOrbit(cameraEntry, hotspots)
	if (!orbit) return cameraEntry
	const { position, rotation } = poseAtOrbitAnchor(
		new Vector3(...orbit.target),
		anchor
	)
	const posed: CameraEntry = {
		...cameraEntry,
		position: position.toArray(),
		...(cameraEntry.rotation !== undefined && {
			rotation: [rotation.x, rotation.y, rotation.z]
		})
	}
	// Rounded, since a height read back off a position carries noise a
	// whole-degree tilt range would widen past.
	const elevation = Math.round(anchor.elevation * 1e6) / 1e6
	return posed.constraints
		? {
				...posed,
				constraints: withElevationInTilt(posed.constraints, elevation)
			}
		: posed
}

/**
 * The camera aimed at `target`, moved with it so its angles and distance stay
 * as they were (`cameraOrbit`), with its lens and framing kept. The target is
 * written, so a hotspot camera aimed elsewhere stops following its hotspot;
 * aimed at the hotspot it follows, its stored aim is cleared instead, so it
 * follows it again. A camera without a position or an aim of its own is
 * returned as it is.
 */
export function applyAimToCamera(
	cameraEntry: CameraEntry,
	target: [number, number, number],
	hotspots?: readonly HotspotDefinition[]
): CameraEntry {
	const orbit = cameraOrbit(cameraEntry, hotspots)
	if (!orbit) return cameraEntry
	const { position, rotation } = poseAtOrbitAnchor(
		new Vector3(...target),
		orbit.anchor
	)
	const { target: _target, lookAt: _lookAt, ...unaimed } = cameraEntry
	const [following] = resolveHotspotCameraTargets([unaimed], hotspots) ?? []
	const followsTarget =
		following?.target?.every((axis, index) => axis === target[index]) ?? false
	return {
		...(followsTarget ? unaimed : { ...cameraEntry, target }),
		position: position.toArray(),
		...(cameraEntry.rotation !== undefined && {
			rotation: [rotation.x, rotation.y, rotation.z]
		})
	}
}
