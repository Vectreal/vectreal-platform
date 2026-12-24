import { ContentType, HttpStatusCode } from '@vctrl/core'

import type { SceneSummary } from '../components/dashboard/scene-card'
import type { assets, sceneSettings } from '../db/schema'
import type { ScenePublishRights } from '../lib/domain/dashboard/scene-detail-capabilities'
import type { SceneVersion } from '../lib/domain/scene/unpublished-changes'
import type { ProcessState, SceneMetaState } from './publisher-config'
import type { JSONDocument } from '@gltf-transform/core'
import type { User } from '@supabase/supabase-js'
import type {
	ApiEnvelope,
	ExtendedGLTFDocument,
	Optimizations,
	OptimizationReport,
	PublishedModelRef,
	SceneAssetRef,
	SceneAssetRefMap,
	SceneSettings,
	SerializedGLTFExportResult
} from '@vctrl/core'

export type {
	SceneAssetRef,
	SceneAssetRefMap,
	SerializedSceneAssetDataMap
} from '@vctrl/core'

// ============================================================================
// Asset Types
// ============================================================================

/** GLTF export result for JSON transfer (uses SerializedGLTFExportResult from core). */
export type GLTFExportResult = SerializedGLTFExportResult

/* Database record type for assets associated with scenes. */
export type SceneAssetRecord = typeof assets.$inferSelect

/** Binary asset payload returned from scene endpoints before serialization. */
export interface SceneAssetBinaryData {
	readonly data: Uint8Array
	readonly mimeType: string
	readonly fileName: string
}

/** In-memory asset map keyed by asset id. */
export type SceneAssetBinaryDataMap = Map<string, SceneAssetBinaryData>

// ============================================================================
// Scene Settings Types
// ============================================================================

/** Scene configuration for API operations (includes publisher metadata). */
export interface SceneConfigData extends SceneSettings {
	readonly process?: ProcessState
}

export type SceneSettingsRecord = typeof sceneSettings.$inferSelect

export type SceneSettingsWithAssets = {
	settings: SceneSettingsRecord
	/** The model on screen: every link but the kept original and the finish. */
	assets: SceneAssetRecord[]
	/** The original the model was optimized from, when the scene keeps one. */
	sourceAsset: SceneAssetRecord | null
	/** A studio finish an older release stored, until its removal. */
	finishAsset: SceneAssetRecord | null
}

export type SceneSettingsUpsertInput = {
	sceneId: string
	createdBy: string
	settings: SceneSettings
}

// ============================================================================
// Scene Settings Operations
// ============================================================================

/** Common parameters for scene operations. */
interface BaseSceneParams {
	readonly sceneId: string
	readonly userId: string
}

/** Parameters for scene settings requests. */
export interface SceneSettingsRequest extends Partial<BaseSceneParams> {
	readonly action: string
	readonly requestId?: string
	readonly projectId?: string
	readonly targetProjectId?: string
	readonly targetFolderId?: string | null
	readonly meta?: SceneMetaState
	readonly settings?: SceneSettings
	readonly gltfJson?: JSONDocument
	readonly sceneAssetIds?: string[]
	/** The kept original, linked apart from the model's assets. */
	readonly sourceAssetId?: string
	/** Absent on a publish that keeps the GLB that is live. */
	readonly publishedAssetId?: string
	readonly madeFrom?: PublishedFrom
	/** See `keepLiveVersion`. */
	readonly promisedPrivate?: boolean
	readonly optimizationReport?: OptimizationReport
	readonly optimizationSettings?: Optimizations
	readonly initialSceneBytes?: number
}

/** A save as a publish names it: a rename moves no settings time. */
export interface PublishedFrom {
	readonly settingsUpdatedAt: string | null
	readonly name: string
	readonly description: string
}

/** Parameters for retrieving scene settings. */
export type GetSceneSettingsParams = BaseSceneParams

/** What a save writes, beside the scene it writes to. */
export interface SaveSceneSettingsParams {
	readonly targetFolderId?: string | null
	readonly meta: SceneMetaState
	readonly settings: SceneSettings
	readonly optimizationReport?: OptimizationReport
	readonly optimizationSettings?: Optimizations
	readonly initialSceneBytes?: number
}

/** Omitted optional fields are left unchanged; null or '' clears them. */
export interface SceneMetadataUpdateInput {
	readonly name: string
	readonly description?: string | null
	readonly thumbnailUrl?: string | null
	/** See `keepLiveVersion`. */
	readonly promisedPrivate?: boolean
}

