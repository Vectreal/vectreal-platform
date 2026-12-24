import { describe, expect, it } from 'vitest'

import {
	buildSceneFiles,
	groupSceneFiles,
	THUMBNAIL_SIZES_NOTE,
	UNCOMPRESSED_BUFFER_NOTE
} from './scene-stored-files'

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
			liveAssets: MODEL,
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
			liveAssets: MODEL,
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
			liveAssets: MODEL,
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
				liveAssets: MODEL,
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

describe('a live copy beside a later save', () => {
	const RETAKEN = file('thumb-2', 'scene-thumbnail.webp', 40_000)
	const ARTWORK = file('art', 'marker.png', 5_000)

	it('lists what only visitors still get as Live, and the new picture as draft', () => {
		const { groups, storedBytes } = groupSceneFiles({
			published: PUBLISHED,
			liveAssets: [BAKE, THUMBNAIL, ARTWORK],
			modelAssets: [BUFFER, BAKE, RETAKEN],
			servedIds: new Set(['bake', 'thumb', 'art']),
			source: null,
			finish: null,
			compressesGeometryOnPublish: false
		})

		expect(groups.map((g) => [g.key, g.files.map((f) => f.id)])).toEqual([
			['live', ['glb', 'bake', 'thumb', 'art']],
			['draft', ['bin', 'thumb-2']]
		])
		// The shadow both use is stored once, and counted once.
		expect(storedBytes).toBe(
			1_698_092 + 31_494 + 29_716 + 5_000 + 2_902_308 + 40_000
		)
	})
})

describe('buildSceneFiles', () => {
	const build = (
		settings: Parameters<typeof buildSceneFiles>[0]['settings'],
		published: typeof PUBLISHED | null = PUBLISHED
	) =>
		buildSceneFiles({
			sceneId: 'scene-1',
			published,
			settings,
			liveAssets: MODEL,
			modelAssets: MODEL,
			source: SOURCE,
			finish: FINISH,
			compressesGeometryOnPublish: true
		})

	// The card adds this to the GLB, so the card and Live are one figure.
	it('reports the side files Live lists as what the download adds', () => {
		const files = build({
			shadows: { baked: { assetId: 'bake' } },
			presentation: { showLoadingThumbnail: true }
		})

		expect(files.groups[0].files.map((f) => f.id)).toEqual([
			'glb',
			'bake',
			'thumb'
		])
		expect(files.sideAssetBytes).toBe(31_494 + 29_716)
		expect(files.groups[0].bytes).toBe(1_698_092 + files.sideAssetBytes)
	})

	it('lists the thumbnail as Live for a scene that loads on click', () => {
		// Its poster, served whether or not it also shows behind the loader.
		const files = build({ presentation: { interactionStart: 'tap' } })

		expect(files.groups[0].files.map((f) => f.id)).toContain('thumb')
	})

	it('serves no side files when the settings could not be read', () => {
		const files = build(null)

		expect(files.groups[0].files.map((f) => f.id)).toEqual(['glb'])
		expect(files.sideAssetBytes).toBe(0)
	})

	it('has no Live group, and nothing to add, for a draft', () => {
		const files = build({ shadows: { baked: { assetId: 'bake' } } }, null)

		expect(files.groups.map((g) => g.key)).not.toContain('live')
		expect(files.sideAssetBytes).toBe(0)
	})
})

describe("a thumbnail's prepared sizes", () => {
	const SIZE_640 = file('s640', 'scene-thumbnail-640.webp', 15_348)
	const SIZE_1280 = file('s1280', 'scene-thumbnail-1280.webp', 32_890)
	const SIZED = [...MODEL, SIZE_640, SIZE_1280]
	const sizeBytes = 15_348 + 32_890

	it('are counted in the thumbnail row rather than listed', () => {
		const { groups, storedBytes } = groupSceneFiles({
			published: null,
			liveAssets: SIZED,
			modelAssets: SIZED,
			servedIds: new Set(),
			source: null,
			finish: null,
			compressesGeometryOnPublish: false
		})
		const files = groups.flatMap((group) => group.files)

		expect(files.map((f) => f.id)).not.toEqual(expect.arrayContaining(['s640']))
		expect(files.map((f) => f.id)).not.toEqual(
			expect.arrayContaining(['s1280'])
		)
		expect(files.find((f) => f.id === 'thumb')).toMatchObject({
			fileSize: 29_716 + sizeBytes,
			note: THUMBNAIL_SIZES_NOTE
		})
		expect(storedBytes).toBe(
			SIZED.reduce((total, asset) => total + asset.fileSize, 0)
		)
	})

	it('add nothing to what a visitor downloads', () => {
		const files = buildSceneFiles({
			sceneId: 'scene-1',
			published: PUBLISHED,
			settings: { presentation: { showLoadingThumbnail: true } },
			liveAssets: SIZED,
			modelAssets: SIZED,
			source: null,
			finish: null,
			compressesGeometryOnPublish: false
		})

		expect(files.sideAssetBytes).toBe(29_716)
	})
})
