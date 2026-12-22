/* vectreal-core | @vctrl/core
Copyright (C) 2024 Moritz Becker

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <http://www.gnu.org/licenses/>. */
import { JSONDocument } from '@gltf-transform/core'

// Type-only, and deliberately so: nothing in this package executes drei, which
// is what lets a Node consumer install it without a React 3D library.

import type {
	DedupOptions,
	DracoOptions,
	NormalsOptions,
	QuantizeOptions,
	SimplifyOptions,
	TextureCompressOptions
} from '../model-optimizer'
import type { AnimationSettings } from './animation-types'
import type { SceneInteractionDefinition } from './interaction-types'
import type {
	AccumulativeShadowsProps as ThreeAccumulativeShadowsProps,
	OrbitControlsProps,
	PerspectiveCameraProps,
	RandomizedLightProps,
	BoundsProps as ThreeBoundsProps,
	EnvironmentProps as ThreeEnvironmentProps
} from '@react-three/drei'

/**
 * Camera classification used for inspector grouping and publish filtering.
 * 'scene' cameras appear in the scene camera inspector list.
 * 'hotspot' cameras are linked to a hotspot and shown in a separate section.
 */
export type CameraKind = 'scene' | 'hotspot'

/**
 * Transition mode when switching between two camera states.
 */
export type CameraTransitionType = 'linear' | 'object_avoidance' | 'none'

/**
 * What a camera does on a viewport narrower than it was framed for:
 * `move-back` backs off its target until the framed width fits, `widen`
 * keeps its place and widens its field of view (`widenedFov`), `keep` shows
 * the stored pose exactly and crops the sides. A camera with no `fov` of its
 * own widens the default lens (`DEFAULT_CAMERA_FOV`).
 */
export type CameraNarrowScreens = 'move-back' | 'widen' | 'keep'

/**
 * Optional easing presets for serializable transition definitions.
 */
export type CameraTransitionEasing =
	'linear' | 'ease_in' | 'ease_out' | 'ease_in_out'

/**
 * Object-avoidance transition parameters.
 *
 * @deprecated Ignored by the viewer since Smart flies in orbit space: its
 * clearance follows the model's size and its path is sampled continuously, so
 * none of these has anything left to set. Still accepted, so scenes saved with
 * them keep loading.
 */
export interface CameraObjectAvoidanceConfig {
	clearance?: number
	arcHeight?: number
	samples?: number
	tension?: number
}

/**
 * Transition configuration for camera-state switches.
 */
export interface CameraTransitionConfig {
	type: CameraTransitionType
	duration?: number
	easing?: CameraTransitionEasing
	/** @deprecated Ignored by the viewer; see `CameraObjectAvoidanceConfig`. */
	objectAvoidance?: CameraObjectAvoidanceConfig
}

/**
 * Configuration for a camera in the 3D scene.
 */
export type CameraConfig = PerspectiveCameraProps & {
	cameraId: string
	name: string
	/**
	 * Camera classification. 'scene' cameras appear in the scene camera list;
	 * 'hotspot' cameras are linked to a hotspot and shown in a separate section.
	 * Defaults to 'scene' when absent.
	 */
	kind?: CameraKind
	initial?: boolean // Indicates if this camera should be the default view when the scene loads
	target?: [number, number, number]
	/**
	 * The viewport's width over its height when this camera's pose was framed.
	 *
	 * `fov` is vertical, so a narrower viewport shows less of the frame's width.
	 * The viewer backs the camera off its target on any viewport narrower than
	 * this, so the width that was framed stays in view. Absent on cameras saved
	 * before it was recorded, which count as framed at 16:9; anything other than
	 * a finite positive number reads as absent (`isFramingAspect`).
	 */
	framingAspect?: number
	/**
	 * What this camera does on a viewport narrower than `framingAspect`.
	 * Absent means automatic: `widen` for a camera saved inside the model (an
	 * interior shot, `isInteriorPosition`), `move-back` for any other.
	 */
	narrowScreens?: CameraNarrowScreens
	/**
	 * Whether a visitor's zoom and orbit stop at the model's outer box while
	 * this camera is in view (`keepsOutside`). Absent means automatic: on,
	 * unless the camera is saved inside the model (an interior shot). The
	 * editor always moves freely.
	 */
	keepOutside?: boolean
	/**
	 * How far a visitor may move away from this view. A camera that has them
	 * owns all of its limits, and a kind left out is not limited. A camera
	 * without them (every camera saved before they existed) is held to the
	 * scene-wide controls instead (`resolveCameraConstraints`).
	 */
	constraints?: CameraConstraints
	/**
	 * Whether the view turns by itself while this camera is in view. Absent
	 * means the scene-wide `ControlsProps.autoRotate`, so every camera saved
	 * before it existed turns as the scene did (`resolveCameraMotion`). A
	 * camera limited in orbit never turns by itself.
	 */
	autoRotate?: boolean
	/**
	 * Whether a double-click moves the orbit point while this camera is in
	 * view. Absent means the scene-wide `ControlsProps.focusOnDoubleClick`.
	 */
	focusOnDoubleClick?: boolean
}