/** Every action `/api/scenes` takes. */
export type SceneSettingsAction =
	| 'prepare-scene-upload'
	| 'commit-scene-save'
	| 'commit-scene-publish'
	| 'revoke-scene-publish'
	| 'get-scene-settings'
	| 'upload-scene-asset'
	| 'upload-scene-gltf'
	| 'upload-published-glb'
	| 'update-scene-metadata'

/*
 * The content-mutation types that lived here moved to
 * `lib/domain/dashboard/dashboard-mutations`, which is the contract both the
 * client hook and the endpoint import - so the request side is typed too,
 * rather than hand-built FormData on one end and hand-parsed on the other.
 */

/**
 * A saved scene as every client surface receives it: settings and glTF JSON
 * inline, binary assets by reference.
 *
 * There used to be a second, near-identical `SceneAggregateResponse` carrying
 * `assetData` instead of `assetRefs`. It described the same scene one step
 * later, after the client had downloaded those assets, and only the client
 * itself ever built one. Resolving references is the loader's job now, so the
 * app has one scene shape again.
 */
export interface SceneManifestResponse {
	readonly sceneId: string
	readonly meta: SceneMetaState | null
	readonly stats: SceneStatsData | null
	readonly gltfJson: ExtendedGLTFDocument | null
	readonly assetRefs: SceneAssetRefMap | null
	readonly assets: SceneAssetRecord[] | null
	readonly settings?: SceneSettings | null
	readonly settingsUpdatedAt: string | null
	/**
	 * The original the model was optimized from, when the scene keeps one.
	 * Fetched only when the publisher re-derives, never as part of the model.
	 */
	readonly source: SceneSourceRef | null
}

export interface SceneSourceRef extends SceneAssetRef {
	readonly assetId: string
}

/**
 * The manifest an external embed receives. Not a `Partial` of
 * {@link SceneManifestResponse}: the fields it omits are omitted on purpose
 * (see `buildEmbedSceneManifest`), and a shared optional type would let one of
 * them be added back without anyone noticing.
 */
export interface SceneEmbedManifestResponse {
	readonly sceneId: string
	readonly meta: SceneMetaState | null
	/** The optimized, published GLB. The only model an embed ever loads. */
	readonly publishedModel: PublishedModelRef
	/**
	 * What an embed fetches beside the GLB: the persisted shadow bake, and the
	 * scene's thumbnail and its sizes when visitors see it. Often empty.
	 */
	readonly assetRefs: SceneAssetRefMap
	/**
	 * The thumbnail's blurred placeholder, a data URL of a few hundred bytes,
	 * when `assetRefs` carries a thumbnail saved with one.
	 */
	readonly thumbnailPlaceholder?: string
	readonly settings: SceneSettings | null
	readonly settingsUpdatedAt: string | null
}

export interface SaveSceneSettingsResponse {
	readonly sceneId: string
	readonly stats: SceneStatsData | null
	readonly currentLocation?: SceneCurrentLocation
	readonly unchanged?: boolean
	readonly [key: string]: unknown
}

export interface PublishSceneResponse {
	readonly sceneId: string
	readonly stats: SceneStatsData | null
	readonly asset?: unknown
	readonly [key: string]: unknown
}

export interface ScenePublishStateResponse {
	readonly sceneId: string
	readonly status: 'draft' | 'published'
	readonly publishedAt: string | null
	readonly publishedAssetId: string | null
	readonly publishedAssetSizeBytes: number | null
}

export interface RevokeScenePublishResponse {
	readonly sceneId: string
	readonly status: 'draft'
	readonly revoked: true
}

export interface PublishedSceneMetaResponse {
	readonly sceneId: string
	readonly projectId: string
	readonly status: string
	readonly publishedAssetId: string
	readonly publishedAt: Date | string
	readonly publishedAssetSizeBytes?: number | null
}

export interface SceneCurrentLocation {
	readonly projectId: string | null
	readonly projectName: string | null
	readonly folderId: string | null
	readonly folderName: string | null
}

export function isSceneCurrentLocation(
	value: unknown
): value is SceneCurrentLocation {
	if (!value || typeof value !== 'object') {
		return false
	}

	const candidate = value as Record<string, unknown>

	return (
		'projectId' in candidate &&
		(typeof candidate.projectId === 'string' || candidate.projectId === null) &&
		'projectName' in candidate &&
		(typeof candidate.projectName === 'string' ||
			candidate.projectName === null) &&
		'folderId' in candidate &&
		(typeof candidate.folderId === 'string' || candidate.folderId === null) &&
		'folderName' in candidate &&
		(typeof candidate.folderName === 'string' || candidate.folderName === null)
	)
}

