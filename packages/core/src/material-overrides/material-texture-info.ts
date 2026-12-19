import {
	KHRMaterialsClearcoat,
	KHRMaterialsTransmission,
	type Clearcoat,
	type Transform,
	type Transmission
} from '@gltf-transform/extensions'

import { readGlbJson } from '../model-loader/glb-extensions'
import { record } from './material-description'

import type {
	Document,
	Material,
	Texture,
	TextureInfo
} from '@gltf-transform/core'

/*
  Apart from `material-description.ts` on purpose: that module is in the
  package root's first load (the root offers `materialFingerprint`), and
  these are read only by the Materials tool, from the `./material-overrides`
  subpath. Not part of the digest either, so an edit made before they were
  read still finds its material.
*/

/** A material's slots that can hold an image. */
export type TextureSlot =
	| 'baseColor'
	| 'metallicRoughness'
	| 'normal'
	| 'occlusion'
	| 'emissive'
	| 'clearcoat'
	| 'clearcoatRoughness'
	| 'clearcoatNormal'
	| 'transmission'

/** The image a slot reads, and how. */
export interface SlotTexture {
	/** Its place in the model's image list: the same in a GLB's JSON and a document. */
	image: number
	/** The UV set it is sampled with. */
	texCoord: number
	/** `image/png`, `image/jpeg`, `image/webp`, `image/avif` or `image/ktx2`. */
	mimeType: string
	/** The image's name, its file name, or "Image <n>". */
	name: string
}

/** Which of a material's slots hold an image. */
export type MaterialTextureInfo = Partial<Record<TextureSlot, SlotTexture>>

/** The extensions that point a texture at an image of their own format. */
const SOURCE_EXTENSIONS = [
	'EXT_texture_webp',
	'KHR_texture_basisu',
	'EXT_texture_avif'
] as const

const TEXTURE_TRANSFORM = 'KHR_texture_transform'

const MIME_BY_EXTENSION: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	avif: 'image/avif',
	ktx2: 'image/ktx2'
}

const isDataUri = (uri: string) => uri.startsWith('data:')

const mimeOfUri = (uri: string) =>
	isDataUri(uri)
		? (/^data:([^;,]+)/.exec(uri)?.[1] ?? '')
		: (MIME_BY_EXTENSION[
				uri.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? ''
			] ?? '')

/** A data uri's last segment is its payload, never a name. */
const imageName = (name: string, uri: string, image: number) =>
	name || (isDataUri(uri) ? '' : uri.split('/').pop()) || `Image ${image + 1}`

const isIndex = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value >= 0

/**
 * Which image each material's slots read, from a GLB's JSON chunk alone, one
 * entry per material in order. Matches `describeDocumentTextures` of the same
 * model. Empty when the bytes are not a GLB.
 */
export function describeGlbTextures(bytes: Uint8Array): MaterialTextureInfo[] {
	const json = record(readGlbJson(bytes))
	const materials = json['materials']
	if (!Array.isArray(materials)) return []
	const textures = Array.isArray(json['textures']) ? json['textures'] : []
	const images = Array.isArray(json['images']) ? json['images'] : []

	const slot = (info: unknown): SlotTexture | undefined => {
		const { index, texCoord, extensions: infoExtensions } = record(info)
		if (!isIndex(index)) return undefined
		// KHR_texture_transform may name the set to sample, overriding the slot's.
		const transformed = record(record(infoExtensions)[TEXTURE_TRANSFORM])[
			'texCoord'
		]
		const texture = record(textures[index])
		const extensions = record(texture['extensions'])
		const image = [
			...SOURCE_EXTENSIONS.map((name) => record(extensions[name])['source']),
			texture['source']
		].find(isIndex)
		if (image === undefined) return undefined
		const { mimeType, name, uri } = record(images[image])
		const path = typeof uri === 'string' ? uri : ''
		return {
			image,
			texCoord: isIndex(transformed)
				? transformed
				: isIndex(texCoord)
					? texCoord
					: 0,
			mimeType:
				typeof mimeType === 'string' ? mimeType : (mimeOfUri(path) ?? ''),
			name: imageName(typeof name === 'string' ? name : '', path, image)
		}
	}

	return materials.map((entry) => {
		const material = record(entry)
		const pbr = record(material['pbrMetallicRoughness'])
		const extensions = record(material['extensions'])
		const clearcoat = record(extensions[KHRMaterialsClearcoat.EXTENSION_NAME])
		const transmission = record(
			extensions[KHRMaterialsTransmission.EXTENSION_NAME]
		)
		return present({
			baseColor: slot(pbr['baseColorTexture']),
			metallicRoughness: slot(pbr['metallicRoughnessTexture']),
			normal: slot(material['normalTexture']),
			occlusion: slot(material['occlusionTexture']),
			emissive: slot(material['emissiveTexture']),
			clearcoat: slot(clearcoat['clearcoatTexture']),
			clearcoatRoughness: slot(clearcoat['clearcoatRoughnessTexture']),
			clearcoatNormal: slot(clearcoat['clearcoatNormalTexture']),
			transmission: slot(transmission['transmissionTexture'])
		})
	})
}

