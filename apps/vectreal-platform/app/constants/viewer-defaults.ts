import {
	DEFAULT_LIGHTING_SETUP,
	DEFAULT_SCENE_TRANSITION,
	defaultCameraConstraints,
	LIGHTING_SETUPS,
	lightsForEnvironment,
	NORMALIZATION_DEFAULT_MAX_SIZE,
	NORMALIZATION_DEFAULT_MIN_SIZE,
	resolveLighting
} from '@vctrl/core'

import { withSceneCameraKinds } from '../lib/domain/scene/scene-camera'

import type { SceneEditSettings } from '../lib/domain/scene/client/scene-history'
import type { SceneSettingsKey } from '../lib/domain/scene/scene-settings-sections'
import type {
	BoundsProps,
	CameraProps,
	ControlsProps,
	EnvironmentProps,
	LightingSettings,
	NormalizationOptions,
	SceneSettings,
	ScenePresentationSettings,
	ShadowsProps
} from '@vctrl/core'

export const defaultBoundsOptions: BoundsProps = {
	fit: true,
	clip: true,
	margin: 1.5,
	maxDuration: 0
}

/**
 * The lens of your view, the editor's own camera: the default camera's lens,
 * so a scene left on its opening camera looks the same from either. It is not
 * stored and not a setting; a camera's lens shows only while the view is on it.
 */
export const EDITOR_VIEW_FOV = 60

export const defaultCameraOptions: CameraProps = {
	activeCameraId: 'default',
	cameras: [
		{
			cameraId: 'default',
			name: 'Default Camera',
			// Tagged so a hotspot that links it does not read as owning it; see
			// `withCameraKinds`.
			kind: 'scene',
			fov: EDITOR_VIEW_FOV,
			initial: true
		}
	],
	// Smart, the viewer's own default (`DEFAULT_SCENE_TRANSITION`): it keeps
	// clear of the model's bounds, so a new scene's first moves turn around the
	// subject rather than through it.
	sceneTransition: DEFAULT_SCENE_TRANSITION
}

/**
 * The cameras a new scene starts with: the default camera, holding visitors to
 * the default limits (`defaultCameraConstraints`). Only a new scene: one that
 * was saved without cameras keeps `defaultCameraOptions`, so opening it never
 * changes what its visitors get. The first framing looks level at the model,
 * so the camera's own elevation is 0°.
 */
export const newSceneCameraOptions: CameraProps = {
	...defaultCameraOptions,
	cameras: defaultCameraOptions.cameras?.map((camera) => ({
		...camera,
		constraints: defaultCameraConstraints(0)
	}))
}
/*
  How dragging the scene feels, as one choice. OrbitControls applies
  `dampingFactor` of the remaining drag each frame and has no inertia of its
  own, so a low factor is pure lag behind the pointer rather than glide: 0.25
  delivers 90% of a drag in about 8 frames, 0.06 takes about 37.
*/
export const INTERACTION_FEELS = {
	floaty: {
		dampingFactor: 0.06,
		rotateSpeed: 0.5,
		panSpeed: 0.5,
		zoomSpeed: 0.4
	},
	balanced: {
		dampingFactor: 0.25,
		rotateSpeed: 0.75,
		panSpeed: 0.75,
		zoomSpeed: 0.6
	},
	snappy: { dampingFactor: 0.5, rotateSpeed: 1, panSpeed: 1, zoomSpeed: 0.8 }
} satisfies Record<
	string,
	Required<
		Pick<
			ControlsProps,
			'dampingFactor' | 'rotateSpeed' | 'panSpeed' | 'zoomSpeed'
		>
	>
>

export type InteractionFeel = keyof typeof INTERACTION_FEELS

export const defaultControlsOptions: ControlsProps = {
	controlsTimeout: 0,
	maxPolarAngle: Math.PI / 2,
	autoRotate: false,
	autoRotateSpeed: 0.25,
	enableZoom: true,
	enableDamping: true,
	...INTERACTION_FEELS.balanced,
	makeDefault: true,
	// On for a new scene. One saved before it has controls without the field,
	// which the viewer reads as off.
	focusOnDoubleClick: true
}

/*
  Shown by default. Every scene saved before the `presentation` column existed
  reads back as `undefined` here, and those scenes already draw the popover, so
  the default that changes nothing for them is the only correct one. The
  publisher toggle is an opt-out.
*/
export const defaultPresentationOptions: ScenePresentationSettings = {
	showInfoPopover: true,
	showLoadingThumbnail: false,
	// On for a new scene; one saved before it lacks the field and reads off.
	showInteractionHint: true
}

export const defaultEnvOptions: EnvironmentProps = {
	preset: 'studio-natural',
	background: false,
	backgroundIntensity: 1,
	environmentIntensity: 1,
	environmentResolution: '1k',
	backgroundBlurriness: 0.5
}

