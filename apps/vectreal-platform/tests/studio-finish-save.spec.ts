/**
 * A save never sends the studio finish: it stays on the author's device. The
 * save hands back what the saved scene's finish would be made from, which is
 * the key the device keeps the finish under.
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

	it('hands back the finish source the commit answered with', async () => {
		const source = JSON.stringify({ model: ['a'], bakes: 'x' })

		expect(
			(await save({ sceneId: 's1', finishSource: source })).result.finishSource
		).toBe(source)
		expect(
			(await save({ sceneId: 's1', unchanged: true, finishSource: source }))
				.result.finishSource
		).toBe(source)
	})

	it('reads no finish source from a commit that sent none', async () => {
		expect((await save({ sceneId: 's1' })).result.finishSource).toBeNull()
	})
})
