import { cameraSettingsSchema } from '@vctrl/core/camera-schema'
import { z } from 'zod'

/*
  How a scene looks: the settings sections the viewer passes to its 3D
  components as they are stored. Every scene save, the publisher's included,
  goes through this schema, so it says what may be stored, and the viewer runs
  inside customers' pages with whatever that is.

  Keys it does not name are dropped rather than refused, so a scene saved with
  a key that has since gone (shadows' legacy `type`) still saves. That is also
  why `environment.files` is absent: the viewer fetches it as the scene's HDR,
  so storing it would let a save point every visitor's browser at any URL.
  The hosted HDR for `preset` is the only environment a scene can have.

  A key it names with the wrong type is refused. Limits sit only where a value
  costs visitors: how often and how large the shadow bake renders, and how
  many lights draw a shadow.
*/

// zod 4 refuses Infinity and NaN for any number already.
const finite = z.number()
const nonNegative = finite.min(0)
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i)
const vector3 = z.tuple([finite, finite, finite])

/**
  The languages the viewer has words in, by language subtag. The same list as
  `VIEWER_LOCALES` in `@vctrl/core`, which this package does not depend on;
  the platform's settings spec holds the two together.
*/
export const VIEWER_LOCALES = ['en', 'de'] as const

/** A BCP 47 tag whose language the viewer has: `de`, `de-AT`, `en-GB`. */
const viewerLocale = z
	.string()
	.trim()
	.refine(
		(tag) => {
			try {
				const language = Intl.getCanonicalLocales(tag)[0]?.split('-')[0]
				return (VIEWER_LOCALES as readonly string[]).includes(language ?? '')
			} catch {
				return false
			}
		},
		`a BCP 47 language tag in ${VIEWER_LOCALES.join(' or ')}`
	)

/** The hosted environment maps, named `<type>-<label>`. */
export const ENVIRONMENT_PRESETS = [
	'nature-moonlit',
	'nature-park',
	'nature-park-overcast',
	'nature-snow',
	'night-building',
	'night-city',
	'night-pure-sky',
	'night-stars',
	'outdoor-golden-hour',
	'outdoor-noon',
	'outdoor-overcast',
	'outdoor-sky',
	'studio-key',
	'studio-natural',
	'studio-soft'
] as const

/** How a hosted environment map is encoded: the gain map JPEG or the HDR. */
export const ENVIRONMENT_QUALITIES = ['compressed', 'lossless'] as const

export const sceneBoundsSchema = z.object({
	enable: z.boolean().optional(),
	fit: z.boolean().optional(),
	clip: z.boolean().optional(),
	observe: z.boolean().optional(),
	margin: nonNegative.optional(),
	maxDuration: nonNegative.optional()
})

export const sceneControlsSchema = z.object({
	controlsTimeout: nonNegative.optional(),
	focusOnDoubleClick: z.boolean().optional(),
	makeDefault: z.boolean().optional(),
	enableRotate: z.boolean().optional(),
	enableZoom: z.boolean().optional(),
	enablePan: z.boolean().optional(),
	enableDamping: z.boolean().optional(),
	dampingFactor: nonNegative.optional(),
	rotateSpeed: nonNegative.optional(),
	panSpeed: nonNegative.optional(),
	zoomSpeed: nonNegative.optional(),
	autoRotate: z.boolean().optional(),
	autoRotateSpeed: finite.optional(),
	minPolarAngle: finite.optional(),
	maxPolarAngle: finite.optional(),
	minDistance: nonNegative.optional(),
	maxDistance: nonNegative.optional()
})

/** A flat stage the viewer paints behind the model. */
const sceneStageSchema = z.discriminatedUnion('type', [
	z.object({ type: z.literal('color'), color: hexColor }),
	z.object({
		type: z.literal('gradient'),
		top: hexColor,
		bottom: hexColor
	})
])

export const sceneEnvironmentSchema = z.object({
	preset: z.enum(ENVIRONMENT_PRESETS).optional(),
	environmentResolution: z.enum(['1k', '4k']).optional(),
	environmentQuality: z.enum(ENVIRONMENT_QUALITIES).optional(),
	environmentIntensity: nonNegative.optional(),
	background: z.boolean().optional(),
	backgroundIntensity: nonNegative.optional(),
	backgroundBlurriness: nonNegative.optional(),
	backdrop: sceneStageSchema.optional()
})