export interface SceneLocationOption {
	readonly id: string
	readonly name: string
	/** Null unless the person is in several organizations. */
	readonly organizationName: string | null
}

export interface SceneLocationFolderOption {
	readonly id: string
	readonly name: string
	readonly parentFolderId: string | null
	readonly depth: number
}

export interface SceneLocationOptionsResponse {
	readonly projects: SceneLocationOption[]
	readonly folders: SceneLocationFolderOption[]
	readonly selectedProjectId: string | null
}

export interface PublisherLoaderData {
	readonly isMobileRequest: boolean
	readonly user: User | null
	readonly sceneId: string | null
	readonly projectId: string | null
	readonly currentLocation: SceneCurrentLocation
	readonly sceneManifest: SceneManifestResponse | null
	readonly publishedMeta: PublishedSceneMetaResponse | null
	/** From the reader's role in the open scene's project. Null with none open. */
	readonly publishRights: ScenePublishRights | null
	readonly maxSceneBytes: number | null
	/** Signed in with no scene open: the scenes to offer on the empty stage. Empty otherwise. */
	readonly recentScenes: readonly SceneSummary[]
}

// ============================================================================
// API Response Types
// ============================================================================

/**
 * Standard API response wrapper.
 * @template T The type of the response data
 */
export interface ApiResponse<T = unknown> {
	readonly data?: ApiEnvelope<T>['data']
	readonly error?: ApiEnvelope<T>['error']
	readonly success: boolean
}

/** User context for authenticated API operations. */
/**
 * Who is asking. It carries no headers on purpose: the session cookies
 * Supabase writes during a request reach the response through
 * `sessionCookieMiddleware`, so a route has nothing to forward.
 */
export interface ApiUserContext {
	readonly user: User
}

/** API error with structured information. */
export interface ApiError extends Error {
	readonly status: HttpStatusCode
	readonly code?: string
}

// ============================================================================
// HTTP Constants
// ============================================================================
export { HttpStatusCode, ContentType }

// ============================================================================
// Scene Stats Types
// ============================================================================

/** Parameters for saving scene stats alongside scene settings. */
export interface SaveSceneStatsParams {
	readonly sceneId: string
	readonly userId: string
	readonly label?: string
	readonly description?: string
	readonly optimizationReport?: OptimizationReport
}

/** Parameters for querying scene stats. */
export interface GetSceneStatsParams {
	readonly sceneId: string
}

/** Scene stats response data. */
export interface SceneStatsData {
	readonly id: string
	readonly sceneId: string
	readonly label?: string | null
	readonly description?: string | null
	readonly baseline?: SceneStatsSnapshot | null
	readonly optimized?: SceneStatsSnapshot | null
	readonly initialSceneBytes?: number | null
	readonly currentSceneBytes?: number | null
	/**
	 * Whether the published file is what publishing the saved scene would ship.
	 * Null when nothing is published, or published before this was recorded.
	 */
	readonly publishedIsCurrent?: boolean | null
	/**
	 * What an embed fetches beside the GLB under the saved settings: shadow
	 * bake, loading thumbnail, marker artwork. See `sceneDownloadBytes`.
	 */
	readonly sideAssetBytes?: number
	/**
	 * Whether visitors keep the live version until the next publish when the
	 * scene is saved. False, the default, while a save goes live by itself.
	 */
	readonly savesArePrivate?: boolean
	/**
	 * What visitors see while saved changes wait for a publish. Null while the
	 * saved scene is what they see, or nothing is published.
	 */
	readonly live?:
		| (SceneVersion & {
				/** The last save that went live by itself, if any did. */
				savedAt?: Date | string | null
		  })
		| null
	readonly appliedOptimizations?: string[] | null
	readonly optimizationSettings?: Optimizations | null
	// Extended persisted metrics that do not fit the snapshot count schema.
	readonly additionalMetrics?: SceneAdditionalMetrics | null
	readonly createdAt: Date
	/** Null once that person's account is deleted. */
	readonly createdBy: string | null
}

export interface SceneAdditionalMetrics {
	// Texture payload size in bytes before optimization.
	readonly initialTextureBytes?: number | null
	// Texture payload size in bytes after optimization.
	readonly currentTextureBytes?: number | null
	readonly [key: string]: unknown
}

export interface SceneStatsSnapshot {
	readonly verticesCount?: number | null
	readonly primitivesCount?: number | null
	readonly meshesCount?: number | null
	// Texture asset count, not texture bytes.
	readonly texturesCount?: number | null
	readonly materialsCount?: number | null
}

/** Detail payload for scene stats refresh events. */
export interface SceneStatsUpdatedDetail {
	readonly sceneId?: string
}
