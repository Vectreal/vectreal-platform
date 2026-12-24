/**
 * A thumbnail is saved with smaller sizes and a blurred placeholder made from
 * the same capture: what the save sends, how a capture is drawn down to them,
 * and what the upload action accepts. Where they are stored and kept is
 * `tests/integration/thumbnail-sizes.integration.spec.ts`.
 */
import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { executeSceneSaveOrchestrator } from '../app/lib/domain/scene/client/scene-save-orchestrator'
import { planDownscale } from '../app/lib/domain/scene/client/scene-thumbnail-renderer'
import { isUrlServedSceneAsset } from '../app/lib/domain/scene/scene-asset-roles'
import { readThumbnailUploadExtras } from '../app/lib/domain/scene/scene-thumbnail-sizes'
import { ok, stubSceneApi } from './fixtures/scene-api-stub'

const rendered = vi.hoisted(() => ({
	value: null as null | {
		sizes: { width: 640 | 1280; file: File }[]
		placeholder?: string
	}
}))

vi.mock(
	'../app/lib/domain/scene/client/scene-thumbnail-renderer',
	async (original) => ({
		...(await original<object>()),
		renderThumbnailSizes: async () => rendered.value
	})
)

const PNG_DATA_URL =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const PLACEHOLDER = 'data:image/webp;base64,UklGRhQAAABXRUJQ'

const webp = (name: string, bytes = 8) =>
	new File([new Uint8Array(bytes)], name, { type: 'image/webp' })

const STORED_URL = '/api/scenes/s1/thumbnail/thumb-old'

interface Saved {
	/** The thumbnail upload the save sent, or null when it relinked. */
	upload: FormData | null
	sceneAssetIds: string[]
}

/**
 * A save against a stubbed API. With `stored` set the scene already has that
 * thumbnail linked and nothing changed, so the save relinks it.
 */
async function saveScene(
	stored?: Record<string, { assetId: string; contentHash: string }>
): Promise<Saved> {
	let upload: FormData | null = null
	let sceneAssetIds: string[] = []
	stubSceneApi(async (form) => {
		const action = form.get('action')
		if (action === 'prepare-scene-upload') {
			return ok({
				sceneId: 's1',
				projectId: 'p1',
				existingAssets: stored ?? {}
			})
		}
		if (action === 'upload-scene-asset') {
			if ((form.get('file') as File).name === SCENE_THUMBNAIL_FILENAME) {
				upload = form
				return ok({
					assetId: 'thumb-new',
					...(form.has('thumbnailSize640')
						? { sizeAssetIds: ['size-new-640', 'size-new-1280'] }
						: {})
				})
			}
			return ok({ assetId: 'other' })
		}
		if (action === 'upload-scene-gltf') return ok({ assetId: 'gltf-1' })
		sceneAssetIds = JSON.parse(String(form.get('sceneAssetIds')))
		return ok({ sceneId: 's1' })
	})

	const meta = {
		name: 'Chair',
		description: '',
		thumbnailUrl: stored ? STORED_URL : ''
	}
	await executeSceneSaveOrchestrator({
		userId: 'u1',
		csrfToken: 'csrf-token',
		currentSceneId: 's1',
		currentSettings: {},
		sceneMetaState: meta,
		lastSavedSceneMeta: stored ? meta : null,
		lastSavedSettings: stored ? {} : null,
		optimizationSettings: {},
		optimizationReport: null,
		createRequestId: () => 'req-1',
		prepareGltfDocumentForUpload: async () => ({
			data: { asset: { version: '2.0' } },
			assets: new Map()
		}),
		captureSceneThumbnail: async () => PNG_DATA_URL
	})

	return { upload, sceneAssetIds }
}

const bothSizes = () => ({
	sizes: [
		{ width: 640 as const, file: webp('scene-thumbnail-640.webp') },
		{ width: 1280 as const, file: webp('scene-thumbnail-1280.webp') }
	],
	placeholder: PLACEHOLDER
})

