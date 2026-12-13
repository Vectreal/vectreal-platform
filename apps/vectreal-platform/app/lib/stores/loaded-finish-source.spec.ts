/**
 * The publisher loader seeds the saved scene's finish source once per scene;
 * saves own it after that, so an older or foreign revalidation never puts a
 * source on screen that describes another model.
 */
import { describe, expect, it } from 'vitest'

import { loadedFinishSource } from './publisher-config-store'

describe('the finish source a load contributes', () => {
	it('is the loaded source for a scene just opened', () => {
		expect(loadedFinishSource(null, 's1', 'a')).toEqual({
			sceneId: 's1',
			source: 'a'
		})
		expect(
			loadedFinishSource({ sceneId: 's0', source: 'z' }, 's1', 'a')
		).toEqual({ sceneId: 's1', source: 'a' })
	})

	it('leaves what a save set for the same scene', () => {
		const saved = { sceneId: 's1', source: 'after-save' }

		expect(loadedFinishSource(saved, 's1', 'older-load')).toBe(saved)
	})

	it('is nothing without a scene', () => {
		expect(loadedFinishSource({ sceneId: 's1', source: 'a' }, null, null)).toBe(
			null
		)
	})
})