/**
 * The limits a camera holds a visitor to. Zoom and orbit are relative to the
 * camera's own view, so they keep their meaning when the view is saved again;
 * tilt is absolute, so a floor stays a floor. Angles are in degrees.
 */
export interface CameraConstraints {
	zoom?: {
		/** The visitor can zoom at all. Absent means yes. */
		enabled?: boolean
		/** How many times closer than the camera's own distance (at least 1). */
		closer?: number
		/** How many times farther than the camera's own distance (at least 1). */
		farther?: number
	}
	/**
	 * The visitor can move the orbit point. Absent means yes. The viewer keeps
	 * the orbit point inside the model either way.
	 */
	pan?: boolean
	/** Elevation above the horizon: 0 is level, 90 looks straight down. */
	tilt?: {
		lowest?: number
		highest?: number
	}
	/**
	 * How far the visitor may turn around the orbit point, to the camera's own
	 * left and right (0 to 180 each). Absent means all the way round.
	 */
	orbit?: {
		left: number
		right: number
	}
}

/**
 * Props for configuring the camera in a 3D scene.
 */
export interface CameraProps {
	/**
	 * Canonical active camera selection.
	 */
	activeCameraId?: string
	cameras?: CameraConfig[]
	/**
	 * Scene-global transition applied when switching cameras.
	 * Replaces per-camera CameraConfig.transition in new saves.
	 */
	sceneTransition?: CameraTransitionConfig
	/**
	 * Whether visitors get a switcher between the scene cameras. Absent means
	 * yes. It is drawn only when there are two or more scene cameras to switch
	 * between; hotspot cameras are reached through their markers and never count.
	 */
	showControls?: boolean
}

/**
 * Props for the SceneBounds component, extending ThreeBoundsProps from '@react-three/drei'.
 */

export interface BoundsProps extends ThreeBoundsProps {
	enable?: boolean
}

/**
 * Props for the SceneControls component, extending OrbitControlsProps from '@react-three/drei'.
 */
export interface ControlsProps extends OrbitControlsProps {
	/**
	 * The timeout duration in milliseconds before enabling the controls.
	 */
	controlsTimeout?: number
	/**
	 * Whether a double-click (a double-tap on touch) on the model moves the
	 * orbit point to that spot, and on the background frames the view again.
	 * Absent means off, so scenes saved before it existed behave as they did.
	 */
	focusOnDoubleClick?: boolean
}

/**
 * The environment key is mapped to the categories and label used as naming
 * for environment files in the resource bucket.
 */
export type EnvironmentKey =
	| 'nature-moonlit'
	| 'nature-park'
	| 'nature-park-overcast'
	| 'nature-snow'
	| 'night-building'
	| 'night-city'
	| 'night-pure-sky'
	| 'night-stars'
	| 'outdoor-golden-hour'
	| 'outdoor-noon'
	| 'outdoor-overcast'
	| 'outdoor-sky'
	| 'studio-key'
	| 'studio-natural'
	| 'studio-soft'

/**
 * Types/Categories of environment maps available.
 */
export type EnvironmentType = 'nature' | 'night' | 'outdoor' | 'studio'

/**
 * Resolutions available for environment maps.
 */
export type EnvironmentResolution = '1k' | '4k'

/**
 * Which encoding of a hosted environment map a scene loads.
 *
 * `lossless` is the Radiance HDR. `compressed` is a gain map JPEG 7 to 25x
 * smaller that decodes to nearly the same light; a map with no compressed
 * version (`hasCompressedEnvironment`) loads lossless either way.
 */
export type EnvironmentQuality = 'compressed' | 'lossless'

/**
 * Definition of an environment map with its properties.
 */
export interface EnvironmentMap {
	id: EnvironmentKey
	type: EnvironmentType
	resolution: EnvironmentResolution
}

/**
 * Mapping of environment keys to their corresponding environment map definitions.
 * Used for easy lookup and retrieval of environment map details.
 */
export type EnvironmentMaps = Record<EnvironmentKey, EnvironmentMap>

/**
 * Props inherited from Three.js Environment component.
 */
type InheritedEnvProps = Pick<
	ThreeEnvironmentProps,
	| 'background'
	| 'backgroundBlurriness'
	| 'environmentIntensity'
	| 'scene'
	| 'files'
	| 'backgroundIntensity'
>

/**
 * Props for the SceneEnvironment component, extending inherited Three.js Environment props.
 */
export interface EnvironmentProps extends InheritedEnvProps {
	preset?: EnvironmentKey
	environmentResolution?: EnvironmentResolution
	/** Absent means `lossless`, which is how every scene saved before it loads. */
	environmentQuality?: EnvironmentQuality
	/**
	 * What the viewer paints behind the model while the environment map is not
	 * shown as the {@link background}. The map still lights the model.
	 *
	 * Absent means nothing: the viewer stays transparent and the page it sits
	 * on shows through, which is how every scene saved before this field
	 * existed renders.
	 */
	backdrop?: SceneBackdrop
}

