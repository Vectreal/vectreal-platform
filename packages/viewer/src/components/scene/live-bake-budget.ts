/**
 * Whether a viewer may bake the ground shadow live, where it has no valid
 * stored bake to show.
 *
 * A live bake renders the whole model into eight shadow maps and the light
 * map on every one of its 48 frames. The published Porsche, 1,664 meshes,
 * peaked at 24,975 draw calls in one frame doing it, and iOS Safari dropped
 * the WebGL context under that load. A surface that only shows scenes -
 * the dashboard, `/preview`, an embed - draws the contact shadow instead
 * whenever that would happen.
 */

/** Who may bake live: anyone, or only a device and scene within the budget. */
export type LiveShadowBake = 'always' | 'within-budget'

export type LiveBakeSkipReason = 'touch_device' | 'over_budget'

/**
 * The most draw calls one bake frame may issue on a desktop. Above the
 * Porsche's 21,632 (its published lighting, one light) and 24,960 (the
 * publisher's two-light default), measured at 24,975: a desktop bakes it in a
 * couple of seconds, so a scene that heavy still bakes there.
 */
export const LIVE_BAKE_DRAW_BUDGET = 30_000

/**
 * Whether the device's primary pointer is coarse: a phone or a tablet.
 *
 * A touch laptop whose primary pointer is a trackpad or mouse reports `fine`
 * and counts as a desktop on purpose: it has a desktop GPU's memory, and the
 * limit this guards is the phone's.
 */
export const hasCoarsePrimaryPointer = (): boolean =>
	typeof window !== 'undefined' &&
	typeof window.matchMedia === 'function' &&
	window.matchMedia('(pointer: coarse)').matches

/**
 * Draw calls one live bake frame issues, from what it renders:
 *
 * - each of the bake's shadow lights renders the model into its shadow map;
 * - the light-map pass renders the model once, and each scene light, which
 *   casts its own shadow, renders it into that light's map first;
 * - the frame itself renders the model once, with the scene lights' shadow
 *   maps again, and once more into the transmission target when a material
 *   transmits.
 *
 * Checked against the Porsche in WebKit: 1,664 meshes, two scene lights and
 * transmission give 1,664 × 15 = 24,960, against 24,975 measured; the rest
 * is the plane and the composer.
 */
export const estimateLiveBakeDraws = ({
	meshCount,
	bakeShadowLights,
	sceneLights,
	transmissive
}: {
	meshCount: number
	bakeShadowLights: number
	sceneLights: number
	transmissive: boolean
}): number => {
	const lightMapPass = 1 + sceneLights
	const framePass = 1 + sceneLights + (transmissive ? 1 : 0)
	return meshCount * (bakeShadowLights + lightMapPass + framePass)
}

/**
 * The most draw calls the bake's own samples may add to one frame. The frame
 * itself, drawn at the full resolution of the screen, costs far more than a
 * sample (a sample draws the model into small shadow maps and the light map),
 * so a model light enough takes several samples a frame and settles in a
 * fraction of the frames, while a heavy one stays at one, as before.
 */
export const BAKE_SAMPLE_DRAW_BUDGET = 4_000

/**
 * The most samples a bake takes in one frame, however light the model. A
 * sample also fills the bake's eight shadow maps and its light map whatever
 * the model, about 4 ms of an Apple M4's GPU on a one-mesh chair, so this
 * keeps a light model's frames near 30 fps there.
 */
export const MAX_BAKE_SAMPLES_PER_FRAME = 4

/**
 * A frame slower than this, in seconds, means the device has no room for more
 * than one sample: the bake goes back to one a frame until frames are quick
 * again.
 */
export const SLOW_BAKE_FRAME_SECONDS = 1 / 30

/**
 * How many samples a live bake takes each frame: as many as fit
 * {@link BAKE_SAMPLE_DRAW_BUDGET}, at least one. A sample draws the model into
 * each of the bake's shadow maps and once into the light map; the scene's own
 * lights draw nothing in it.
 */
export const bakeSamplesPerFrame = ({
	meshCount,
	bakeShadowLights
}: {
	meshCount: number
	bakeShadowLights: number
}): number => {
	const perSample = Math.max(1, meshCount) * (bakeShadowLights + 1)
	return Math.min(
		MAX_BAKE_SAMPLES_PER_FRAME,
		Math.max(1, Math.floor(BAKE_SAMPLE_DRAW_BUDGET / perSample))
	)
}

/**
 * The samples a temporal bake takes this frame: `samplesPerFrame`, or one
 * after a frame slower than {@link SLOW_BAKE_FRAME_SECONDS}, never more than
 * the `remaining` frames the bake has left, and at least one.
 */
export const samplesThisFrame = ({
	delta,
	samplesPerFrame,
	remaining
}: {
	/** The last frame's length, in seconds. */
	delta: number
	samplesPerFrame: number
	remaining: number
}): number => {
	const perFrame = delta > SLOW_BAKE_FRAME_SECONDS ? 1 : samplesPerFrame
	return Math.max(1, Math.min(perFrame, remaining))
}

/** Why a live bake should not run here, or null when it may. */
export const liveBakeSkipReason = ({
	mode,
	coarsePointer,
	estimatedDraws
}: {
	mode: LiveShadowBake
	coarsePointer: boolean
	estimatedDraws: number
}): LiveBakeSkipReason | null => {
	if (mode === 'always') return null
	if (coarsePointer) return 'touch_device'
	if (estimatedDraws > LIVE_BAKE_DRAW_BUDGET) return 'over_budget'
	return null
}
