/**
 * An embed manifest carries the thumbnail's sizes and blurred placeholder
 * beside the thumbnail, and nothing of either when visitors do not see it.
 */
import { describe, expect, it, vi } from 'vitest'

import {
	composeEmbedSceneManifest,
	type EmbedSceneSettings
} from '../app/lib/domain/scene/server/scene-manifest.server'

vi.mock('../app/lib/domain/scene/server/scene-settings-service.server', () => ({
	sceneSettingsService: {}
}))

const PLACEHOLDER = 'data:image/webp;base64,UklGRhQAAABXRUJQ'

const row = (id: string, name: string, metadata: unknown = null) => ({
	id,
	name,
	mimeType: 'image/webp',
	fileSize: 4,
	metadata
})

const compose = (presentation: object) =>
	composeEmbedSceneManifest(
		's1',
		{ assetId: 'glb', fileName: 'scene.glb', mimeType: null, byteSize: null },
		{
			meta: null,
			settings: { presentation },
			assets: [
				row('thumb', 'scene-thumbnail.webp', {
					thumbnailPlaceholder: PLACEHOLDER
				}),
				row('size-640', 'scene-thumbnail-640.webp'),
				row('size-1280', 'scene-thumbnail-1280.webp')
			],
			settingsUpdatedAt: null
		} as unknown as EmbedSceneSettings,
		(assetId) => `/assets/${assetId}`
	)

describe('the embed manifest of a scene with a sized thumbnail', () => {
	it('carries the sizes and the placeholder with the poster', async () => {
		const manifest = await compose({ interactionStart: 'tap' })

		expect(Object.keys(manifest.assetRefs).sort()).toEqual([
			'size-1280',
			'size-640',
			'thumb'
		])
		expect(manifest.thumbnailPlaceholder).toBe(PLACEHOLDER)
	})

	it('carries neither while visitors do not see the thumbnail', async () => {
		const manifest = await compose({ interactionStart: 'immediate' })

		expect(manifest.assetRefs).toEqual({})
		expect(manifest).not.toHaveProperty('thumbnailPlaceholder')
	})
})