export const sceneShadowsSchema = z.object({
	enabled: z.boolean().optional(),
	temporal: z.boolean().optional(),
	frames: z.number().int().min(1).max(1000).optional(),
	resolution: z.number().int().min(16).max(4096).optional(),
	alphaTest: finite.optional(),
	cutoffScale: nonNegative.optional(),
	opacity: nonNegative.optional(),
	scale: nonNegative.optional(),
	colorBlend: nonNegative.optional(),
	color: hexColor.optional(),
	ao: z.boolean().optional(),
	aoIntensity: nonNegative.optional(),
	aoAtRest: z.boolean().optional(),
	contact: z
		.object({
			enabled: z.boolean().optional(),
			opacity: nonNegative.optional(),
			blur: nonNegative.optional(),
			scale: nonNegative.optional(),
			reach: nonNegative.optional()
		})
		.optional(),
	light: z
		.object({
			intensity: nonNegative.optional(),
			amount: z.number().int().min(1).max(64).optional(),
			radius: nonNegative.optional(),
			ambient: nonNegative.optional(),
			position: vector3.optional(),
			bias: finite.optional()
		})
		.optional(),
	baked: z
		.object({
			assetId: z.string(),
			signature: z.string(),
			basis: z
				.object({
					footprint: finite,
					radius: finite,
					vertexCount: nonNegative,
					nonCasting: nonNegative.optional()
				})
				.optional()
		})
		.optional()
})

/** A scene has at most one light per role, so at most three lights. */
export const SCENE_LIGHT_ROLES = ['key', 'fill', 'rim'] as const

/** `glow` lights everything around it; `spot` lights in one direction. */
export const SCENE_LOCAL_LIGHT_TYPES = ['glow', 'spot'] as const

/**
 * The most local lights a scene draws: each one costs every lit pixel on every
 * frame. The same limit as `MAX_LOCAL_LIGHTS` in `@vctrl/core`; the platform's
 * settings spec holds the two together.
 */
export const MAX_SCENE_LOCAL_LIGHTS = 4

/**
 * A light at a place in the scene, in the space hotspots and cameras use. It
 * casts no shadow and is never baked.
 */
const sceneLocalLightSchema = z.object({
	id: z.string().min(1),
	name: z.string().optional(),
	type: z.enum(SCENE_LOCAL_LIGHT_TYPES),
	enabled: z.boolean().optional(),
	position: vector3,
	/** Where a spot aims; absent, straight down. A glow ignores it. */
	target: vector3.optional(),
	/** 1 lights a surface half its reach away about as much as the environment. */
	intensity: nonNegative.optional(),
	color: hexColor.optional(),
	/** The distance at which its light has faded to nothing. */
	reach: finite.positive().optional(),
	/** A spot's cone, the full angle across it in degrees. */
	beam: finite.min(1).max(160).optional(),
	/** How gradually a spot's cone fades at its edge, 0 to 1. */
	softness: finite.min(0).max(1).optional(),
	/** Whether its light shows in the air: a cone for a spot, a halo for a glow. */
	beamVisible: z.boolean().optional(),
	/** How much the air shows that light, 0 to 1, apart from its strength. */
	haze: finite.min(0).max(1).optional()
})

/**
 * How a scene is lit: an environment and up to three environment lights, from
 * which every shadow follows, and up to four scene lights that cast none. Supersedes
 * `environment` and `shadows`, which stay accepted for scenes saved before it.
 */
