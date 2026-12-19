import { readGlbJson } from '../model-loader/glb-extensions'
import { record } from './material-description'

const HEADER_BYTES = 12
const CHUNK_HEADER_BYTES = 8
const BIN_CHUNK_TYPE = 0x004e4942 // 'BIN\0'

const isCount = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value >= 0

/**
 * One image's encoded bytes out of a GLB, by its place in the image list:
 * a slice of the binary chunk, so nothing else is decoded or copied. Null
 * when the bytes are not a GLB or the image is not stored in it (an external
 * uri, a data uri, an index out of range).
 *
 * For the Materials tool's thumbnails, from the `./material-overrides`
 * subpath: the package root never reads an image.
 */
export function readGlbImage(
	glb: Uint8Array,
	image: number
): { bytes: Uint8Array; mimeType: string } | null {
	const json = record(readGlbJson(glb))
	const images = Array.isArray(json['images']) ? json['images'] : []
	const views = Array.isArray(json['bufferViews']) ? json['bufferViews'] : []
	const { bufferView, mimeType } = record(images[image])
	if (typeof bufferView !== 'number' || typeof mimeType !== 'string') {
		return null
	}
	const { buffer = 0, byteOffset = 0, byteLength } = record(views[bufferView])
	if (buffer !== 0 || !isCount(byteOffset) || !isCount(byteLength)) return null

	// `readGlbJson` has already checked the header and the JSON chunk.
	const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
	const binHeader = HEADER_BYTES + CHUNK_HEADER_BYTES + view.getUint32(12, true)
	if (binHeader + CHUNK_HEADER_BYTES > glb.byteLength) return null
	if (view.getUint32(binHeader + 4, true) !== BIN_CHUNK_TYPE) return null
	const binLength = view.getUint32(binHeader, true)
	if (binHeader + CHUNK_HEADER_BYTES + binLength > glb.byteLength) return null
	if (byteOffset + byteLength > binLength) return null

	const start = binHeader + CHUNK_HEADER_BYTES + byteOffset
	return { bytes: glb.subarray(start, start + byteLength), mimeType }
}
