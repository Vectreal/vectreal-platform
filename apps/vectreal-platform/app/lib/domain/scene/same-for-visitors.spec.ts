import { PERSISTED_BAKE_FILENAME, SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import {
	balancedPreset,
	originalPreset
} from '../../../constants/optimizations'
import { sameForVisitors, sameSceneText } from './same-for-visitors'

import type { SceneSettings } from '@vctrl/core'

const settings = {
	bounds: { margin: 1 },
	shadows: { baked: { assetId: 'old', signature: 'old' } }
} as SceneSettings
const save = (change: Partial<Parameters<typeof sameForVisitors>[0]> = {}) =>
	sameForVisitors({
		scene: { name: 'Chair', description: null },
		meta: { name: 'Chair', description: '' },
		stored: { settings: settings as never, hotspots: [] },
		settings,
		swappedAssetNames: [],
		storedOptimizations: null,
		optimizations: originalPreset,
		...change
	})

describe('sameForVisitors', () => {
	it('holds for the same scene, and for one the app only drew again', () => {
		expect(save()).toBe(true)
		expect(
			save({
				settings: {
					...settings,
					shadows: { baked: { assetId: 'new', signature: 'new' } }
				} as SceneSettings,
				swappedAssetNames: [PERSISTED_BAKE_FILENAME, SCENE_THUMBNAIL_FILENAME]
			})
		).toBe(true)
		expect(
			save({ stored: { settings: { bounds: { margin: 1 } }, hotspots: [] } })
		).toBe(true)
	})

	it.each([
		[
			'a setting',
			{ settings: { ...settings, bounds: { margin: 2 } } as never }
		],
		[
			'a shadow setting beside its image',
			{ settings: { ...settings, shadows: { type: 'contact' } } as never }
		],
		['the name', { meta: { name: 'Table', description: '' } }],
		['the description', { meta: { name: 'Chair', description: 'New' } }],
		['a model file', { swappedAssetNames: ['texture.png'] }],
		['the optimization', { optimizations: balancedPreset }]
	])('does not hold once %s differs', (_, change) => {
		expect(save(change)).toBe(false)
	})
})

describe('sameSceneText', () => {
	it('reads a blank name as nothing sent, and ignores space around it', () => {
		const stored = { name: 'Chair', description: 'Oak' }
		expect(sameSceneText({ name: ' ', description: 'x' }, stored)).toBe(true)
		expect(
			sameSceneText({ name: ' Chair ', description: ' Oak ' }, stored)
		).toBe(true)
		expect(sameSceneText({ name: 'Chair' }, stored)).toBe(false)
	})
})