export const sceneLightingSchema = z.object({
	environment: z
		.object({
			map: z.enum(ENVIRONMENT_PRESETS).optional(),
			resolution: z.enum(['1k', '4k']).optional(),
			/**
			 * `compressed` loads a gain map JPEG 7 to 25 times smaller than the HDR;
			 * `lossless` loads the HDR. Absent reads as `lossless`. Night maps
			 * with small colored lights have no compressed version and load
			 * lossless either way.
			 */
			quality: z.enum(ENVIRONMENT_QUALITIES).optional(),
			intensity: nonNegative.optional(),
			rotation: finite.optional()
		})
		.optional(),
	lights: z
		.array(
			z.object({
				role: z.enum(SCENE_LIGHT_ROLES),
				enabled: z.boolean().optional(),
				azimuth: finite.optional(),
				elevation: finite.min(-90).max(90).optional(),
				size: finite.min(0).max(180).optional(),
				intensity: nonNegative.optional(),
				color: hexColor.optional()
			})
		)
		// One light per role, which also caps a scene at three.
		.refine(
			(lights) =>
				new Set(lights.map((light) => light.role)).size === lights.length,
			'Each light role may appear once.'
		)
		.optional(),
	ground: z.object({ enabled: z.boolean().optional() }).optional(),
	background: z
		.discriminatedUnion('type', [
			z.object({
				type: z.literal('environment'),
				intensity: nonNegative.optional(),
				blur: nonNegative.optional()
			}),
			...sceneStageSchema.options,
			z.object({ type: z.literal('none') })
		])
		.optional(),
	occlusion: z
		.object({
			mode: z.enum(['off', 'live', 'baked']).optional(),
			live: z
				.object({
					intensity: nonNegative.optional(),
					atRest: z.boolean().optional()
				})
				.optional()
		})
		.optional(),
	bake: z.object({ lights: z.boolean().optional() }).optional(),
	localLights: z
		.array(sceneLocalLightSchema)
		.max(MAX_SCENE_LOCAL_LIGHTS)
		.refine(
			(lights) =>
				new Set(lights.map((light) => light.id)).size === lights.length,
			'Each local light id may appear once.'
		)
		.optional()
})

export const sceneNormalizationSchema = z.object({
	enabled: z.boolean(),
	minSize: nonNegative.optional(),
	maxSize: nonNegative.optional()
})

const unitInterval = z.number().min(0).max(1)
const linearColor = z.tuple([unitInterval, unitInterval, unitInterval])

/**
 * One edit to one of the model's own materials, as `@vctrl/core`'s
 * `MaterialOverride` holds it. Colors are linear, as glTF stores them.
 */
const materialOverrideShape = {
	name: z.string(),
	index: z.number().int().nonnegative(),
	fingerprint: z.string(),
	baseColor: linearColor.optional(),
	metallic: unitInterval.optional(),
	roughness: unitInterval.optional(),
	clearcoat: unitInterval.optional(),
	clearcoatRoughness: unitInterval.optional(),
	emissive: linearColor.optional(),
	emissiveStrength: nonNegative.optional(),
	opacity: unitInterval.optional(),
	alphaMode: z.enum(['OPAQUE', 'MASK', 'BLEND']).optional(),
	doubleSided: z.boolean().optional(),
	castShadow: z.boolean().optional(),
	receiveShadow: z.boolean().optional(),
	/** Texture slots emptied, so the factors alone drive them. */
	// At least one: an empty list is no edit, and would read as one.
	removeTextures: z
		.array(z.enum(['metallicRoughness']))
		.min(1)
		.optional()
}

/**
 * The schema's type, named, so the declarations of every schema holding it
 * refer to it rather than spelling it out again.
 */
export type SceneMaterialOverrideSchema = z.ZodObject<
	typeof materialOverrideShape
>

export const sceneMaterialOverrideSchema: SceneMaterialOverrideSchema =
	z.object(materialOverrideShape)

/** The look sections of a scene's settings; each one may be left out. */
export const sceneLookSchema = z.object({
	bounds: sceneBoundsSchema.optional(),
	controls: sceneControlsSchema.optional(),
	lighting: sceneLightingSchema.optional(),
	environment: sceneEnvironmentSchema.optional(),
	shadows: sceneShadowsSchema.optional(),
	normalization: sceneNormalizationSchema.optional(),
	materials: z.array(sceneMaterialOverrideSchema).optional()
})

export type SceneLook = z.infer<typeof sceneLookSchema>

/*
  The other five sections are normalized on the server by rules that also
  read the model (camera ids, clip names, hotspot anchors), so the contract
  carries them as JSON and the server's answer is what was stored.
*/
const section = z.record(z.string(), z.unknown())

