import { SceneSettingsParser } from './scene-settings.parser.server'

/**
 * The studio finish stays on the author's device, so a commit no longer
 * carries one. A tab still on the release before sends `studioFinish` while a
 * deploy rolls out: its save must still go through, with the field dropped.
 */

const BUFFER_ID = '11111111-1111-4111-8111-111111111111'
const FINISH_ID = '44444444-4444-4444-8444-444444444444'

describe('a commit from a release that still sent the studio finish', () => {
	it('parses, and carries no finish', () => {
		const result = SceneSettingsParser.parseSceneSettingsRequestData({
			action: 'commit-scene-save',
			sceneId: '33333333-3333-4333-8333-333333333333',
			settings: {},
			meta: { name: 'Chair' },
			sceneAssetIds: [BUFFER_ID],
			studioFinish: JSON.stringify({
				assetId: FINISH_ID,
				reports: { occlusion: { baked: ['body'], skipped: [] } },
				unencoded: true
			})
		})

		if (result instanceof Response) throw new Error('expected a parsed request')
		expect(result.sceneAssetIds).toEqual([BUFFER_ID])
		expect(result).not.toHaveProperty('studioFinish')
	})
})
