import {
	hasOptimizationChanges,
	hasSceneMetaChanged,
	hasUnsavedSceneChanges,
	isSaveActionBlocked,
	resolveSaveAvailability
} from '.'

import type { SceneSettings } from '@vctrl/core'

describe('scene save state', () => {
	it('blocks save with nothing on the stage, ahead of every other reason', () => {
		for (const userId of [undefined, 'user-1']) {
			for (const hasChanges of [false, true]) {
				expect(
					resolveSaveAvailability({
						isModelUpdating: false,
						hasModel: false,
						isOpeningSavedScene: false,
						userId,
						hasChanges
					})
				).toEqual({ canSave: false, reason: 'no-model' })
			}
		}
	})

	/*
	  A saved scene on its way onto the stage is the stored scene, not an empty
	  stage: the button read "Save" for the whole load, as if it were unsaved.
	*/
	it('reports a saved scene still loading as opening, never as savable', () => {
		for (const userId of [undefined, 'user-1']) {
			for (const hasChanges of [false, true]) {
				const availability = resolveSaveAvailability({
					isModelUpdating: false,
					hasModel: false,
					isOpeningSavedScene: true,
					userId,
					hasChanges
				})

				expect(availability).toEqual({ canSave: false, reason: 'opening' })
				expect(isSaveActionBlocked(availability)).toBe(true)
			}
		}
	})

	it('lets a Save control refuse every reason but a missing account', () => {
		expect(isSaveActionBlocked({ canSave: true, reason: 'ready' })).toBe(false)
		expect(isSaveActionBlocked({ canSave: false, reason: 'no-user' })).toBe(
			false
		)
		for (const reason of [
			'opening',
			'no-model',
			'no-unsaved-changes'
		] as const) {
			expect(isSaveActionBlocked({ canSave: false, reason }), reason).toBe(true)
		}
	})

	it('blocks save with no user', () => {
		expect(
			resolveSaveAvailability({
				isModelUpdating: false,
				hasModel: true,
				isOpeningSavedScene: false,
				userId: undefined,
				hasChanges: true
			})
		).toEqual({ canSave: false, reason: 'no-user' })
	})

	it('returns ready when live dirty state is true', () => {
		expect(
			resolveSaveAvailability({
				isModelUpdating: false,
				hasModel: true,
				isOpeningSavedScene: false,
				userId: 'user-1',
				hasChanges: true
			})
		).toEqual({ canSave: true, reason: 'ready' })
	})

	it('reports no-unsaved-changes with no changes', () => {
		expect(
			resolveSaveAvailability({
				isModelUpdating: false,
				hasModel: true,
				isOpeningSavedScene: false,
				userId: 'user-1',
				hasChanges: false
			})
		).toEqual({ canSave: false, reason: 'no-unsaved-changes' })
	})

	it('ignores thumbnail-only scene meta changes for dirty tracking', () => {
		expect(
			hasSceneMetaChanged(
				{
					name: 'Scene A',
					description: 'Primary scene',
					thumbnailUrl: '/api/scenes/1/thumbnail/new'
				},
				{
					name: 'Scene A',
					description: 'Primary scene',
					thumbnailUrl: '/api/scenes/1/thumbnail/old'
				}
			)
		).toBe(false)
	})

	// A `data:` URL can only come from the user capturing one in this session —
	// the server never returns one — so it is a real unsaved change.
	it('detects a manually captured thumbnail as a change', () => {
		expect(
			hasSceneMetaChanged(
				{
					name: 'Scene A',
					description: 'Primary scene',
					thumbnailUrl: 'data:image/webp;base64,AAAA'
				},
				{
					name: 'Scene A',
					description: 'Primary scene',
					thumbnailUrl: '/api/scenes/1/thumbnail/old'
				}
			)
		).toBe(true)
	})

	it('still detects editable scene meta changes', () => {
		expect(
			hasSceneMetaChanged(
				{
					name: 'Scene B',
					description: 'Updated',
					thumbnailUrl: '/api/scenes/1/thumbnail/current'
				},
				{
					name: 'Scene A',
					description: 'Updated',
					thumbnailUrl: '/api/scenes/1/thumbnail/current'
				}
			)
		).toBe(true)
	})

	it('treats a never-saved scene as having unsaved changes', () => {
		const currentSettings = { environment: 'studio' } as SceneSettings

		expect(
			hasUnsavedSceneChanges({
				suppressDirtyDetection: false,
				currentSettings,
				lastSavedSettings: null,
				sceneMetaState: {
					name: 'New scene',
					description: '',
					thumbnailUrl: ''
				},
				lastSavedSceneMeta: null,
				reportSignature: null,
				lastSavedReportSignature: null,
				passRevision: 0,
				savedPassRevision: 0
			})
		).toBe(true)
	})

	it('detects no changes once a baseline has been saved and nothing edited', () => {
		const settings = { environment: 'studio' } as SceneSettings
		const sceneMeta = { name: 'Scene A', description: '', thumbnailUrl: '' }

		expect(
			hasUnsavedSceneChanges({
				suppressDirtyDetection: false,
				currentSettings: settings,
				lastSavedSettings: settings,
				sceneMetaState: sceneMeta,
				lastSavedSceneMeta: sceneMeta,
				reportSignature: null,
				lastSavedReportSignature: null,
				passRevision: 0,
				savedPassRevision: 0
			})
		).toBe(false)
	})

	/*
	  Optimization changes the document, so a pass run since the last save is
	  unsaved. This used to be read off the scene size against the stored one,
	  which made the size the client reported part of the save.
	*/
	describe('optimization changes', () => {
		const unchanged = { reportSignature: null, lastSavedReportSignature: null }

		it('counts a pass run since the last save', () => {
			expect(
				hasOptimizationChanges({
					...unchanged,
					passRevision: 3,
					savedPassRevision: 2
				})
			).toBe(true)
		})

		it('counts nothing when no pass ran since', () => {
			expect(
				hasOptimizationChanges({
					...unchanged,
					passRevision: 3,
					savedPassRevision: 3
				})
			).toBe(false)
		})

		it('counts a document nothing saved describes', () => {
			expect(
				hasOptimizationChanges({
					...unchanged,
					passRevision: 0,
					savedPassRevision: null
				})
			).toBe(true)
		})

		it('counts a report that differs from the one last saved', () => {
			expect(
				hasOptimizationChanges({
					reportSignature: 'b',
					lastSavedReportSignature: 'a',
					passRevision: 3,
					savedPassRevision: 3
				})
			).toBe(true)
		})
	})

	// A save uploads the model on stage; one still becoming what the settings
	// say would be stored as something they do not describe.
	it('waits for the model to finish updating before a save', () => {
		const args = {
			hasModel: true,
			isOpeningSavedScene: false,
			userId: 'user-1',
			isModelUpdating: true
		}
		expect(resolveSaveAvailability({ ...args, hasChanges: true })).toEqual({
			canSave: false,
			reason: 'updating-model'
		})
		expect(resolveSaveAvailability({ ...args, hasChanges: false })).toEqual({
			canSave: false,
			reason: 'no-unsaved-changes'
		})
		// Signing in to save hands the model over as a draft.
		const signedOut = resolveSaveAvailability({
			...args,
			userId: undefined,
			hasChanges: true
		})
		expect(signedOut).toEqual({ canSave: false, reason: 'updating-model' })
		expect(isSaveActionBlocked(signedOut)).toBe(true)
	})
})
