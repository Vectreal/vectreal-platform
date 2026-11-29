import { describe, expect, it } from 'vitest'

import { groupSceneFiles, UNCOMPRESSED_BUFFER_NOTE } from './scene-stored-files'

/** Skate shoe on production, 27 Nov 2026: one published GLB, a re-saved draft. */
const file = (
	id: string,
	name: string,
	fileSize: number,
	mimeType = 'image/webp'
) => ({
	id,
	name,
	type: 'texture',
	fileSize,
	mimeType
})
const PUBLISHED = {
	...file('glb', 'scene.glb', 1_698_092, 'model/gltf-binary'),
	type: 'model'
}
const BUFFER = {
	...file('bin', 'buffer.bin', 2_902_308, 'application/octet-stream'),
	type: 'model'
}
const GLTF = {
	...file('gltf', 'scene.gltf', 2_364, 'model/gltf+json'),
	type: 'model'
}
const TEXTURE = file('tex', 'Blue_Vans_Shoe_normal.webp', 60_856)
const BASE_COLOR = file('base', 'Blue_Vans_Shoe_baseColor.webp', 46_540)
const ROUGHNESS = file('rough', 'Blue_Vans_Shoe_metallicRoughness.webp', 30_794)
const BAKE = file('bake', 'shadow-bake.png', 31_494, 'image/png')
const THUMBNAIL = file('thumb', 'scene-thumbnail.webp', 29_716)
const SOURCE = {
	...file('src', 'source.glb', 4_234_624, 'model/gltf-binary'),
	type: 'model'
}
const FINISH = {
	...file('fin', 'studio-finish.glb', 4_376_764, 'model/gltf-binary'),
	type: 'model'
}

const MODEL = [BUFFER, GLTF, TEXTURE, BASE_COLOR, ROUGHNESS, BAKE, THUMBNAIL]

describe('groupSceneFiles', () => {
	it('lists what a visitor loads as Live, and the rest under what it is for', () => {
		const { groups } = groupSceneFiles({
			published: PUBLISHED,
			modelAssets: MODEL,
			servedIds: new Set(['bake']),
			source: SOURCE,
			finish: FINISH,
			compressesGeometryOnPublish: true
		})

		expect(groups.map((g) => [g.key, g.files.map((f) => f.id)])).toEqual([
			['live', ['glb', 'bake']],
			['draft', ['bin', 'gltf', 'tex', 'base', 'rough', 'thumb']],
			['original', ['src']],
			['finish', ['fin']]
		])
		expect(groups[0].bytes).toBe(1_698_092 + 31_494)
	})

	it('sums every file once, so the groups add up to what is stored', () => {
		const { groups, storedBytes } = groupSceneFiles({
			published: PUBLISHED,
			modelAssets: MODEL,
			servedIds: new Set(['bake', 'thumb']),
			source: SOURCE,
			finish: FINISH,
			compressesGeometryOnPublish: true
		})

		expect(storedBytes).toBe(13_413_552)
		expect(groups.reduce((sum, g) => sum + g.bytes, 0)).toBe(storedBytes)
	})

	it('lists a draft with no publish without a Live group', () => {
		const { groups } = groupSceneFiles({
			published: null,
			modelAssets: MODEL,
			servedIds: new Set(),
			source: null,
			finish: null,
			compressesGeometryOnPublish: false
		})

		expect(groups.map((g) => g.key)).toEqual(['draft'])
	})

	it('notes an uncompressed buffer only when publishing compresses it', () => {
		const noted = (compressesGeometryOnPublish: boolean) =>
			groupSceneFiles({
				published: null,
				modelAssets: MODEL,
				servedIds: new Set(),
				source: null,
				finish: null,
				compressesGeometryOnPublish
			}).groups[0].files.find((f) => f.id === 'bin')?.note

		expect(noted(true)).toBe(UNCOMPRESSED_BUFFER_NOTE)
		expect(noted(false)).toBeUndefined()
	})
})
