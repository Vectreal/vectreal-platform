import {
	DRACO_DECODER_PATH,
	KTX2_TRANSCODER_PATH,
	resolveEnvironmentFiles,
	resolveLighting,
	toLegacyLighting
} from '@vctrl/core'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { describe, expect, it } from 'vitest'

import { resolveEmbedResourceHints } from './embed-resource-hints'

import type { SceneEmbedManifestResponse } from '../../../types/api'

const manifest = (
	overrides: Partial<SceneEmbedManifestResponse> = {}
): SceneEmbedManifestResponse => ({
	sceneId: 's1',
	meta: null,
	publishedModel: {
		url: '/api/scenes/s1/assets/glb-1?exp=1&sig=a',
		fileName: 'shoe.glb',
		mimeType: 'model/gltf-binary',
		byteSize: 10
	},
	assetRefs: {},
	settings: { environment: { preset: 'studio-soft' } },
	settingsUpdatedAt: null,
	...overrides
})

const hrefs = (m: SceneEmbedManifestResponse) =>
	resolveEmbedResourceHints(m).preload.map((hint) => hint.href)

describe('resolveEmbedResourceHints', () => {
	it('preloads the model first, as the request the loader makes', () => {
		const [first] = resolveEmbedResourceHints(manifest()).preload
		expect(first).toEqual({
			href: '/api/scenes/s1/assets/glb-1?exp=1&sig=a',
			as: 'fetch',
			fetchPriority: 'high',
			crossOrigin: 'anonymous'
		})
	})

	it('preloads the environment map the viewer will load, and connects to its host', () => {
		const hints = resolveEmbedResourceHints(manifest())
		const environment = resolveEnvironmentFiles({ preset: 'studio-soft' })
		expect(hints.preload.map((hint) => hint.href)).toContain(environment)
		expect(hints.preconnect).toEqual(['https://storage.googleapis.com'])
	})

	it('preloads the compressed map a lit scene loads, not its HDR', () => {
		/*
		  A manifest carries the scene's lighting and the legacy environment
		  derived from it (scene-manifest.server.ts). The viewer loads from the
		  lighting; the hint reads the derived keys, so both must name the file.
		*/
		const lighting = {
			environment: { map: 'studio-soft', quality: 'compressed' }
		} as const
		const { environment } = resolveLighting({ lighting })
		const viewerLoads = resolveEnvironmentFiles({
			preset: environment.map,
			environmentResolution: environment.resolution,
			environmentQuality: environment.quality
		})
		const hints = hrefs(manifest({ settings: toLegacyLighting({ lighting }) }))
		expect(viewerLoads).toMatch(/studio_soft_1k\.jpg$/)
		expect(hints).toContain(viewerLoads)
		expect(hints.some((href) => href.endsWith('.hdr'))).toBe(false)
	})

	it('preloads the default environment for a scene that names none', () => {
		expect(hrefs(manifest({ settings: null }))).toContain(
			resolveEnvironmentFiles()
		)
	})

	it('preloads the Draco decoder only for a model known to need it', () => {
		// What three's loader will actually request from the path ModelLoader
		// gives it; `decoderPaths` is public at runtime but untyped.
		const decoder = (
			new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH) as unknown as {
				decoderPaths: { js: string; wasm: string }
			}
		).decoderPaths
		const draco = manifest({
			publishedModel: { ...manifest().publishedModel, usesDraco: true }
		})

		expect(hrefs(draco)).toEqual(
			expect.arrayContaining([decoder.js, decoder.wasm])
		)
		expect(hrefs(manifest())).not.toContain(decoder.wasm)
		expect(
			hrefs(
				manifest({
					publishedModel: { ...manifest().publishedModel, usesDraco: false }
				})
			)
		).not.toContain(decoder.wasm)
	})

	it('preloads both KTX2 transcoder files only for a model known to need them', () => {
		// The names three's KTX2Loader requests under its transcoder path.
		const transcoder = [
			`${KTX2_TRANSCODER_PATH}basis_transcoder.js`,
			`${KTX2_TRANSCODER_PATH}basis_transcoder.wasm`
		]
		const withFlags = (flags: object) =>
			hrefs(
				manifest({
					publishedModel: { ...manifest().publishedModel, ...flags }
				})
			)

		expect(withFlags({ usesKtx2: true })).toEqual(
			expect.arrayContaining(transcoder)
		)
		for (const flags of [{}, { usesKtx2: false }, { usesMeshopt: true }]) {
			expect(
				withFlags(flags).filter((href) => transcoder.includes(href))
			).toEqual([])
		}
		expect(withFlags({ usesKtx2: true })).not.toContain(
			`${DRACO_DECODER_PATH}draco_decoder.wasm`
		)
	})

	it('preloads the shadow bake as the image the viewer will load', () => {
		const bake = manifest({
			assetRefs: {
				'bake-1': {
					url: '/api/scenes/s1/assets/bake-1?exp=1&sig=b',
					fileName: 'shadow-bake.png',
					mimeType: 'image/png',
					byteSize: 4
				}
			}
		})
		expect(resolveEmbedResourceHints(bake).preload).toContainEqual({
			href: '/api/scenes/s1/assets/bake-1?exp=1&sig=b',
			as: 'image',
			fetchPriority: 'low',
			crossOrigin: 'anonymous'
		})
	})

	it('preloads the loading thumbnail first-class, as the plain image it is', () => {
		const withThumbnail = manifest({
			assetRefs: {
				'thumb-1': {
					url: '/api/scenes/s1/assets/thumb-1?exp=1&sig=c',
					fileName: 'scene-thumbnail.webp',
					mimeType: 'image/webp',
					byteSize: 4
				}
			}
		})
		expect(resolveEmbedResourceHints(withThumbnail).preload).toContainEqual({
			href: '/api/scenes/s1/assets/thumb-1?exp=1&sig=c',
			as: 'image',
			fetchPriority: 'high',
			crossOrigin: null
		})
	})

	it('preloads the loading thumbnail once from its sizes, never each size', () => {
		const withSizes = manifest({
			assetRefs: {
				'thumb-1': {
					url: '/thumb',
					fileName: 'scene-thumbnail.webp',
					mimeType: 'image/webp',
					byteSize: 4
				},
				'size-640': {
					url: '/thumb-640',
					fileName: 'scene-thumbnail-640.webp',
					mimeType: 'image/webp',
					byteSize: 4
				}
			}
		})
		const images = resolveEmbedResourceHints(withSizes).preload.filter(
			(hint) => hint.as === 'image'
		)
		expect(images).toEqual([
			{
				href: '/thumb',
				as: 'image',
				fetchPriority: 'high',
				crossOrigin: null,
				imageSrcSet: '/thumb-640 640w, /thumb 2560w',
				imageSizes: '100vw'
			}
		])
	})

	describe('for a scene that loads on click', () => {
		const thumbnailRef = {
			url: '/api/scenes/s1/assets/thumb-1?exp=1&sig=c',
			fileName: 'scene-thumbnail.webp',
			mimeType: 'image/webp',
			byteSize: 4
		}
		const onClick = (assetRefs = {}) =>
			manifest({
				assetRefs,
				settings: {
					environment: { preset: 'studio-soft' },
					presentation: { interactionStart: 'tap' }
				}
			})

		it('preloads only the poster image: no model, map or decoder', () => {
			expect(
				resolveEmbedResourceHints(onClick({ 'thumb-1': thumbnailRef }))
			).toEqual({
				preconnect: [],
				preload: [
					{
						href: thumbnailRef.url,
						as: 'image',
						fetchPriority: 'high',
						crossOrigin: null
					}
				]
			})
		})

		it('preloads the size the poster will pick from its sizes', () => {
			const size = (width: number) => ({
				url: `/api/scenes/s1/assets/size-${width}?exp=1&sig=c`,
				fileName: `scene-thumbnail-${width}.webp`,
				mimeType: 'image/webp',
				byteSize: 4
			})
			expect(
				resolveEmbedResourceHints(
					onClick({
						'thumb-1': thumbnailRef,
						'size-640': size(640),
						'size-1280': size(1280)
					})
				).preload
			).toEqual([
				{
					href: thumbnailRef.url,
					as: 'image',
					fetchPriority: 'high',
					crossOrigin: null,
					imageSrcSet: `${size(640).url} 640w, ${size(1280).url} 1280w, ${thumbnailRef.url} 2560w`,
					imageSizes: '100vw'
				}
			])
		})

		it('preloads nothing when the scene has no thumbnail', () => {
			expect(resolveEmbedResourceHints(onClick())).toEqual({
				preconnect: [],
				preload: []
			})
		})
	})
})
