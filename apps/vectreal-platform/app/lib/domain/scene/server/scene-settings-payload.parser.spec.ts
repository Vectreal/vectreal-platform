import { describe, expect, it } from 'vitest'

import { parseSettingsData } from './scene-settings-payload.parser.server'

describe('parseSettingsData', () => {
	it('returns the settings sections and none of the other keys sent', () => {
		const parsed = parseSettingsData({
			settings: JSON.stringify({
				bounds: { margin: 2 },
				sceneId: 'another-scene',
				id: 'another-row',
				createdBy: 'someone-else',
				studioFinish: { assetId: 'an-asset' }
			})
		})
		if (parsed instanceof Response) throw new Error('the parser refused it')
		for (const key of ['sceneId', 'id', 'createdBy', 'studioFinish']) {
			expect(parsed).not.toHaveProperty(key)
		}
		expect(parsed.bounds).toEqual({ margin: 2 })
	})
})
