import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { leavesForEmptyStage } from './use-scene-source'

const none = { sceneId: null, generationId: null }

describe('leavesForEmptyStage', () => {
	it('resets when a saved scene is left for the bare publisher', () => {
		expect(leavesForEmptyStage({ ...none, sceneId: 's1' }, none)).toBe(true)
	})

	it('resets when Back leaves an opened variant', () => {
		expect(leavesForEmptyStage({ ...none, generationId: 'j1' }, none)).toBe(
			true
		)
	})

	it('keeps the model when saving a variant moves the URL to its new scene', () => {
		expect(
			leavesForEmptyStage(
				{ ...none, generationId: 'j1' },
				{ ...none, sceneId: 's1' }
			)
		).toBe(false)
	})

	it('does nothing on the bare publisher, where a dropped file is unsaved', () => {
		expect(leavesForEmptyStage(none, none)).toBe(false)
	})
})

/*
  A source guard: the hook needs the whole route to render. A first save moves
  the route to the scene it made, which re-applies the scene already on
  screen; its undo steps must survive that, as `useApplySceneSettings` tests.
*/
describe('the scene a first save made', () => {
	it('keeps its undo history when the route moves to it', () => {
		const source = readFileSync(
			join(import.meta.dirname, 'use-scene-source.ts'),
			'utf8'
		)
		expect(source).toMatch(
			/history: isJustSavedSceneRef\.current \? 'keep' : 'start'/
		)
	})
})

/*
  A source guard for the same reason. Without the time, a publish of a scene
  just opened would name no save, and be refused as if somebody had saved it.
*/
describe('the scene the route opens', () => {
	it('keeps the time of the save it shows', () => {
		const source = readFileSync(
			join(import.meta.dirname, 'use-scene-source.ts'),
			'utf8'
		)
		expect(source).toMatch(
			/setLastSavedSceneMeta\(meta\)\s*setLastSavedAt\(manifest\.settingsUpdatedAt\)/
		)
	})
})