/**
 * A flat stage behind the model, so its shadow lands on something.
 *
 * Colors are `#rrggbb` hex. The viewer paints it behind its transparent canvas
 * rather than into the 3D scene, so the color on screen is exactly the one
 * picked: the scene itself is tone mapped, and a clear color drawn there would
 * be shifted by it.
 */
export type SceneBackdrop =
	| { type: 'color'; color: string }
	/** A vertical gradient from the top of the viewer to the bottom. */
	| { type: 'gradient'; top: string; bottom: string }

/**
 * Light configuration for accumulative shadows (a drei `RandomizedLight`).
 */
export type AccumulativeShadowLight = Pick<
	RandomizedLightProps,
	'intensity' | 'amount' | 'radius' | 'ambient' | 'position' | 'bias'
>

/**
 * Reference to a persisted accumulative-shadow bake. Stored in the scene's
 * shadow settings so a saved scene can load the baked shadow texture instead of
 * recomputing it. The bytes live in asset storage under {@link assetId}; the
 * viewer reuses the texture only while {@link signature} still matches the
 * current bake inputs.
 */
export interface BakedShadowRef {
	/** Scene asset id of the stored shadow-density PNG. */
	assetId: string
	/** Bake signature the texture was captured with. */
	signature: string
	/**
	 * The model measurements the signature was computed from. Absent on bakes
	 * saved before it was recorded.
	 */
	basis?: BakeBasis
}

/**
 * An author's edit to one of the model's own materials. Every field but the
 * three that find the material is optional, and only a field that is set
 * changes anything: the rest stays as the model has it.
 *
 * Applied to the source model each time the scene's model is derived from it,
 * before any optimization runs, so an edit survives every re-optimization.
 */
export interface MaterialOverride {
	/** The material's name in the source model. */
	name: string
	/** Its place in the source model's material list. */
	index: number
	/**
	 * A digest of the source material as it was when the edit was made
	 * (`materialFingerprint`), so an edit never lands on a different material
	 * that took the name or the place.
	 */
	fingerprint: string
	/**
	 * Base color, linear RGB, each 0 to 1, as glTF stores it: a color picked in
	 * sRGB is converted first. Multiplies the base color texture.
	 */
	baseColor?: [number, number, number]
	/** 0 is a dielectric, 1 a metal. Multiplies the metallic texture. */
	metallic?: number
	/** 0 is a mirror, 1 fully rough. Multiplies the roughness texture. */
	roughness?: number
	/** Strength of a clear lacquer layer over the surface, 0 to 1. */
	clearcoat?: number
	clearcoatRoughness?: number
	/** Emitted color, linear RGB, each 0 to 1, as glTF stores it. */
	emissive?: [number, number, number]
	/** Multiplies the emitted color past 1, for light that blooms. */
	emissiveStrength?: number
	/**
	 * The base color's alpha. `BLEND` draws 0 as invisible and 1 as solid;
	 * `MASK` draws a pixel only at or above the material's alpha cutoff;
	 * `OPAQUE` ignores it.
	 */
	opacity?: number
	alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND'
	doubleSided?: boolean
	/** Whether surfaces with this material cast shadows. Absent means yes. */
	castShadow?: boolean
	/** Whether surfaces with this material show shadows cast on them. Absent means yes. */
	receiveShadow?: boolean
	/**
	 * Texture slots to empty, so the factors alone drive them: a preset's
	 * metal and roughness would otherwise only scale the model's texture. An
	 * image nothing else reads goes with its slot; a packed one that occlusion
	 * still reads stays.
	 */
	removeTextures?: Array<'metallicRoughness'>
}

/**
 * The model measurements a shadow bake was computed against.
 *
 * Stored because the model an embed loads cannot reproduce them: publishing
 * Draco-compresses the GLB, and Draco's weld changes the vertex count, so a
 * signature recomputed from the published model never matched the one the
 * publisher saved, and every embed of a Draco-published scene re-baked.
 */
export interface BakeBasis {
	footprint: number
	radius: number
	vertexCount: number
	/**
	 * How many of the model's meshes cast no shadow, by their materials'
	 * choice. Unlike the vertex count, publishing keeps it. Absent means none.
	 */
	nonCasting?: number
}

/**
 * Stable filename for the persisted accumulative-shadow density PNG. Used as the
 * key-agnostic identifier for the bake asset across the save upload, the scene
 * aggregate, and file reconstruction (so the bake is found by name rather than by
 * the asset-map key, which differs between load paths).
 */
export const PERSISTED_BAKE_FILENAME = 'shadow-bake.png'

/**
 * Stable filename for the scene thumbnail asset. Used to identify the thumbnail so
 * it can be tracked as a scene asset (for garbage collection) while being excluded
 * from the aggregate's inlined render data (it is served by URL, not rendered).
 */