const sceneSettingsSections = {
	...sceneLookSchema.shape,
	camera: section.optional(),
	interactions: z.array(section).optional(),
	animation: section.optional(),
	presentation: section.optional(),
	hotspots: z.array(section).optional()
}

/** `GET` and `PATCH /api/v1/scenes/:sceneId/settings`: the scene's settings. */
export const sceneSettingsSchema = z.object({
	settings: z.object(sceneSettingsSections),
	/** Absent from a server older than this field. */
	publication: z
		.object({
			status: z.enum(['published', 'draft']),
			publishedAt: z.iso.datetime().nullable(),
			/**
			 * Whether publishing now takes the GLB: the scene is a draft, its
			 * model changed, or a setting that is part of the file did, such as
			 * baked lighting or GPU textures. Also for a scene published before the
			 * server recorded what its file was made from. False: `{ model: 'live' }` does.
			 */
			modelFileRequired: z.boolean(),
			/**
			 * What publishing would change for visitors, by the name the Publisher
			 * gives it ("Camera", "Lighting"). While saves go live by themselves,
			 * "Model" stands for any change to the file, baked lighting included. Empty when they see everything
			 * saved. Null when the server cannot tell, which a publish with the
			 * GLB settles.
			 */
			unpublishedChanges: z.array(z.string()).nullable()
		})
		.optional()
})

export type SceneSettingsDocument = z.infer<typeof sceneSettingsSchema>

/**
 * `PATCH /api/v1/scenes/:sceneId/settings`: the sections to change. Each one
 * sent replaces the stored section whole; those left out stay as they are.
 *
 * `camera` is held to `@vctrl/core`'s camera schema, the one the server
 * applies: a camera it would refuse (an fov outside (0, 180), no scene camera
 * to open on) fails this schema's parse, which the CLI runs before sending.
 * `client.updateSceneSettings` sends what it is given and the server refuses.
 * `camera` and `hotspots` then go through the publisher's save parser on the
 * server, which refuses what a publisher save would: a hotspot or interaction
 * naming a camera that is gone, a hotspot id that is not a UUID, artwork the
 * scene does not link. Send both in one call to change a link from either end.
 *
 * Interactions, animation, normalization and materials stay read-only. When
 * the publisher changes them it derives other state from the loaded model
 * (clips matched to the model's, positions moved to a new scale, the model
 * itself re-derived with the edits), which the server cannot, so sending one
 * is refused rather than ignored.
 */
export const updateSceneSettingsInputSchema = z.strictObject({
	bounds: sceneBoundsSchema.optional(),
	controls: sceneControlsSchema.optional(),
	lighting: sceneLightingSchema.optional(),
	environment: sceneEnvironmentSchema.optional(),
	shadows: sceneShadowsSchema.optional(),
	camera: cameraSettingsSchema.optional(),
	hotspots: z.array(section).optional(),
	// The viewer's chrome. `compressTexturesForGpu` is accepted so a section
	// read from `GET` can be sent back, and ignored: the publisher stores it
	// against the optimization preset, which the server does not decide.
	presentation: z
		.strictObject({
			showInfoPopover: z.boolean().optional(),
			showSceneViewReturn: z.boolean().optional(),
			showLoadingThumbnail: z.boolean().optional(),
			compressTexturesForGpu: z.boolean().optional(),
			altText: z.string().optional(),
			showFullscreenButton: z.boolean().optional(),
			showViewButtons: z.boolean().optional(),
			showInteractionHint: z.boolean().optional(),
			unloadWhenOffscreen: z.boolean().optional(),
			interactionStart: z.enum(['immediate', 'tap']).optional(),
			locale: viewerLocale.optional(),
			materialVariant: z.string().min(1).optional(),
			showMaterialVariantPicker: z.boolean().optional()
		})
		.optional()
})

export type UpdateSceneSettingsInput = Omit<
	z.infer<typeof updateSceneSettingsInputSchema>,
	'camera'
> & {
	/**
	 * Typed as the schema takes it (vectors as `[x, y, z]` or `{ x, y, z }`),
	 * or as `getSceneSettings` returns it, so a camera read can be sent back
	 * changed. Either way the server holds it to the schema.
	 */
	camera?:
		| z.input<typeof updateSceneSettingsInputSchema>['camera']
		| Record<string, unknown>
}
