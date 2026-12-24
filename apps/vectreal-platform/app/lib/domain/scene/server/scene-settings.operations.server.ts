import { ApiResponse } from '@shared/utils'
import { SerializedSceneAssetDataMap, SceneSettings } from '@vctrl/core'

import { reportServerError } from '../../../observability/report-server-error.server'
import { SceneChangedError } from '../../access/scene-lock.server'
import {
	reclaimStaleProjectAssets,
	reclaimUploadBatch
} from '../../asset/asset-reclaim.server'
import { getProject } from '../../project/project-repository.server'
import { getScene, getSceneFolder } from './scene-folder-repository.server'
import { assertParsed } from './scene-operation-context.server'
import {
	SceneSaveRefusedError,
	sceneSettingsService
} from './scene-settings-service.server'

import type { SceneSettingsRequest } from '../../../../types/api'
import type { SceneMetaState } from '../../../../types/publisher-config'
import type {
	SceneAccess,
	SceneSaveAccess
} from '../../access/resource-access.server'

type SaveSceneSettingsRequest = SceneSettingsRequest & {
	meta: SceneMetaState
	settings: SceneSettings
	sceneAssetIds: string[]
}

export async function saveSceneSettings(
	scene: SceneSaveAccess,
	request: SceneSettingsRequest
): Promise<Response> {
	const { sceneId, projectId, userId } = scene

	try {
		console.info('[scene-settings] save operation started', {
			requestId: request.requestId,
			userId,
			sceneId
		})

		const validationResult = request as SaveSceneSettingsRequest
		assertParsed(
			validationResult.settings,
			'Scene settings request must be validated before calling operations'
		)
		assertParsed(
			validationResult.sceneAssetIds,
			'commit-scene-save requires sceneAssetIds'
		)

		const saveResult = await sceneSettingsService.saveSceneSettingsFromAssetIds(
			{
				scene,
				targetFolderId: request.targetFolderId,
				meta: validationResult.meta,
				settings: validationResult.settings,
				sceneAssetIds: validationResult.sceneAssetIds,
				sourceAssetId: request.sourceAssetId,
				promisedPrivate: request.promisedPrivate,
				optimizationReport: request.optimizationReport,
				optimizationSettings: request.optimizationSettings,
				initialSceneBytes: request.initialSceneBytes
			}
		)

		console.info('[scene-settings] save operation completed', {
			requestId: request.requestId,
			userId,
			sceneId,
			projectId,
			unchanged: Boolean((saveResult as { unchanged?: boolean }).unchanged)
		})

		// Anything this batch uploaded that the commit did not link is
		// unreachable from here on: it is in no link table, so no later save or
		// delete would ever list it as a candidate.
		await reclaimUploadBatch({
			requestId: request.requestId,
			projectId,
			keepAssetIds: validationResult.sceneAssetIds
		})
		// Backstop for batches that never reached any commit, so no request ever
		// carries their id. A successful save is the only in-band trigger there is.
		await reclaimStaleProjectAssets({ projectId })

		const [stats, savedScene] = await Promise.all([
			sceneSettingsService.getSceneStats(sceneId),
			getScene(sceneId, userId)
		])
		if (!savedScene) {
			throw new Error(`Scene not found with ID: ${sceneId}`)
		}

		const [project, folder] = await Promise.all([
			getProject(savedScene.projectId, userId),
			savedScene.folderId
				? getSceneFolder(savedScene.folderId, userId)
				: Promise.resolve(null)
		])

		const result = {
			...saveResult,
			sceneId,
			stats,
			currentLocation: {
				projectId: savedScene.projectId,
				projectName: project?.name ?? null,
				folderId: savedScene.folderId,
				folderName: folder?.name ?? null
			}
		}
		return ApiResponse.success(result)
	} catch (error) {
		const refused = error instanceof SceneSaveRefusedError
		const changed = error instanceof SceneChangedError
		if (!refused && !changed) {
			reportServerError(error, {
				properties: {
					requestId: request.requestId,
					userId,
					sceneId
				}
			})
		}
		// The uploads are already committed to storage by the time the save is
		// rejected. Nothing linked them, so this is the last chance to find them.
		await reclaimUploadBatch({ requestId: request.requestId, projectId })
		if (changed) {
			return ApiResponse.error(error.message, 409)
		}
		if (refused) {
			return ApiResponse.badRequest(error.message)
		}
		return ApiResponse.serverError(
			error instanceof Error ? error.message : 'Failed to save scene settings'
		)
	}
}

export async function getSceneSettings(
	{ sceneId }: SceneAccess<'scene:read'>,
	options?: { forPublicView?: boolean }
): Promise<Response> {
	try {
		const [result, meta] = await Promise.all([
			sceneSettingsService.getSceneSettingsWithAssets(sceneId),
			sceneSettingsService.getSceneMetadata(sceneId)
		])
		const serialized: SerializedSceneAssetDataMap = {}
		result?.assetDataMap?.forEach((value, key) => {
			serialized[key] = {
				data: Buffer.from(value.data).toString('base64'),
				mimeType: value.mimeType,
				fileName: value.fileName,
				encoding: 'base64'
			}
		})

		if (!result) {
			return ApiResponse.success({
				meta,
				settings: null,
				assets: null,
				assetData: serialized,
				gltfJson: null
			})
		}

		const finalResult =
			options?.forPublicView && result.settings?.hotspots
				? {
						...result,
						settings: {
							...result.settings,
							hotspots: result.settings.hotspots.filter((h) => !h.internalOnly)
						}
					}
				: result

		return ApiResponse.success({ ...finalResult, meta, assetData: serialized })
	} catch (error) {
		reportServerError(error, {
			properties: { sceneId }
		})
		// Reported above with its detail. The message is not echoed: a failed
		// read throws here, and a driver error's message carries its SQL.
		return ApiResponse.serverError('Failed to get scene settings')
	}
}
