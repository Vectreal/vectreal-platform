import type { Optimizations, SceneSettings } from '@vctrl/core'

/**
 * The code of the 409 a publish without a GLB gets when the live one no longer
 * fits the saved scene.
 */
export const MODEL_FILE_REQUIRED = 'model_file_required'

/**
 * The scene as visitors see it, stored beside the published GLB while later
 * saves stay private.
 *
 * Unredacted, as `scene_settings` is: what an embed may show is decided on
 * every read, so a stricter rule reaches scenes already live.
 */
export interface LiveSceneCopy {
	name: string
	description: string | null
	thumbnailUrl: string | null
	/** Every section, markers included. */
	settings: SceneSettings
	/** What the model was optimized with. Only names a change; nothing serves it. */
	optimizationSettings: Optimizations | null
}
