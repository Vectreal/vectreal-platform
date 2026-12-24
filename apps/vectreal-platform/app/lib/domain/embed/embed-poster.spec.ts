import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import { describe, expect, it } from 'vitest'

import { scenePagePoster } from './embed-poster'

const SAVED = '/api/scenes/s/thumbnail/new'
const manifest = (
	thumbnailUrl: string,
	served = true
): Parameters<typeof scenePagePoster>[0] => ({
	meta: { name: 'Chair', description: '', thumbnailUrl },
	assetRefs: served
		? {
				old: {
					url: '/api/scenes/s/assets/old',
					fileName: SCENE_THUMBNAIL_FILENAME,
					mimeType: 'image/webp',
					byteSize: 1
				}
			}
		: {}
})

describe('scenePagePoster', () => {
	it('is the saved thumbnail of a draft, and of a live scene showing the same', () => {
		expect(scenePagePoster(null, SAVED)).toBe(SAVED)
		expect(scenePagePoster(manifest(SAVED), SAVED)).toBe(SAVED)
		expect(scenePagePoster(manifest(''), null)).toBeNull()
	})

	it('is the live picture while a save holds another', () => {
		expect(
			scenePagePoster(manifest('/api/scenes/s/thumbnail/old'), SAVED)
		).toBe('/api/scenes/s/assets/old')
	})

	it('is nothing, never the draft, when visitors do not see the live picture', () => {
		expect(
			scenePagePoster(manifest('/api/scenes/s/thumbnail/old', false), SAVED)
		).toBeNull()
	})
})
