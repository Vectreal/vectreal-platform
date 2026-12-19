/**
 * An encoded image's size in pixels, read from its header: no pixel is
 * decoded, so a model's 8K textures can be measured without holding them
 * decoded. Null for a format or header it cannot read.
 */
export function imageSize(
	bytes: Uint8Array,
	mimeType: string
): { width: number; height: number } | null {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	const has = (end: number) => bytes.byteLength >= end
	const ascii = (at: number, text: string) =>
		has(at + text.length) &&
		[...text].every((char, i) => bytes[at + i] === char.charCodeAt(0))

	switch (mimeType) {
		case 'image/png':
			// The IHDR chunk follows the 8-byte signature and its own 8-byte header.
			return ascii(12, 'IHDR') && has(24)
				? { width: view.getUint32(16), height: view.getUint32(20) }
				: null
		case 'image/jpeg':
			return jpegSize(view)
		case 'image/webp':
			if (!ascii(0, 'RIFF') || !ascii(8, 'WEBP')) return null
			if (ascii(12, 'VP8 ') && has(30)) {
				return {
					width: view.getUint16(26, true) & 0x3fff,
					height: view.getUint16(28, true) & 0x3fff
				}
			}
			if (ascii(12, 'VP8L') && has(25)) {
				const bits = view.getUint32(21, true)
				return {
					width: (bits & 0x3fff) + 1,
					height: ((bits >> 14) & 0x3fff) + 1
				}
			}
			if (ascii(12, 'VP8X') && has(30)) {
				const uint24 = (at: number) =>
					bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
				return { width: uint24(24) + 1, height: uint24(27) + 1 }
			}
			return null
		case 'image/ktx2':
			// pixelWidth and pixelHeight after the 12-byte identifier, vkFormat and typeSize.
			return has(28)
				? {
						width: view.getUint32(20, true),
						height: view.getUint32(24, true)
					}
				: null
		default:
			return null
	}
}

/** A JPEG's size, from its first start-of-frame marker. */
function jpegSize(view: DataView): { width: number; height: number } | null {
	if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null
	let at = 2
	while (at + 1 < view.byteLength) {
		if (view.getUint8(at) !== 0xff) return null
		const marker = view.getUint8(at + 1)
		// 0xFF fill bytes may pad before a marker.
		if (marker === 0xff) {
			at += 1
			continue
		}
		// TEM and RST0 to RST7 stand alone, with no length.
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			at += 2
			continue
		}
		if (at + 9 > view.byteLength) return null
		// SOF0 to SOF15, apart from DHT (C4), JPG (C8) and DAC (CC).
		if (
			marker >= 0xc0 &&
			marker <= 0xcf &&
			marker !== 0xc4 &&
			marker !== 0xc8 &&
			marker !== 0xcc
		) {
			return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) }
		}
		at += 2 + view.getUint16(at + 2)
	}
	return null
}
