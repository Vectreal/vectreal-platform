import { describe, expect, it } from 'vitest'

import { imageSize } from './image-size'

const hex = (text: string) =>
	Uint8Array.from(text.match(/../g) ?? [], (byte) => parseInt(byte, 16))

/*
  The headers of real files (made with ImageMagick and cwebp), cut after the
  bytes a size needs: a 3 × 2 PNG and lossless WebP, a 5 × 7 JPEG, lossy WebP
  and extended (alpha) WebP.
*/
const PNG = hex(
	'89504e470d0a1a0a0000000d49484452000000030000000208020000001216f1'
)
const JPEG = hex(
	'ffd8ffe000104a46494600010100000100010000ffdb004300030202020202030202020303030304060404040404080606050609080a0a090809090a0c0f0c0a0b0e0b09090d110d0e0f101011100a0c12131210130f101010ffdb00430103030304030408040408100b090b1010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010ffc00011080007000503011100021101031101'
)
const WEBP_LOSSY = hex(
	'52494646400000005745425056503820340000003002009d012a05000700'
)
const WEBP_LOSSLESS = hex(
	'524946461c000000574542505650384c0f0000002f024000000710fd8ffe0722a2ff0100'
)
const WEBP_EXTENDED = hex(
	'524946466000000057454250565038580a00000010000000040000060000'
)

describe('imageSize', () => {
	it('reads the size from each format header', () => {
		expect(imageSize(PNG, 'image/png')).toEqual({ width: 3, height: 2 })
		expect(imageSize(JPEG, 'image/jpeg')).toEqual({ width: 5, height: 7 })
		expect(imageSize(WEBP_LOSSY, 'image/webp')).toEqual({ width: 5, height: 7 })
		expect(imageSize(WEBP_LOSSLESS, 'image/webp')).toEqual({
			width: 3,
			height: 2
		})
		expect(imageSize(WEBP_EXTENDED, 'image/webp')).toEqual({
			width: 5,
			height: 7
		})
	})

	it('steps over fill bytes and markers that carry no length', () => {
		// SOI, then 0xFF fill, a stray RST0 and more fill before the APP0 segment.
		const padded = new Uint8Array([
			...JPEG.subarray(0, 2),
			0xff,
			0xff,
			0xd0,
			0xff,
			...JPEG.subarray(2)
		])
		expect(imageSize(padded, 'image/jpeg')).toEqual({ width: 5, height: 7 })
	})

	it('reads a KTX2 size from its header', () => {
		const ktx2 = new Uint8Array(80)
		const view = new DataView(ktx2.buffer)
		view.setUint32(20, 2048, true)
		view.setUint32(24, 1024, true)
		expect(imageSize(ktx2, 'image/ktx2')).toEqual({ width: 2048, height: 1024 })
	})

	it('reads nothing from a header it does not know or that is cut short', () => {
		expect(imageSize(PNG.subarray(0, 16), 'image/png')).toBeNull()
		expect(imageSize(JPEG, 'image/png')).toBeNull()
		expect(imageSize(PNG, 'image/jpeg')).toBeNull()
		expect(imageSize(JPEG.subarray(0, 40), 'image/jpeg')).toBeNull()
		expect(imageSize(PNG, 'image/gif')).toBeNull()
	})
})
