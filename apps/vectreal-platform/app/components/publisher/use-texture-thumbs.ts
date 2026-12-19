import { readGlbImage } from '@vctrl/core/material-overrides'
import { useEffect, useState } from 'react'

import { imageSize } from '../../lib/domain/scene/image-size'

/** One of the source's images as the Materials tool shows it. */
export interface TextureThumb {
	/** A 64 px wide copy, or null for a format the browser cannot draw (KTX2). */
	url: string | null
	/** The image's own size, from its header; null when it cannot be read. */
	size: { width: number; height: number } | null
	mimeType: string
}

const THUMB_WIDTH = 64

/**
 * A small copy of one image: decoded straight to 64 px wide, so a 4K or 8K
 * texture never sits decoded at full size, and drawn to a PNG so the copy
 * outlives the bitmap.
 */
async function drawThumb(bytes: Uint8Array, mimeType: string) {
	const bitmap = await createImageBitmap(
		new Blob([bytes.slice()], { type: mimeType }),
		// A texture's rows are read as stored, whatever its EXIF says.
		{
			resizeWidth: THUMB_WIDTH,
			resizeQuality: 'medium',
			imageOrientation: 'none'
		}
	)
	const canvas = document.createElement('canvas')
	canvas.width = THUMB_WIDTH
	canvas.height = Math.max(
		1,
		Math.round((bitmap.height * THUMB_WIDTH) / bitmap.width)
	)
	canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
	bitmap.close()
	const png = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, 'image/png')
	)
	return png ? URL.createObjectURL(png) : null
}

/**
 * Thumbnails of a GLB's images, made on first ask and kept until the source
 * changes or the tool closes, when every URL made for it is revoked.
 */
export function createThumbCache(source: Uint8Array) {
	const made = new Map<number, Promise<TextureThumb | null>>()
	const urls: string[] = []
	let closed = false

	const thumb = (image: number) => {
		let found = made.get(image)
		if (!found) {
			found = (async () => {
				const read = readGlbImage(source, image)
				if (!read) return null
				const size = imageSize(read.bytes, read.mimeType)
				const url =
					read.mimeType === 'image/ktx2'
						? null
						: await drawThumb(read.bytes, read.mimeType).catch(() => null)
				if (url && closed) {
					URL.revokeObjectURL(url)
					return null
				}
				if (url) urls.push(url)
				return { url, size, mimeType: read.mimeType }
			})()
			made.set(image, found)
		}
		return found
	}

	const close = () => {
		closed = true
		for (const url of urls.splice(0)) URL.revokeObjectURL(url)
	}

	return { thumb, close }
}

export type ThumbCache = ReturnType<typeof createThumbCache>

/** The thumbnail cache of the current source, closed when it changes. */
export function useThumbCache(source: Uint8Array | null): ThumbCache | null {
	// Made and closed by one effect, so StrictMode's second run gets a cache
	// of its own rather than the one its first cleanup closed.
	const [cache, setCache] = useState<ThumbCache | null>(null)
	useEffect(() => {
		if (!source) {
			setCache(null)
			return
		}
		const made = createThumbCache(source)
		setCache(made)
		return () => made.close()
	}, [source])
	return cache
}

/**
 * One image's thumbnail, once made; undefined while it is being made, null
 * when there is none to make.
 */
export function useTextureThumb(
	cache: ThumbCache | null,
	image: number
): TextureThumb | null | undefined {
	const [thumb, setThumb] = useState<{
		cache: ThumbCache | null
		image: number
		value: TextureThumb | null
	}>()
	useEffect(() => {
		if (!cache) return
		let current = true
		void cache.thumb(image).then((value) => {
			if (current) setThumb({ cache, image, value })
		})
		return () => {
			current = false
		}
	}, [cache, image])
	if (!cache) return null
	return thumb?.cache === cache && thumb?.image === image
		? thumb.value
		: undefined
}