export const SCENE_THUMBNAIL_FILENAME = 'scene-thumbnail.webp'

/**
 * Configuration for the soft contact/ground shadow that approximates ground
 * ambient occlusion under the model. Plane size and capture height are derived
 * from the model automatically; these are the surfaced controls.
 */
export interface ContactShadowConfig {
	/** Whether the ground shadow is rendered. Defaults to false. */
	enabled?: boolean
	/** Darkness of the ground shadow (0–1). Defaults to 0.6. */
	opacity?: number
	/** Softness/blur of the ground shadow. Higher is softer. Defaults to 3. */
	blur?: number
	/** Plane size as a multiple of the model footprint (how far the pool spreads). Defaults to 1.5. */
	scale?: number
	/**
	 * How far UP from the floor geometry still casts the ground shadow, as a
	 * fraction of the model's height (the ContactShadows depth-camera `far`). Lower
	 * confines the darkening to where the model is closest to the ground for a
	 * tighter, more accurate ambient-occlusion look; higher reaches up the model
	 * for a broad grounding pool. Defaults to 0.35.
	 */
	reach?: number
}

/**
 * Scene shadow configuration.
 *
 * There is one shadow mode: a high quality baked soft shadow (drei
 * `AccumulativeShadows`) for a static subject, optionally layered over a ground
 * pool configured under {@link contact}. Camera auto-rotate orbits the camera
 * (not the model), so the bake stays valid while rotating; the viewer swaps in
 * cheap live contact shadows on its own, only while a model's geometry is
 * actually animating.
 */
export interface ShadowsProps extends ThreeAccumulativeShadowsProps {
	/** Whether shadows are rendered at all. Defaults to false. */
	enabled?: boolean
	light?: AccumulativeShadowLight
	/**
	 * Manual trim on the auto-calibrated shadow cutoff. The viewer measures the
	 * baked plane's lit brightness and sets `alphaTest` to it automatically (so the
	 * shadow reads correctly across environments); this multiplier nudges that
	 * result. 1 = pure auto, &lt;1 deepens (risks haze), &gt;1 lightens. Defaults to 1.
	 */
	cutoffScale?: number
	/**
	 * Enables screen-space ambient occlusion (N8AO) so the model self-occludes in
	 * crevices and tight gaps. It runs on every frame while the view moves and
	 * settles once it is still, so it is opt-in. Defaults to false.
	 */
	ao?: boolean
	/**
	 * Draws the ambient occlusion only once the view is still, so orbiting costs
	 * nothing extra. The occlusion drops out during motion and settles back in
	 * when it stops. Only used when {@link ao} is enabled. Defaults to false.
	 */
	aoAtRest?: boolean
	/**
	 * A soft contact/ground shadow (drei `ContactShadows`) layered under the
	 * directional accumulative bake. It approximates the ambient occlusion the
	 * model casts on the floor and keeps the model grounded independently of the
	 * directional light's angle. Baked once (no per-frame cost). Tuned mainly via
	 * `blur` (softness) and `opacity` (darkness).
	 */
	contact?: ContactShadowConfig
	/**
	 * Strength of the ambient occlusion when {@link ao} is enabled. Higher is
	 * darker. Defaults to 1.4.
	 */
	aoIntensity?: number
	/**
	 * A persisted bake of the accumulative shadow. Written on save and consumed on
	 * load so a returning visit renders the stored texture instead of recomputing
	 * the bake. Invalidated automatically when the bake inputs change (see the
	 * viewer's bake signature).
	 */
	baked?: BakedShadowRef
}

/**
 * The part an environment light plays. It names the light in the publisher and in
 * presets; the viewer renders every role alike. A scene has at most one light
 * per role, which is also what caps it at {@link MAX_SCENE_LIGHTS}.
 */
export type SceneLightRole = 'key' | 'fill' | 'rim'

/**
 * A soft area light at an infinite distance, placed relative to the
 * environment so turning the environment turns the light with it.
 *
 * It lights the model, shadows the model and shadows the ground. Every shadow
 * a scene shows comes from these lights, so none has controls of its own.
 */
export interface SceneLight {
	role: SceneLightRole
	/** Off keeps the light's placement for when it is turned back on. */
	enabled?: boolean
	/**
	 * Degrees around the vertical axis, before the environment's rotation is
	 * added: 0 lights the model from +Z, 90 from +X.
	 */
	azimuth?: number
	/** Degrees above the horizon; 90 is straight overhead. */
	elevation?: number
	/**
	 * Angular diameter in degrees, as the light appears from the model. The
	 * softness of every shadow it casts follows from it.
	 */
	size?: number
	/**
	 * Strength relative to the environment's own diffuse light: 1 is as bright
	 * as the whole environment. Relative, so the environment's brightness
	 * scales the lights with it, and a shadow's darkness follows from the
	 * ratio alone: ground the light cannot reach keeps
	 * `1 / (1 + intensity * sin(elevation))` of the light it would get, which
	 * is `1 / (1 + intensity)` for a light overhead.
	 */
	intensity?: number
	/** `#rrggbb` hex. */
	color?: string
}

