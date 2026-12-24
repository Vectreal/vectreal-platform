import { createBillingLimitErrorFromResponse } from '../../billing/client/billing-limit-error'
import { MODEL_FILE_REQUIRED } from '../live-scene-copy'
import {
	postFormWithProgress,
	ServerFailureError
} from './post-form-with-progress'
import { sceneActionForm } from './scene-action-form'
import { createSceneRequestId } from './scene-request-id'
import { buildSceneUploadFileDescriptor } from './scene-upload-manifest'

import type {
	PublishedFrom,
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
	/** The save the GLB was made from. */
	madeFrom: PublishedFrom
}

interface PublishSceneFromGlbResult {
	publishState: ScenePublishStateResponse
	response: PublishSceneResponse
}

/** Something between us and the server answers with a page, not with JSON. */
const readAnswer = (response: Response) =>
	response.json().catch(() => {
		throw new ServerFailureError(
			`The server could not answer (${response.status}).`
		)
	})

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
	onCommitting,
	madeFrom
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

	const uploadPayload = await readAnswer(uploadResponse)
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
	const published = await commitPublish(
		sceneId,
		csrfToken,
		requestId,
		madeFrom,
		{
			publishedAssetId: uploadedAsset.assetId
		}
	)
	if (!published) throw new Error('Failed to publish scene')
	return published
}

/**
 * Publishes the saved scene with the model that is live. Null when that model
 * no longer fits it, and the caller has to publish with a new one.
 */
export function publishWithLiveModel({
	sceneId,
	csrfToken,
	madeFrom
}: Pick<
	PublishSceneFromGlbInput,
	'sceneId' | 'csrfToken' | 'madeFrom'
>): Promise<PublishSceneFromGlbResult | null> {
	return commitPublish(sceneId, csrfToken, createSceneRequestId(), madeFrom, {
		model: 'live'
	})
}

async function commitPublish(
	sceneId: string,
	csrfToken: string,
	requestId: string,
	madeFrom: PublishedFrom,
	model: { publishedAssetId: string } | { model: 'live' }
): Promise<PublishSceneFromGlbResult | null> {
	const publishFormData = sceneActionForm('commit-scene-publish', csrfToken)
	publishFormData.append('sceneId', sceneId)
	publishFormData.append('requestId', requestId)
	for (const [key, value] of Object.entries(model)) {
		publishFormData.append(key, value)
	}
	publishFormData.append('savedAt', madeFrom.settingsUpdatedAt ?? '')
	publishFormData.append('savedName', madeFrom.name)
	publishFormData.append('savedDescription', madeFrom.description)

	const publishResponse = await fetch(`/api/scenes/${sceneId}`, {
		method: 'POST',
		body: publishFormData
	})

	const publishPayload = await readAnswer(publishResponse)
	if (publishPayload?.code === MODEL_FILE_REQUIRED) return null
	const publishBillingLimitError = createBillingLimitErrorFromResponse(
		publishResponse.status,
		publishPayload,
		'Failed to publish scene'
	)
	if (publishBillingLimitError) {
		throw publishBillingLimitError
	}

	if (!publishResponse.ok) {
		const message = normalizeError(
			publishPayload,
			publishResponse.status,
			'Failed to publish scene'
		)
		// A refusal left the scene as it was; a failure may have come after.
		throw publishResponse.status >= 500
			? new ServerFailureError(message)
			: new Error(message)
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
			publishedAssetId:
				'publishedAssetId' in model
					? model.publishedAssetId
					: String(publishData.assetId),
			// The size the server stored, as the publish recorded it.
			publishedAssetSizeBytes: publishData.stats?.currentSceneBytes ?? null
		}
	}
}
