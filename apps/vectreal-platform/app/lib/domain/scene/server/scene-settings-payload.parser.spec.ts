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

	it("keeps a material edit's texture removal, and refuses a slot it does not know", () => {
		const parse = (removeTextures: unknown) =>
			parseSettingsData({
				settings: JSON.stringify({
					materials: [
						{ name: 'Disc', index: 0, fingerprint: 'a1', removeTextures }
					]
				})
			})
		const kept = parse(['metallicRoughness'])
		if (kept instanceof Response) throw new Error('the parser refused it')
		expect(kept.materials?.[0].removeTextures).toEqual(['metallicRoughness'])
		expect(parse(['baseColor'])).toBeInstanceOf(Response)
		// An empty list removes nothing, so it is no edit.
		expect(parse([])).toBeInstanceOf(Response)
	})
})