/** What the viewer shows behind the model. */
export type SceneLightingBackground =
	/** The environment map itself. */
	| { type: 'environment'; intensity?: number; blur?: number }
	/** A flat stage the viewer paints behind its transparent canvas. */
	| SceneBackdrop
	/** Nothing: the viewer stays transparent and the page shows through. */
	| { type: 'none' }

/**
 * Ambient occlusion: darkening in creases and tight gaps. Off unless chosen.
 * `live` draws it in screen space every frame while the view moves. `baked`
 * raytraces it into the model's own textures when the scene is published, so
 * it costs nothing to draw and shows in any glTF viewer.
 */
export interface SceneOcclusionSettings {
	mode?: 'off' | 'live' | 'baked'
	live?: {
		/** Higher is darker. */
		intensity?: number
		/** Draw it only once the view is still. */
		atRest?: boolean
	}
}

/**
 * How a scene is lit: an environment map, up to three environment lights
 * that turn with it and cast every shadow, and up to four scene lights placed
 * in the scene, which cast none.
 *
 * Supersedes {@link SceneSettings.environment} and
 * {@link SceneSettings.shadows}. Read it through `resolveLighting`, which also
 * answers for scenes saved before it existed.
 */
export interface LightingSettings {
	environment?: {
		map?: EnvironmentKey
		resolution?: EnvironmentResolution
		/**
		 * Absent means `lossless`, which is how every scene saved before it
		 * loads. A new scene starts `compressed`.
		 */
		quality?: EnvironmentQuality
		/** Brightness of the environment, and with it of every light. */
		intensity?: number
		/**
		 * Degrees around the vertical axis; turns the environment lights with
		 * it. The scene lights stay where they are.
		 */
		rotation?: number
	}
	/** The environment lights: at most {@link MAX_SCENE_LIGHTS}, one per role. None is valid. */
	lights?: SceneLight[]
	/** A floor under the model that receives its shadows. */
	ground?: { enabled?: boolean }
	background?: SceneLightingBackground
	occlusion?: SceneOcclusionSettings
	/**
	 * What publishing bakes into the model. `lights` bakes the environment lights'
	 * diffuse light and soft shadows into a light map the Vectreal viewer draws
	 * in place of their live diffuse light and shadows; their highlights stay
	 * live. Other glTF viewers ignore the map and show the model without the
	 * environment lights.
	 */
	bake?: { lights?: boolean }
	/**
	 * The scene lights: lights that stand at a place in the scene, at most
	 * {@link MAX_LOCAL_LIGHTS}. None is valid, and a scene saved before them
	 * has none. They cast no shadows, are never baked and do not turn with the
	 * environment: the environment lights own every shadow and the light map.
	 */
	localLights?: SceneLocalLight[]
}

/** Key, fill and rim: the classic studio setup, one light per role. */
export const MAX_SCENE_LIGHTS = 3

/**
 * `glow` lights everything around it, as a bulb does. `spot` lights in one
 * direction, in a cone.
 */
export type SceneLocalLightType = 'glow' | 'spot'

/**
 * A light at a place in the scene: inside a car, under a shelf, in a lamp.
 *
 * Its points are in the space hotspots and cameras use, the viewer's: the
 * model after the viewer has scaled and centered it. A change to the model's
 * normalization moves them with the hotspots.
 */
export interface SceneLocalLight {
	/** Stable across saves; names the light in the publisher. */
	id: string
	name?: string
	type: SceneLocalLightType
	/** Off keeps the light where it is for when it is turned back on. */
	enabled?: boolean
	/** Where the light stands. */
	position: [number, number, number]
	/**
	 * The point a `spot` aims at. Absent, it points straight down. A `glow`
	 * ignores it.
	 */
	target?: [number, number, number]
	/**
	 * Strength relative to the environment's own diffuse light: at 1, a
	 * surface facing the light half its reach away gets about as much light
	 * from it as from the whole environment.
	 */
	intensity?: number
	/** `#rrggbb` hex. */
	color?: string
	/**
	 * The distance at which its light has faded to nothing, in the same space
	 * as `position`.
	 */
	reach?: number
	/** A `spot`'s cone, as the full angle across it, in degrees. */
	beam?: number
	/** How gradually a `spot`'s cone fades at its edge: 0 is sharp, 1 softest. */
	softness?: number
	/**
	 * Whether its light shows in the air: a soft cone for a `spot`, a soft
	 * halo for a `glow`, shaped by `beam`, `softness` and `reach`. Absent is
	 * off.
	 */
	beamVisible?: boolean
	/**
	 * How much the air shows the light, 0 to 1, apart from its strength: a
	 * faint shaft at a little, a dense one at 1. Only with `beamVisible`.
	 */
	haze?: number
}

/**
 * The most local lights a scene draws. Each one adds to every lit pixel's
 * cost on every frame, on phones too, so the cap is a performance budget.
 */
