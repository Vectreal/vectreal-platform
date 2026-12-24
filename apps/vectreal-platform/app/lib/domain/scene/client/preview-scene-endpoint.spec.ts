import { expect, it } from 'vitest'

import {
	asksForSavedVersion,
	buildPreviewSceneEndpoint
} from './preview-scene-endpoint'

it.each([true, false, undefined])(
	'asks for the saved version only when told to (%s)',
	(savedVersion) => {
		const endpoint = buildPreviewSceneEndpoint({
			sceneId: 'scene-1',
			projectId: 'project-1',
			savedVersion
		})
		expect(asksForSavedVersion(new URL(endpoint, 'https://v.test'))).toBe(
			savedVersion === true
		)
	}
)