/**
 * Which image each material's slots read, from a glTF-Transform document,
 * one entry per material in order. A document holds one texture per image, in
 * the order a reader met them, so a texture's place is its image's.
 */
export function describeDocumentTextures(
	document: Document
): MaterialTextureInfo[] {
	const textures = document.getRoot().listTextures()
	const slot = (
		texture: Texture | null,
		info: TextureInfo | null
	): SlotTexture | undefined => {
		if (!texture) return undefined
		const image = textures.indexOf(texture)
		return {
			image,
			texCoord:
				info?.getExtension<Transform>(TEXTURE_TRANSFORM)?.getTexCoord() ??
				info?.getTexCoord() ??
				0,
			mimeType: texture.getMimeType() || mimeOfUri(texture.getURI()),
			name: imageName(texture.getName(), texture.getURI(), image)
		}
	}

	return document
		.getRoot()
		.listMaterials()
		.map((material: Material) => {
			const clearcoat = material.getExtension<Clearcoat>(
				KHRMaterialsClearcoat.EXTENSION_NAME
			)
			const transmission = material.getExtension<Transmission>(
				KHRMaterialsTransmission.EXTENSION_NAME
			)
			return present({
				baseColor: slot(
					material.getBaseColorTexture(),
					material.getBaseColorTextureInfo()
				),
				metallicRoughness: slot(
					material.getMetallicRoughnessTexture(),
					material.getMetallicRoughnessTextureInfo()
				),
				normal: slot(
					material.getNormalTexture(),
					material.getNormalTextureInfo()
				),
				occlusion: slot(
					material.getOcclusionTexture(),
					material.getOcclusionTextureInfo()
				),
				emissive: slot(
					material.getEmissiveTexture(),
					material.getEmissiveTextureInfo()
				),
				clearcoat: clearcoat
					? slot(
							clearcoat.getClearcoatTexture(),
							clearcoat.getClearcoatTextureInfo()
						)
					: undefined,
				clearcoatRoughness: clearcoat
					? slot(
							clearcoat.getClearcoatRoughnessTexture(),
							clearcoat.getClearcoatRoughnessTextureInfo()
						)
					: undefined,
				clearcoatNormal: clearcoat
					? slot(
							clearcoat.getClearcoatNormalTexture(),
							clearcoat.getClearcoatNormalTextureInfo()
						)
					: undefined,
				transmission: transmission
					? slot(
							transmission.getTransmissionTexture(),
							transmission.getTransmissionTextureInfo()
						)
					: undefined
			})
		})
}

/** The slots that hold an image, without keys for those that do not. */
const present = (
	slots: Record<TextureSlot, SlotTexture | undefined>
): MaterialTextureInfo =>
	Object.fromEntries(
		Object.entries(slots).filter(([, texture]) => texture !== undefined)
	)
