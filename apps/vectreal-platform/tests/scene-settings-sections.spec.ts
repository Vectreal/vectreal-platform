/**
 * The layers each name every settings section in a table the compiler checks
 * against `SceneSettings`. What the compiler cannot check is that those
 * tables agree with the two contracts outside TypeScript's reach: the
 * database's columns and the SDK's zod schemas. This holds both.
 */

import { sceneSettingsSchema, updateSceneSettingsInputSchema } from '@vctrl/sdk'
import { getTableColumns } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import { sceneSettings } from '../app/db/schema/project/scene-settings'
import { SCENE_SETTINGS_SECTIONS } from '../app/lib/domain/scene/scene-settings-comparison'

const sections = Object.keys(SCENE_SETTINGS_SECTIONS).sort()

const storedIn = (storage: 'column' | 'table') =>
	Object.entries(SCENE_SETTINGS_SECTIONS)
		.filter(([, where]) => where === storage)
		.map(([section]) => section)

describe('scene settings sections against the database', () => {
	const columns = Object.keys(getTableColumns(sceneSettings))

	it('stores every column section in a column of that name', () => {
		for (const section of storedIn('column')) {
			expect(columns, section).toContain(section)
		}
	})

	// The row's own bookkeeping. Anything else is a column no section owns,
	// which a save never writes and a read never returns.
	it('leaves no column unaccounted for', () => {
		const rowColumns = [
			'id',
			'sceneId',
			'createdBy',
			'createdAt',
			'updatedAt',
			'studioFinish'
		]
		expect(columns.sort()).toEqual(
			[...storedIn('column'), ...rowColumns].sort()
		)
	})
})

describe('scene settings sections against the SDK', () => {
	it('reads every section', () => {
		expect(
			Object.keys(sceneSettingsSchema.shape.settings.shape).sort()
		).toEqual(sections)
	})

	/*
	  Refused by the write schema, which is strict: the Publisher derives them
	  from the loaded model (clips matched to the model's, positions moved to a
	  new scale), which the server cannot.
	*/
	const readOnly = ['animation', 'interactions', 'materials', 'normalization']

	it('lets every other section be written', () => {
		const writable = Object.keys(updateSceneSettingsInputSchema.shape)
		expect(writable.filter((section) => readOnly.includes(section))).toEqual([])
		expect([...writable, ...readOnly].sort()).toEqual(sections)
	})
})