export const MAX_LOCAL_LIGHTS = 4

/** The narrowest and widest a spot's {@link SceneLocalLight.beam} can be. */
export const LOCAL_LIGHT_BEAM_RANGE = [1, 160] as const

/**
 * Options for runtime model size normalization.
 * The viewer clamps the model's bounding-box diagonal to [minSize, maxSize]
 * by applying a uniform scale to the model root group.
 */
export interface NormalizationOptions {
	enabled: boolean
	/** Lower bound for the bounding-box diagonal. Default: 0.5 */
	minSize?: number
	/** Upper bound for the bounding-box diagonal. Default: 5 */
	maxSize?: number
}

// ---------------------------------------------------------------------------
// Hotspot types
// ---------------------------------------------------------------------------

/** MVP hotspot style presets. Full arbitrary HTML/Lottie support is deferred. */
export type HotspotStylePreset = 'dot' | 'image' | 'svg'

/**
 * A single point-of-interest hotspot anchored to a world-space position.
 * Linked to a camera entity with kind='hotspot'.
 */
export interface HotspotDefinition {
	id: string
	name: string
	/**
	 * Plain text shown when the hotspot is revealed. Plain, not markup: it is
	 * rendered by a package that runs inside third-party pages, so there is
	 * nothing here to sanitize on the render side.
	 */
	body?: string
	/**
	 * Optional destination for the revealed hotspot. `https:` only, and shown
	 * with its own host as the visible text so a label cannot go stale against
	 * where it points.
	 */
	linkUrl?: string
	/** World-space 3D position [x, y, z]. */
	worldPosition: [number, number, number]
	/**
	 * ID of the camera with kind='hotspot' linked to this hotspot.
	 * The camera must exist in CameraProps.cameras.
	 */
	linkedCameraId?: string
	/**
	 * Clip id (from `deriveAnimationClipId`) that plays once, holding its last
	 * frame, when a visitor activates this hotspot. Independent of the scene's
	 * own `animation` program: it plays even when that program is off, and the
	 * program's per-clip settings other than speed do not apply to it.
	 */
	linkedAnimationClipId?: string
	/** Whether the hotspot dot/overlay is visible to the end user. */
	visible: boolean
	/**
	 * If true the hotspot is only rendered inside the publisher editor.
	 * It is excluded from the published/embed runtime payload.
	 * The authoring data is always retained.
	 */
	internalOnly: boolean
	/**
	 * 0-based position in the optional hotspot navigation sequence.
	 * undefined = not part of any sequence.
	 */
	sequenceIndex?: number
	stylePreset: HotspotStylePreset
	/**
	 * URL or inline data URI for 'image' and 'svg' presets.
	 * Unused when stylePreset === 'dot'.
	 */
	payloadUrl?: string
	/**
	 * When true the hotspot fades/hides when occluded by scene geometry.
	 * When false the hotspot renders at full opacity regardless of depth.
	 */
	occlusionEnabled?: boolean
	/**
	 * Whether a marker faded behind the model still takes clicks and focus.
	 * Read only while `occlusionEnabled` is on. Absent means false: a faded
	 * marker is inert, which is how every scene behaved before this existed.
	 */
	clickableWhenOccluded?: boolean
}

// ---------------------------------------------------------------------------
// Scene settings
// ---------------------------------------------------------------------------

/**
 * How the viewer's own chrome is presented on a published scene.
 *
 * Chrome the *author* decides about, as opposed to the viewer props a
 * surface decides about (`showInternalHotspots` and friends). A viewer
 * affordance that a scene may not want is described here rather than branched
 * on at the surface that renders it, so every surface agrees.
 */