describe('a saved thumbnail', () => {
	afterEach(() => {
		vi.unstubAllGlobals()
		rendered.value = null
	})

	it('is sent with its sizes and placeholder, and links the sizes stored', async () => {
		rendered.value = bothSizes()

		const saved = await saveScene()

		expect((saved.upload?.get('thumbnailSize640') as File).name).toBe(
			'scene-thumbnail-640.webp'
		)
		expect((saved.upload?.get('thumbnailSize1280') as File).name).toBe(
			'scene-thumbnail-1280.webp'
		)
		expect(saved.upload?.get('thumbnailPlaceholder')).toBe(PLACEHOLDER)
		expect(saved.sceneAssetIds).toEqual(
			expect.arrayContaining(['thumb-new', 'size-new-640', 'size-new-1280'])
		)
	})

	it('is sent alone when the browser cannot draw the sizes', async () => {
		const saved = await saveScene()

		expect(saved.upload?.get('file')).toBeInstanceOf(File)
		expect(saved.upload?.has('thumbnailSize640')).toBe(false)
		expect(saved.upload?.has('thumbnailPlaceholder')).toBe(false)
		expect(saved.sceneAssetIds).toContain('thumb-new')
	})

	it('relinks the stored sizes with the stored thumbnail', async () => {
		const saved = await saveScene({
			[SCENE_THUMBNAIL_FILENAME]: { assetId: 'thumb-old', contentHash: 'a' },
			'scene-thumbnail-640.webp': { assetId: 'size-old-640', contentHash: 'b' },
			'scene-thumbnail-1280.webp': {
				assetId: 'size-old-1280',
				contentHash: 'c'
			}
		})

		expect(saved.upload).toBeNull()
		expect(saved.sceneAssetIds).toEqual(
			expect.arrayContaining(['thumb-old', 'size-old-640', 'size-old-1280'])
		)
	})
})

describe('the sizes as scene assets', () => {
	it('are served by URL, never read as part of the model', () => {
		for (const name of [
			'scene-thumbnail-640.webp',
			'scene-thumbnail-1280.webp'
		]) {
			expect(isUrlServedSceneAsset({ name, mimeType: 'image/webp' })).toBe(true)
		}
		expect(
			isUrlServedSceneAsset({
				name: 'textures/scene-thumbnail-640.webp',
				mimeType: 'image/webp'
			})
		).toBe(false)
	})
})

describe('drawing a capture down to its sizes', () => {
	it('halves until each size is at most a 2x step away', () => {
		expect(planDownscale(2560, [640, 1280, 32])).toEqual([
			{ width: 1280, target: true },
			{ width: 640, target: true },
			{ width: 320, target: false },
			{ width: 160, target: false },
			{ width: 80, target: false },
			{ width: 40, target: false },
			{ width: 32, target: true }
		])
	})

	it('draws the fallback capture straight to 1280, a 1.5x step', () => {
		expect(planDownscale(1920, [1280, 640]).slice(0, 2)).toEqual([
			{ width: 1280, target: true },
			{ width: 640, target: true }
		])
	})

	it('leaves out a size that would not be smaller than the capture', () => {
		expect(planDownscale(1000, [1280, 640])).toEqual([
			{ width: 640, target: true }
		])
	})
})

describe('the upload action reading the sizes', () => {
	it('takes the sizes and the placeholder the publisher sends', () => {
		const small = webp('scene-thumbnail-640.webp')
		expect(
			readThumbnailUploadExtras({
				thumbnailSize640: small,
				thumbnailPlaceholder: PLACEHOLDER
			})
		).toEqual({
			sizes: [{ width: 640, file: small }],
			placeholder: PLACEHOLDER
		})
	})

	it('takes a thumbnail sent with neither', () => {
		expect(readThumbnailUploadExtras({})).toEqual({ sizes: [] })
	})

	it.each([
		[
			'a placeholder of another kind',
			{ thumbnailPlaceholder: 'data:text/html;base64,PGI+' }
		],
		[
			'a placeholder too long to inline',
			{ thumbnailPlaceholder: `data:image/webp;base64,${'A'.repeat(5000)}` }
		],
		['a size that is not a file', { thumbnailSize640: 'not a file' }],
		[
			'a size that is not an image',
			{ thumbnailSize1280: new File(['x'], 's.html', { type: 'text/html' }) }
		],
		['an empty size', { thumbnailSize640: webp('scene-thumbnail-640.webp', 0) }]
	])('refuses %s', (_case, request) => {
		expect(readThumbnailUploadExtras(request)).toHaveProperty('error')
	})
})
