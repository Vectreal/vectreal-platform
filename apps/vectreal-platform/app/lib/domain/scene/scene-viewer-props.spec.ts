import { describe, expect, it } from 'vitest'

import {
	defaultLighting,
	withSceneSettingsDefaults
} from '../../../constants/viewer-defaults'
import { sceneViewerProps } from './scene-viewer-props'

import type { SceneSettings } from '@vctrl/core'

describe('sceneViewerProps', () => {
	it('hands each section to the viewer prop that draws it', () => {
		// Every section defined, so a section mapped to nothing fails here
		// rather than matching an undefined value.
		const settings: SceneSettings = {
			...withSceneSettingsDefaults({}),
			animation: {
				enabled: true,
				mode: 'sequence',
				autoplay: true,
				loopSequence: false,
				showControls: true,
				clips: []
			},
			lighting: defaultLighting,
			hotspots: []
		}
		for (const [section, value] of Object.entries(settings)) {
			// interactions and presentation draw nothing; the next spec holds them.
			if (section === 'interactions' || section === 'presentation') continue
			expect(value, section).toBeDefined()
		}

		expect(sceneViewerProps(settings)).toEqual({
			animationOptions: settings.animation,
			boundsOptions: settings.bounds,
			cameraOptions: settings.camera,
			controlsOptions: settings.controls,
			envOptions: settings.environment,
			lighting: settings.lighting,
			normalizationOptions: settings.normalization,
			shadowsOptions: settings.shadows,
			hotspots: settings.hotspots
		})
	})

	it('draws nothing from interactions or presentation itself', () => {
		const settings: SceneSettings = { interactions: [], presentation: {} }
		const props = sceneViewerProps(settings)
		expect(Object.values(props).every((value) => value === undefined)).toBe(
			true
		)
	})
})