export interface ScenePresentationSettings {
	/**
	 * Whether the viewer draws its info affordance - the button that opens the
	 * scene's name and description.
	 *
	 * Absent means shown. Every scene saved before this field existed reads as
	 * absent, and those scenes already show the popover, so the default has to
	 * be the one that changes nothing for them.
	 */
	showInfoPopover?: boolean
	/**
	 * Whether the viewer draws its way back from a hotspot's camera - the
	 * "Back to scene view" control, and Escape with it.
	 *
	 * Absent means shown, which is what every scene saved before this field
	 * existed already did. Off hides only the control: a host page can still
	 * send `return_to_scene_view`.
	 */
	showSceneViewReturn?: boolean
	/**
	 * Whether an embed shows the scene's saved thumbnail behind its loader
	 * until the 3D scene is ready.
	 *
	 * Absent means not shown: it is the last-saved thumbnail, which an author
	 * opts into showing on a public page, and scenes saved before this field
	 * existed showed none.
	 */
	showLoadingThumbnail?: boolean
	/**
	 * Whether publishing encodes the scene's textures as KTX2, which the GPU
	 * samples compressed instead of decoding to full-size RGBA first.
	 *
	 * Absent means on, unless the scene is on the `original` optimization
	 * preset, whose promise is that the published file is the upload.
	 */
	compressTexturesForGpu?: boolean
	/**
	 * What the scene shows, in a sentence, for visitors who cannot see it: the
	 * viewer's accessible name. Absent, the scene's name and description stand
	 * in.
	 */
	altText?: string
	/**
	 * Whether the viewer draws a button that shows the scene full screen.
	 * Absent means not shown, so scenes saved before this field existed keep
	 * the viewer they had.
	 */
	showFullscreenButton?: boolean
	/**
	 * Whether the viewer draws zoom, turn and reset buttons at the right edge,
	 * for visitors who cannot drag, pinch or scroll. Absent means not shown, so
	 * scenes saved before this field existed keep the viewer they had.
	 */
	showViewButtons?: boolean
	/**
	 * Whether the viewer shows a first-time line on how to move the scene.
	 * Absent means not shown, so scenes saved before this field existed keep
	 * the viewer they had; a new scene starts with it on.
	 */
	showInteractionHint?: boolean
	/**
	 * Whether the viewer frees its WebGL context while it is scrolled out of
	 * view, showing its last frame on return until it draws again. Off keeps
	 * the scene in memory and only stops drawing. Absent means on, which is
	 * what every scene saved before this field existed did.
	 */
	unloadWhenOffscreen?: boolean
	/**
	 * When the scene loads on a published page: `immediate`, with the page,
	 * or `tap`, once a visitor clicks its poster (the saved thumbnail and a
	 * "View in 3D" button). Until then nothing of the scene loads or responds.
	 * Absent means `immediate`, so scenes saved before this field existed
	 * load as they did. The name predates that meaning: `tap` once only held
	 * the controls of a scene that had already loaded.
	 */
	interactionStart?: SceneInteractionStart
	/**
	 * The language of the words the viewer itself shows a visitor, as a BCP 47
	 * tag whose language the viewer has (`VIEWER_LOCALES`): `de` or `de-AT`
	 * shows "Zum Drehen tippen". Absent, the visitor's browser language
	 * decides.
	 */
	locale?: SceneLocale
	/**
	 * The KHR_materials_variants variant the scene opens on, by its name in
	 * the model. Absent, or a name the model does not list, opens on the
	 * file's own materials. A host page can show another with
	 * `set_material_variant`.
	 */
	materialVariant?: string
	/**
	 * Whether the viewer draws its material variant picker, for a model with
	 * two or more variants. Absent means not shown, so scenes saved before
	 * this field existed keep the viewer they had.
	 */
	showMaterialVariantPicker?: boolean
}

/** When a published scene loads; see `interactionStart`. */
export type SceneInteractionStart = 'immediate' | 'tap'

/**
 * A BCP 47 language tag; `normalizeSceneLocale` keeps only those whose
 * language is in `VIEWER_LOCALES`.
 */
export type SceneLocale = string

/**
 * Scene settings containing viewer configuration.
 * Used for persisting and restoring scene appearance and behavior.
 */
export interface SceneSettings {
	/** Playback configuration for animation clips carried by the model. */
	animation?: AnimationSettings
	/** Bounds settings */
	bounds?: BoundsProps
	/** Camera settings */
	camera?: CameraProps
	/** Declarative scene interactions */
	interactions?: SceneInteractionDefinition[]
	/** Camera controls configuration */
	controls?: ControlsProps
	/** How the scene is lit. Read it through `resolveLighting`. */
	lighting?: LightingSettings
	/**
	 * The environment as scenes stored it before {@link lighting}. Still read,
	 * through `resolveLighting`, when a scene has no `lighting`.
	 */
	environment?: EnvironmentProps
	/**
	 * Shadows as scenes stored them before {@link lighting}, with a light of
	 * their own that lit nothing else. Still read, through `resolveLighting`,
	 * when a scene has no `lighting`.
	 */
	shadows?: ShadowsProps
	/** Runtime model size normalization. Does not modify the underlying glTF data. */
	normalization?: NormalizationOptions
	/** Hotspot definitions. internalOnly hotspots are excluded from the published runtime payload. */
	hotspots?: HotspotDefinition[]
	/** How the viewer's own chrome is presented. */
	presentation?: ScenePresentationSettings
	/**
	 * The author's edits to the model's own materials. Already applied to the
	 * scene's model by the editor that saved it, so a viewer never reads them.
	 */
	materials?: MaterialOverride[]
}

/** Extended GLTF document including optional persisted asset metadata. */
export interface ExtendedGLTFDocument extends JSONDocument {
	readonly assetIds?: string[]
	readonly asset?: {
		readonly extensions?: {
			readonly VECTREAL_asset_metadata?: {
				readonly assetIds: string[]
			}
		}
	}
}

/** Serialized scene asset payload used in API transport. */
export interface SceneAssetDataEntry {
	/** Binary data as raw bytes, array of numbers, or base64 string */
	data: number[] | string | Uint8Array
	/** Original filename of the asset */
	fileName: string
	/** MIME type of the asset */
	mimeType: string
	/** Optional transfer encoding metadata */
	encoding?: 'base64'
}

