/**
 * A page that told its author the save stays private says so with the save, so
 * a server that has not been told yet keeps the promise. And a save answers
 * the time the server gave it, unchanged or not: a publish names it.
 */
import { afterEach, expect, it, vi } from 'vitest'

import { executeSceneSaveOrchestrator } from '../app/lib/domain/scene/client/scene-save-orchestrator'
import { ok, stubSceneApi } from './fixtures/scene-api-stub'

const save = async (promisedPrivate: boolean, unchanged = false) => {
	let sent: unknown
	stubSceneApi(async (form) => {
		switch (form.get('action')) {
			case 'prepare-scene-upload':
				return ok({ sceneId: 's1', projectId: 'p1', existingAssets: {} })
			case 'upload-scene-gltf':
				return ok({ assetId: 'gltf' })
			default:
				sent = form.get('promisedPrivate')
				return ok({
					sceneId: 's1',
					unchanged,
					updatedAt: 'saved-at',
					stats: { sceneId: 's1' }
				})
		}
	})
	const result = await executeSceneSaveOrchestrator({
		userId: 'u1',
		csrfToken: 'csrf-token',
		currentSceneId: 's1',
		currentSettings: {} as never,
		sceneMetaState: { name: 'Chair' } as never,
		lastSavedSceneMeta: { name: 'Chair' } as never,
		lastSavedSettings: {} as never,
		optimizationSettings: {},
		optimizationReport: null,
		options: { promisedPrivate },
		createRequestId: () => 'req-1',
		prepareGltfDocumentForUpload: async () => ({
			data: { asset: { version: '2.0' } },
			assets: new Map()
		}),
		captureSceneThumbnail: async () => null
	})
	return { sent, result }
}

afterEach(() => vi.unstubAllGlobals())

it('sends the promise, and nothing where none was made', async () => {
	expect((await save(true)).sent).toBe('true')
	expect((await save(false)).sent).toBeNull()
})

it.each([false, true])(
	'answers when the scene was saved, and what is live (unchanged: %s)',
	async (unchanged) => {
		expect((await save(true, unchanged)).result).toMatchObject({
			updatedAt: 'saved-at',
			stats: { sceneId: 's1' }
		})
	}
)
