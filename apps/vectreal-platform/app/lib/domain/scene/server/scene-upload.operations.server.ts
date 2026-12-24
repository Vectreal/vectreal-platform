import { ApiResponse } from '@shared/utils'
import { readGlbExtensionsUsed } from '@vctrl/core/model-loader'
import { count, eq } from 'drizzle-orm'

import { isBillingStateReadOnly } from '../../../../constants/plan-config'
import { getDbClient } from '../../../../db/client'
import { projects } from '../../../../db/schema/project/projects'
import { scenes } from '../../../../db/schema/project/scenes'
import {
	recordThumbnailPlaceholder,
	uploadSceneAssets
} from '../../asset/asset-storage.server'
import {
	EntitlementRequiredError,
	isRoutableDomainError
} from '../../billing/entitlement-required-error'
import {
	hasEntitlement,
	getRecommendedUpgrade
} from '../../billing/entitlement-service.server'
import { assertWithinQuota } from '../../billing/quota-enforcement.server'
import { STUDIO_FINISH_FILENAME } from '../scene-asset-roles'
import { thumbnailSizeFileName } from '../scene-thumbnail-sizes'
import { sceneSettingsService } from './scene-settings-service.server'

import type { EntitlementKey } from '../../../../constants/plan-config'
import type { SceneSettingsRequest } from '../../../../types/api'
import type {
	SceneSaveAccess,
	SceneUploadAccess
} from '../../access/resource-access.server'
import type { ThumbnailUploadExtras } from '../scene-thumbnail-sizes'

type UploadPreparedScene = {
	sceneId: string
	projectId: string
	existingAssets: Record<string, { assetId: string; contentHash: string }>
}

/**
 * Refuses an upload while the billing state of the organization that will hold
 * the scene is read-only. That is the scene's destination, never the caller's
 * own organization: grading another one lets a lapsed organization through
 * whenever the caller has a healthy one, and refuses paid work whenever not.
 *
 * `scene_upload` is granted on every plan, so this only ever denies on billing
 * state; there is no upgrade that grants it.
 */
async function assertUploadEntitled({
	organizationId
}: SceneSaveAccess): Promise<void> {
	// Named once. Written twice, the key consulted and the key reported could
	// disagree, and the error would name an entitlement nothing checked.
	const entitlementKey: EntitlementKey = 'scene_upload'
	const entitlement = await hasEntitlement(organizationId, entitlementKey)
	if (entitlement.granted) return

	throw new EntitlementRequiredError({
		organizationId,
		entitlementKey,
		plan: entitlement.effectivePlan,
		billingState: entitlement.billingState,
		upgradeTo: getRecommendedUpgrade(entitlement.effectivePlan),
		message: isBillingStateReadOnly(entitlement.billingState)
			? 'Uploads are unavailable: payment required to restore access.'
			: 'Uploads are not available on your current plan.'
	})
}

/**
 * Opens a save: refuses what the plan does not allow before anything is
 * uploaded, and answers the files the scene already holds.
 */
export async function prepareSceneUpload(
	scene: SceneSaveAccess
): Promise<UploadPreparedScene> {
	await assertUploadEntitled(scene)

	const { sceneId, projectId, organizationId } = scene
	if (scene.isNew) {
		await assertWithinQuota({
			organizationId,
			limitKey: 'scenes_total',
			measure: async () => {
				const [row] = await getDbClient()
					.select({ total: count() })
					.from(scenes)
					.innerJoin(projects, eq(projects.id, scenes.projectId))
					.where(eq(projects.organizationId, organizationId))
				return row?.total ?? 0
			},
			message: ({ limit }) =>
				`Scene limit reached for your plan (${limit}). Delete a scene or upgrade to create more.`
		})
	}

	// Stored files are reused by content hash while the scene stays in its
	// project. A move uploads them afresh, into the destination's storage.
	const existingAssets =
		scene.isNew || scene.isMove
			? {}
			: await sceneSettingsService.getExistingAssetHashes(sceneId)

	return { sceneId, projectId, existingAssets }
}

/**
 * Stores a thumbnail's prepared sizes after the thumbnail itself, and gives
 * up on them rather than on the thumbnail: they only make it load faster, so
 * a storage limit or a failed write leaves the thumbnail as it always was.
 * Same batch as the thumbnail, so a save that never commits reclaims them
 * with the rest of its uploads; the save links the ones returned.
 */
async function storeThumbnailSizes(
	scene: SceneSaveAccess,
	request: SceneSettingsRequest,
	sizes: ThumbnailUploadExtras['sizes']
): Promise<string[]> {
	try {
		const stored = await uploadSceneAssets(
			scene,
			await Promise.all(
				sizes.map(async (size) => ({
					// Named here, not by the client: the name is what keeps a size
					// out of the model (`isUrlServedSceneAsset`).
					fileName: thumbnailSizeFileName(size.width),
					data: new Uint8Array(await size.file.arrayBuffer()),
					mimeType: size.file.type,
					type: 'image' as const
				}))
			),
			request.requestId
		)
		return stored.map((size) => size.assetId)
	} catch (error) {
		console.warn('[scene-upload] thumbnail sizes not stored', {
			sceneId: scene.sceneId,
			error: error instanceof Error ? error.message : String(error)
		})
		return []
	}
}