/** Serialized scene asset map keyed by asset identifier. */
export type SerializedSceneAssetDataMap = Record<string, SceneAssetDataEntry>

/** Reference to a scene asset served as a separate binary request. */
export interface SceneAssetRef {
	/** URL the client fetches the raw bytes from */
	url: string
	/** Original filename of the asset (matches glTF URI references) */
	fileName: string
	/** MIME type of the asset */
	mimeType: string
	/** Byte size when known, used for progress weighting */
	byteSize: number | null
}

/** Asset reference map keyed by asset identifier. */
export type SceneAssetRefMap = Record<string, SceneAssetRef>

/** The published GLB an embed loads, with what is known about it up front. */
export interface PublishedModelRef extends SceneAssetRef {
	/**
	 * Whether the GLB needs the Draco decoder. Read from the GLB when it is
	 * uploaded; absent for one published before that was recorded.
	 */
	usesDraco?: boolean
	/**
	 * Whether the GLB needs the meshopt decoder, or the KTX2 transcoder. Absent
	 * means not needed: neither format was published before these were
	 * recorded, so an older GLB that says nothing uses neither.
	 */
	usesMeshopt?: boolean
	usesKtx2?: boolean
}

/** Optional scene metadata payload persisted with scene settings. */
export interface SceneMetaData {
	name?: string
	description?: string
	thumbnailUrl?: string
}

/**
 * Raw API payload contract for scene loading.
 *
 * Settings arrive nested under {@link settings}, flat at the top level (a
 * {@link ServerSceneData} handed back in, as a local draft is), or both. A flat
 * field wins over its nested twin.
 */
export interface ServerScenePayload extends SceneSettings {
	/** Optional scene metadata payload. */
	meta?: SceneMetaData
	/** Optional nested scene settings payload. */
	settings?: SceneSettings | null
	/** The GLTF JSON structure. */
	gltfJson: ExtendedGLTFDocument | null
	/** Binary asset data keyed by asset identifier. */
	assetData: SerializedSceneAssetDataMap | null
	/** Asset references for manifest-based loading (bytes fetched separately). */
	assetRefs?: SceneAssetRefMap | null
	/**
	 * The published, optimized GLB. Present only on the embed manifest, which
	 * serves a self-contained model instead of the editor's glTF document plus
	 * its separate buffers and textures. When this is set, {@link gltfJson} is
	 * null and {@link assetRefs} carries only assets that live outside the GLB
	 * (today: the persisted shadow bake).
	 */
	publishedModel?: PublishedModelRef | null
}

/** Resolved scene data contract consumed by loaders and viewer clients. */
export interface ServerSceneData extends SceneSettings {
	/** Optional scene metadata payload. */
	meta?: SceneMetaData
	/**
	 * The GLTF JSON structure, or null for a scene loaded from a published GLB.
	 *
	 * Nullable on purpose. The embed path has no editor document at all, and a
	 * non-null type here would be a lie that every consumer silently trusts -
	 * which is how the disjoint-asset-set bug got written in the first place.
	 * The optimizer and file-reconstruction paths guard on it.
	 */
	gltfJson: ExtendedGLTFDocument | null
	/** Binary asset data keyed by asset identifier. */
	assetData: SerializedSceneAssetDataMap
	/**
	 * Assets the scene references by URL instead of carrying as bytes. On a
	 * published scene that is the persisted shadow bake, which the viewer loads
	 * itself, so it neither delays the model nor round-trips through base64.
	 */
	assetRefs?: SceneAssetRefMap
}

export interface TextureOptimization
	extends BaseOptimization, TextureCompressOptions {}

export type OptimizationNames =
	'simplification' | 'texture' | 'quantize' | 'dedup' | 'normals' | 'draco'

/**
 * `enabled` is the only field every optimization shares. There is deliberately
 * no `name` here: the key in {@link Optimizations} already names the entry, and
 * carrying it twice let the two drift apart — settings persisted before an
 * optimization existed had no entry to spread, so toggling it on produced an
 * entry with `enabled` but no `name`, which then read as an unnamed step.
 */
export interface BaseOptimization {
	enabled: boolean
}

export interface SimplificationOptimization
	extends BaseOptimization, SimplifyOptions {}

export interface QuantizeOptimization
	extends BaseOptimization, QuantizeOptions {}

export interface DedupOptimization extends BaseOptimization, DedupOptions {}

export interface NormalsOptimization extends BaseOptimization, NormalsOptions {}

/** Merging meshes that share a material has nothing to set but whether it runs. */
export type MergeOptimization = BaseOptimization

export interface DracoCompressOptimization
	extends BaseOptimization, DracoOptions {}

export type Optimizations = {
	simplification: SimplificationOptimization
	texture: TextureOptimization
	quantize: QuantizeOptimization
	dedup: DedupOptimization
	merge: MergeOptimization
	normals: NormalsOptimization
	draco: DracoCompressOptimization
}
