import type { SceneSettingsKey } from './scene-settings-sections'
import type { SceneSettings } from '@vctrl/core'
import type { VectrealViewerProps } from '@vctrl/viewer'

type ViewerPropsOf = {
	[K in SceneSettingsKey]: (
		value: SceneSettings[K]
	) => Partial<VectrealViewerProps>
}

/**
 * Which viewer props each settings section becomes when a scene is shown as
 * saved. Keyed by every section, so a section added to `SceneSettings` fails
 * to compile here until it is given its props, and every surface that shows
 * a scene (the Publisher, the embed and its previews, the example scenes)
 * picks them up from this one place.
 *
 * A surface overrides a prop it adapts (the Publisher's editing camera, the
 * embed's phone-safe shadows) after spreading these, and names why there.
 */
const VIEWER_PROPS: ViewerPropsOf = {
	animation: (animationOptions) => ({ animationOptions }),
	bounds: (boundsOptions) => ({ boundsOptions }),
	camera: (cameraOptions) => ({ cameraOptions }),
	controls: (controlsOptions) => ({ controlsOptions }),
	environment: (envOptions) => ({ envOptions }),
	lighting: (lighting) => ({ lighting }),
	normalization: (normalizationOptions) => ({ normalizationOptions }),
	shadows: (shadowsOptions) => ({ shadowsOptions }),
	hotspots: (hotspots) => ({ hotspots }),
	// Not drawn by the viewer: the embed runtime runs them against its events.
	interactions: () => ({}),
	// Visitor chrome, which each surface decides with its own context: the
	// Publisher shows it only in preview, the embed asks its host page.
	presentation: () => ({}),
	// Already applied to the model the scene loads.
	materials: () => ({})
}

/** The viewer props of a scene's settings, as `VIEWER_PROPS` maps them. */
export function sceneViewerProps(
	settings: SceneSettings
): Partial<VectrealViewerProps> {
	return Object.assign(
		{},
		...(Object.keys(VIEWER_PROPS) as SceneSettingsKey[]).map((key) =>
			viewerPropsOf(key, settings[key])
		)
	)
}

function viewerPropsOf<K extends SceneSettingsKey>(
	key: K,
	value: SceneSettings[K]
) {
	return VIEWER_PROPS[key](value)
}
