// @vitest-environment jsdom
/**
 * The Materials tool's thumbnails: decoded straight to a small size, made once
 * per image, never for KTX2, and every URL revoked when the source changes.
 */
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
	createThumbCache,
	useTextureThumb,
	useThumbCache
} from './use-texture-thumbs'

const images = vi.hoisted(
	() =>
		new Map<number, { bytes: Uint8Array; mimeType: string }>([
			[0, { bytes: new Uint8Array([0x89, 0x50]), mimeType: 'image/png' }],
			[1, { bytes: new Uint8Array(40), mimeType: 'image/ktx2' }]
		])
)
vi.mock('@vctrl/core/material-overrides', () => ({
	readGlbImage: (_glb: Uint8Array, image: number) => images.get(image) ?? null
}))

const decode = vi.fn()
let made = 0
const revoked: string[] = []

beforeEach(() => {
	made = 0
	revoked.length = 0
	decode.mockReset()
	decode.mockImplementation(async () => ({ width: 64, height: 32, close() {} }))
	vi.stubGlobal('createImageBitmap', decode)
	vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++made}`)
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
		revoked.push(url)
	})
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
	vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
		done(new Blob())
	)
})
afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('createThumbCache', () => {
	it('decodes an image straight to 64 px wide, once', async () => {
		const cache = createThumbCache(new Uint8Array())
		const first = await cache.thumb(0)
		expect(await cache.thumb(0)).toBe(first)
		expect(first?.url).toBe('blob:1')
		expect(decode).toHaveBeenCalledTimes(1)
		expect(decode.mock.calls[0][1]).toMatchObject({
			resizeWidth: 64,
			imageOrientation: 'none'
		})
	})

	it('draws the copy 64 px wide, whatever size the bitmap came back at', async () => {
		const sizes: [number, number][] = []
		vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
			function (this: HTMLCanvasElement, done) {
				sizes.push([this.width, this.height])
				done(new Blob())
			}
		)
		decode.mockResolvedValueOnce({ width: 128, height: 32, close() {} })
		await createThumbCache(new Uint8Array()).thumb(0)
		expect(sizes).toEqual([[64, 16]])
	})

	it('makes no picture of a KTX2 image, which a browser cannot draw', async () => {
		const cache = createThumbCache(new Uint8Array())
		expect(await cache.thumb(1)).toMatchObject({
			url: null,
			mimeType: 'image/ktx2'
		})
		expect(decode).not.toHaveBeenCalled()
	})

	it('answers nothing for an image the model does not hold', async () => {
		expect(await createThumbCache(new Uint8Array()).thumb(7)).toBeNull()
	})

	it('revokes what it made when closed, and what it finishes after', async () => {
		const cache = createThumbCache(new Uint8Array())
		await cache.thumb(0)
		let release = () => {}
		decode.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					release = () => resolve({ width: 64, height: 64, close() {} })
				})
		)
		images.set(2, { bytes: new Uint8Array([1]), mimeType: 'image/png' })
		const late = cache.thumb(2)
		cache.close()
		expect(revoked).toEqual(['blob:1'])
		release()
		expect(await late).toBeNull()
		expect(revoked).toEqual(['blob:1', 'blob:2'])
	})
})

describe('useThumbCache', () => {
	it('hands StrictMode a cache that is still open', async () => {
		const source = new Uint8Array([1])
		const { result } = renderHook(() => useThumbCache(source), {
			reactStrictMode: true
		})
		expect(await result.current?.thumb(0)).toMatchObject({ url: 'blob:1' })
		expect(revoked).toEqual([])
	})

	it('closes the cache of a source that is replaced or let go', async () => {
		const { result, rerender, unmount } = renderHook(
			({ source }: { source: Uint8Array | null }) => useThumbCache(source),
			{ initialProps: { source: new Uint8Array([1]) as Uint8Array | null } }
		)
		await result.current?.thumb(0)
		rerender({ source: new Uint8Array([2]) })
		expect(revoked).toEqual(['blob:1'])
		await result.current?.thumb(0)
		unmount()
		expect(revoked).toEqual(['blob:1', 'blob:2'])
	})
})

describe('useTextureThumb', () => {
	it('answers null, not loading, when there is no cache', () => {
		const { result } = renderHook(() => useTextureThumb(null, 0))
		expect(result.current).toBeNull()
	})
})