export async function uploadSceneAsset(
	scene: SceneSaveAccess,
	request: SceneSettingsRequest,
	file: File,
	kind: 'buffer' | 'image',
	/** A thumbnail's prepared sizes and placeholder, sent with it. */
	thumbnailExtras?: ThumbnailUploadExtras
): Promise<Response> {
	const { sceneId, projectId } = scene
	try {
		await assertUploadEntitled(scene)
		const bytes = new Uint8Array(await file.arrayBuffer())

		const [uploadResult] = await uploadSceneAssets(
			scene,
			[
				{
					fileName: file.name,
					data: bytes,
					mimeType: file.type || 'application/octet-stream',
					type: kind,
					// A studio finish loads as a model of its own, so it records the
					// extensions it uses the way a published GLB does: a model that
					// records none is loaded without the decoders it needs.
					...(file.name === STUDIO_FINISH_FILENAME
						? { metadata: { gltfExtensionsUsed: readGlbExtensionsUsed(bytes) } }
						: {})
				}
			],
			request.requestId
		)

		// On the row whether this upload created it or reused it: a reused row
		// keeps its metadata, and would otherwise keep no placeholder. Like the
		// sizes, it only makes the thumbnail load nicer, so it never fails it.
		if (thumbnailExtras?.placeholder) {
			await recordThumbnailPlaceholder(
				uploadResult.assetId,
				thumbnailExtras.placeholder
			).catch((error: unknown) =>
				console.warn('[scene-upload] thumbnail placeholder not stored', {
					sceneId,
					error: error instanceof Error ? error.message : String(error)
				})
			)
		}

		return ApiResponse.success({
			sceneId,
			projectId,
			assetId: uploadResult.assetId,
			fileName: uploadResult.fileName,
			mimeType: uploadResult.mimeType,
			...(thumbnailExtras?.sizes.length
				? {
						sizeAssetIds: await storeThumbnailSizes(
							scene,
							request,
							thumbnailExtras.sizes
						)
					}
				: {})
		})
	} catch (error) {
		/*
		  A quota or entitlement refusal is not a server error. Flattening one
		  here reaches the client as a 500 carrying its message and none of its
		  meaning - no limit, no plan, no upgrade prompt, no payment prompt. The
		  route's own handler maps both.
		*/
		if (isRoutableDomainError(error)) {
			throw error
		}
		return ApiResponse.serverError(
			error instanceof Error ? error.message : 'Failed to upload scene asset'
		)
	}
}

export async function uploadSceneGltf(
	scene: SceneSaveAccess,
	request: SceneSettingsRequest,
	file: File
): Promise<Response> {
	const { sceneId, projectId } = scene
	try {
		await assertUploadEntitled(scene)
		const bytes = new Uint8Array(await file.arrayBuffer())

		const [uploadResult] = await uploadSceneAssets(
			scene,
			[
				{
					fileName: file.name || 'scene.gltf',
					data: bytes,
					mimeType: file.type || 'model/gltf+json',
					type: 'buffer'
				}
			],
			request.requestId
		)

		return ApiResponse.success({
			sceneId,
			projectId,
			assetId: uploadResult.assetId,
			fileName: uploadResult.fileName,
			mimeType: uploadResult.mimeType
		})
	} catch (error) {
		/*
		  A quota or entitlement refusal is not a server error. Flattening one
		  here reaches the client as a 500 carrying its message and none of its
		  meaning - no limit, no plan, no upgrade prompt, no payment prompt. The
		  route's own handler maps both.
		*/
		if (isRoutableDomainError(error)) {
			throw error
		}
		return ApiResponse.serverError(
			error instanceof Error ? error.message : 'Failed to upload scene glTF'
		)
	}
}

/**
 * Stores the GLB a publish will point at, with the extensions it uses
 * recorded on the row: the embed reads them to load only the decoders the
 * file needs. Linked to nothing until the publish commits, so `requestId`
 * names the batch a failed publish reclaims.
 */
export async function storePublishedGlb(params: {
	scene: SceneUploadAccess
	bytes: Uint8Array
	fileName?: string
	mimeType?: string
	requestId?: string
}) {
	const [uploadResult] = await uploadSceneAssets(
		params.scene,
		[
			{
				fileName: params.fileName ?? 'scene.glb',
				data: params.bytes,
				mimeType: params.mimeType ?? 'model/gltf-binary',
				type: 'buffer',
				metadata: { gltfExtensionsUsed: readGlbExtensionsUsed(params.bytes) }
			}
		],
		params.requestId
	)
	return uploadResult
}

export async function uploadPublishedGlb(
	scene: SceneSaveAccess,
	request: SceneSettingsRequest,
	file: File
): Promise<Response> {
	const { sceneId, projectId } = scene
	try {
		await assertUploadEntitled(scene)
		const uploadResult = await storePublishedGlb({
			scene,
			bytes: new Uint8Array(await file.arrayBuffer()),
			fileName: file.name || 'scene.glb',
			mimeType: file.type || 'model/gltf-binary',
			requestId: request.requestId
		})

		return ApiResponse.success({
			sceneId,
			projectId,
			assetId: uploadResult.assetId,
			fileName: uploadResult.fileName,
			mimeType: uploadResult.mimeType
		})
	} catch (error) {
		/*
		  A quota or entitlement refusal is not a server error. Flattening one
		  here reaches the client as a 500 carrying its message and none of its
		  meaning - no limit, no plan, no upgrade prompt, no payment prompt. The
		  route's own handler maps both.
		*/
		if (isRoutableDomainError(error)) {
			throw error
		}
		return ApiResponse.serverError(
			error instanceof Error ? error.message : 'Failed to upload published GLB'
		)
	}
}
