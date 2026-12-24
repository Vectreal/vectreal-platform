import { createBillingLimitErrorFromResponse } from '../../billing/client/billing-limit-error'
import { postFormWithProgress } from './post-form-with-progress'
import { sceneActionForm } from './scene-action-form'
import { createSceneRequestId } from './scene-request-id'
import { buildSceneUploadFileDescriptor } from './scene-upload-manifest'

import type {
	PublishSceneResponse,
	ScenePublishStateResponse
} from '../../../../types/api'

interface PublishSceneFromGlbInput {
	sceneId: string
	/** The page's CSRF token, sent with the upload and the commit. */
	csrfToken: string
	baseFileName: string
	glbData: Uint8Array
	/** The upload's share sent so far, 0 to 1. */
	onUploadProgress?: (fraction: number) => void
	/** The GLB is stored and the publish is being committed. */
	onCommitting?: () => void
}

interface PublishSceneFromGlbResult {
	publishState: ScenePublishStateResponse
	response: PublishSceneResponse
}

function normalizeError(payload: unknown, status: number, fallback: string) {
	if (
		typeof payload === 'object' &&
		payload !== null &&
		'error' in payload &&
		typeof (payload as { error?: unknown }).error === 'string'
	) {
		return (payload as { error: string }).error
	}

	return `${fallback} (${status})`
}

export async function publishSceneFromGlb({
	sceneId,
	csrfToken,
	baseFileName,
	glbData,
	onUploadProgress = () => {},
	onCommitting
}: PublishSceneFromGlbInput): Promise<PublishSceneFromGlbResult> {
	// One id for the upload and the commit. It gives the server a scope for
	// reclaiming the GLB when the commit is refused on entitlement or quota, and
	// it is also what makes the write lock and the idempotency record specific to
	// this publish: without it the lock holder key falls back to a per-user
	// constant that a second concurrent publish matches.
	const requestId = createSceneRequestId()

	const uploadFormData = sceneActionForm('upload-published-glb', csrfToken)
	uploadFormData.append('sceneId', sceneId)
	uploadFormData.append('requestId', requestId)
	const uploadDescriptor = buildSceneUploadFileDescriptor(
		`${baseFileName}.glb`,
		glbData
	)
	uploadFormData.append('file', uploadDescriptor.file)

	const uploadResponse = await postFormWithProgress(
		`/api/scenes/${sceneId}`,
		uploadFormData,
		onUploadProgress
	)

	const uploadPayload = await uploadResponse.json()
	const uploadBillingLimitError = createBillingLimitErrorFromResponse(
		uploadResponse.status,
		uploadPayload,
		'Failed to upload GLB'
	)
	if (uploadBillingLimitError) {
		throw uploadBillingLimitError
	}

	if (!uploadResponse.ok) {
		throw new Error(
			normalizeError(
				uploadPayload,
				uploadResponse.status,
				'Failed to upload GLB'
			)
		)
	}

	const uploadedAsset =
		typeof uploadPayload === 'object' &&
		uploadPayload !== null &&
		'data' in uploadPayload
			? (uploadPayload as { data?: { assetId?: string } }).data
			: (uploadPayload as { assetId?: string })

	if (!uploadedAsset?.assetId) {
		throw new Error('Upload response is missing assetId')
	}

	onCommitting?.()
	const publishFormData = sceneActionForm('commit-scene-publish', csrfToken)
	publishFormData.append('sceneId', sceneId)
	publishFormData.append('requestId', requestId)
	publishFormData.append('publishedAssetId', uploadedAsset.assetId)

	const publishResponse = await fetch(`/api/scenes/${sceneId}`, {
		method: 'POST',
		body: publishFormData
	})

	const publishPayload = await publishResponse.json()
	const publishBillingLimitError = createBillingLimitErrorFromResponse(
		publishResponse.status,
		publishPayload,
		'Failed to publish scene'
	)
	if (publishBillingLimitError) {
		throw publishBillingLimitError
	}

	if (!publishResponse.ok) {
		throw new Error(
			normalizeError(
				publishPayload,
				publishResponse.status,
				'Failed to publish scene'
			)
		)
	}

	const publishData =
		typeof publishPayload === 'object' &&
		publishPayload !== null &&
		'data' in publishPayload
			? ((publishPayload as { data?: PublishSceneResponse }).data ??
				(publishPayload as PublishSceneResponse))
			: (publishPayload as PublishSceneResponse)

	const publishedAt =
		typeof publishData.publishedAt === 'string'
			? publishData.publishedAt
			: publishData.publishedAt instanceof Date
				? publishData.publishedAt.toISOString()
				: new Date().toISOString()

	return {
		response: publishData,
		publishState: {
			sceneId,
			status: 'published',
			publishedAt,
			publishedAssetId: uploadedAsset.assetId,
			// The size the server stored, as the publish recorded it.
			publishedAssetSizeBytes: publishData.stats?.currentSceneBytes ?? null
		}
	}
}
