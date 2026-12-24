/**
 * A save never sends the studio finish, and hands nothing about one back: it
 * stays on the author's device, kept under what its bakes read.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { executeSceneSaveOrchestrator } from '../app/lib/domain/scene/client/scene-save-orchestrator'
import { ok, stubSceneApi } from './fixtures/scene-api-stub'

async function save(commitResponse: Record<string, unknown>) {
	const uploaded: string[] = []
	let commit: FormData | null = null
	stubSceneApi(async (form) => {
		const action = form.get('action')
		if (action === 'prepare-scene-upload') {
			return ok({ sceneId: 's1', projectId: 'p1', existingAssets: {} })
		}
		if (action === 'upload-scene-asset') {
			uploaded.push((form.get('file') as File).name)
			return ok({ assetId: 'asset-new' })
		}
		if (action === 'upload-scene-gltf') return ok({ assetId: 'gltf-1' })
		commit = form
		return ok(commitResponse)
	})

	const result = await executeSceneSaveOrchestrator({
		userId: 'u1',
		csrfToken: 'csrf-token',
		currentSceneId: 's1',
		currentSettings: { lighting: { occlusion: { mode: 'baked' } } },
		sceneMetaState: { name: 'Chair' } as never,
		lastSavedSceneMeta: { name: 'Chair' } as never,
		lastSavedSettings: {} as never,
		optimizationSettings: {},
		optimizationReport: null,
		createRequestId: () => 'req-1',
		prepareGltfDocumentForUpload: async () => ({
			data: { asset: { version: '2.0' } },
			assets: new Map()
		}),
		captureSceneThumbnail: async () => null
	})

	return { uploaded, commit: commit! as FormData, result }
}

describe('a save and the studio finish', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('uploads no finish and sends none with the commit', async () => {
		const { uploaded, commit } = await save({ sceneId: 's1' })

		expect(uploaded).not.toContain('studio-finish.glb')
		expect(commit.has('studioFinish')).toBe(false)
	})

	it('hands back nothing about a finish, changed or unchanged', async () => {
		expect((await save({ sceneId: 's1' })).result).not.toHaveProperty(
			'finishSource'
		)
		expect(
			(await save({ sceneId: 's1', unchanged: true })).result
		).not.toHaveProperty('finishSource')
	})
})