export const defaultShadowsOptions: ShadowsProps = {
	enabled: false,
	temporal: true,
	// Fewer frames settle faster / appear sooner (see scene-shadows.tsx).
	frames: 48,
	// alphaTest is the transient/fallback cutoff used while the bake ramps; once it
	// settles the viewer auto-calibrates it to the measured lit-plane brightness.
	alphaTest: 3.0,
	// Manual trim on that auto cutoff (1 = pure auto). Surfaced as Advanced "Cutoff".
	cutoffScale: 1,
	opacity: 0.9,
	// Tight to the model footprint so the shadow stays crisp (see scene-shadows.tsx).
	scale: 2.5,
	resolution: 1024,
	colorBlend: 2,
	color: '#000000',
	// Screen-space crevice occlusion (N8AO). Opt-in: real-time SSAO runs every
	// rendered frame, so the default is the zero-idle-cost baked shadow only.
	ao: false,
	aoIntensity: 1.4,
	aoAtRest: false,
	// Soft contact/ground shadow (drei ContactShadows) approximating ground AO.
	// Opt-in; baked once. Tuned via blur (softness) and opacity (darkness).
	contact: {
		enabled: false,
		opacity: 0.6,
		blur: 3,
		scale: 1.5,
		reach: 0.35
	},
	light: {
		intensity: Math.PI * 2,
		amount: 8,
		// Penumbra softness, in model-size units.
		radius: 0.8,
		// Hemisphere fill fraction — surfaced as "Darkness" (less fill = darker).
		ambient: 0.3,
		// Straight overhead by default — minimal initial shadow (see scene-shadows.tsx).
		position: [0, 2.5, 0],
		bias: 0.001
	}
}

/**
 * Shadow settings as they may appear in a stored scene. Scenes saved before
 * shadows collapsed to a single configuration carry a `type` tag; current saves
 * carry none. (`ShadowsProps` inherits an unrelated `type` from three's
 * `Object3D` via drei, so the legacy tag is spelled out here rather than
 * borrowed from it.)
 */
type StoredShadowSettings = Partial<Omit<ShadowsProps, 'type'>> & {
	/** `'accumulative'` or `'contact'` on legacy rows, absent on current saves. */
	type?: string
}

/**
 * Coerces stored shadow settings into a valid config, merging over the defaults
 * so a partial save still fills in any missing fields.
 *
 * A legacy `'contact'` tag described a mode the viewer no longer has, so only
 * its enabled flag survives. The tag itself is dropped either way.
 */
export const normalizeShadowOptions = (
	stored?: StoredShadowSettings
): ShadowsProps => {
	if (!stored || stored.type === 'contact') {
		return {
			...defaultShadowsOptions,
			enabled: stored?.enabled ?? defaultShadowsOptions.enabled
		}
	}

	const { type: _legacyType, ...settings } = stored

	return {
		...defaultShadowsOptions,
		...settings,
		light: { ...defaultShadowsOptions.light, ...settings.light },
		contact: { ...defaultShadowsOptions.contact, ...settings.contact }
	}
}

// Bounds come from `@vctrl/core` rather than being restated here. The publisher
// computes the scale change it has to move hotspots by, and the viewer computes
// the scale it actually applies; a second copy of these numbers would let the
// two disagree, and every marker in an extreme-size scene would drift off the
// model by the difference.
export const defaultNormalizationOptions: Required<NormalizationOptions> = {
	enabled: false,
	minSize: NORMALIZATION_DEFAULT_MIN_SIZE,
	maxSize: NORMALIZATION_DEFAULT_MAX_SIZE
}

const defaultSetup = LIGHTING_SETUPS.find(
	({ id }) => id === DEFAULT_LIGHTING_SETUP
)!.lighting

/**
 * The lighting a new scene starts with: the default setup's map, compressed,
 * lit by the lights the map itself holds (`lightsForEnvironment`), so a map
 * switched to later brings its own. Only a new scene: one saved before the
 * choice existed has no quality and reads as lossless, the HDR it was
 * published with.
 */
export const defaultLighting: LightingSettings = {
	...defaultSetup,
	environment: { ...defaultSetup.environment, quality: 'compressed' },
	lights: lightsForEnvironment(
		resolveLighting({ lighting: defaultSetup }).environment.map
	)
}

/**
 * A scene's settings with every absent group filled from the defaults above.
 *
 * The one answer to "what does this scene look like": the publisher writes it
 * into its atoms, and an example scene in an article renders it, so the scene a
 * reader drags and the one that opens in the publisher cannot disagree.
 */
/*
  Every section but `hotspots`, which lives in its own table and is added by
  each caller. Annotated rather than inferred, so a section added to
  `SceneSettings` fails to compile here instead of being dropped from every
  scene this fills. `lighting` stays absent when the scene has none: this also
  runs on server reads, and a filled value would be stored on the next save.
*/
type SceneSettingsWithDefaults = {
	[
		K in Exclude<SceneSettingsKey, 'hotspots' | 'lighting'>
	]: SceneEditSettings[K]
} & { lighting: SceneSettings['lighting'] }

export function withSceneSettingsDefaults(
	settings: SceneSettings
): SceneSettingsWithDefaults {
	return {
		animation: settings.animation,
		bounds: settings.bounds ?? defaultBoundsOptions,
		lighting: settings.lighting,
		environment: settings.environment ?? defaultEnvOptions,
		interactions: settings.interactions,
		camera: settings.camera
			? withSceneCameraKinds(settings.camera)
			: defaultCameraOptions,
		controls: settings.controls ?? defaultControlsOptions,
		shadows: normalizeShadowOptions(settings.shadows),
		normalization: settings.normalization ?? defaultNormalizationOptions,
		presentation: settings.presentation ?? defaultPresentationOptions,
		materials: settings.materials ?? []
	}
}

/*
  How the Publisher's own viewport moves, whatever the scene's interaction
  settings say. Those shape the published experience and apply in Preview; the
  author composing the scene can always orbit all the way round, zoom and pan,
  and the model never turns by itself under a hotspot being placed.
*/
export const EDITOR_CONTROLS: ControlsProps = {
	...defaultControlsOptions,
	maxPolarAngle: Math.PI,
	autoRotate: false,
	enableZoom: true,
	focusOnDoubleClick: true
}
