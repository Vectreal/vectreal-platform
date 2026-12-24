import { randomUUID } from 'crypto'
import { createHash } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'
import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNotNull,
	lt,
	not,
	sql
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { MAX_STORED_FILE_BYTES } from '../../../constants/utility-constants'
import { getDbClient, type DbExecutor } from '../../../db/client'
import {
	assets,
	folders,
	projects,
	sceneAssets,
	scenePublished,
	scenePublishedAssets,
	scenes,
	sceneSettings
} from '../../../db/schema'
import { reportServerError } from '../../observability/report-server-error.server'
import { assertWithinQuota } from '../billing/quota-enforcement.server'
import { lockProject } from '../project/project-lock.server'
import { assetObjectPath } from './asset-object-path'

import type { SceneAssetBinaryDataMap } from '../../../types/api'
import type { SceneUploadAccess } from '../access/resource-access.server'

export interface AssetUploadResult {
	assetId: string
	fileName: string
	filePath: string
	fileSize: number
	mimeType: string
}

export interface GLTFAssetData {
	fileName: string
	data: Uint8Array
	mimeType: string
	type: 'buffer' | 'image'
	/** Facts about the bytes, recorded on the row a new upload creates. */
	metadata?: Record<string, unknown>
}

const db = getDbClient()
const ASSET_FOLDER_NAME = 'Scene Assets'
const DEFAULT_MIME_TYPE = 'application/octet-stream'
const STORAGE_BUCKET = 'assets'
let ensureBucketPromise: Promise<void> | null = null

/**
 * Returns a Supabase client authenticated with the service role key.
 * The service role bypasses RLS — all permission checks happen at the route layer.
 */
function getStorageClient() {
	const supabaseUrl = process.env.SUPABASE_URL?.trim()
	const secretKey = process.env.SUPABASE_SECRET_KEY?.trim()

	if (!supabaseUrl || !secretKey) {
		throw new Error(
			'Missing required environment variables: SUPABASE_URL and SUPABASE_SECRET_KEY must be set'
		)
	}

	return createClient(supabaseUrl, secretKey, {
		auth: { persistSession: false }
	}).storage
}

/**
 * Ensures the storage bucket exists before any object operations.
 * This keeps storage setup out of ad-hoc SQL migrations.
 */
async function ensureStorageBucket() {
	const storage = getStorageClient()

	const { data: bucket, error: getBucketError } =
		await storage.getBucket(STORAGE_BUCKET)

	if (getBucketError && getBucketError.message !== 'Bucket not found') {
		throw new Error(
			`Failed to inspect storage bucket: ${getBucketError.message}`
		)
	}

	if (!bucket) {
		const { error: createBucketError } = await storage.createBucket(
			STORAGE_BUCKET,
			{
				public: false,
				fileSizeLimit: MAX_STORED_FILE_BYTES
			}
		)

		if (
			createBucketError &&
			!createBucketError.message.toLowerCase().includes('already exists')
		) {
			throw new Error(
				`Failed to create storage bucket ${STORAGE_BUCKET}: ${createBucketError.message}`
			)
		}
	}
}

async function ensureStorageBucketOnce() {
	if (!ensureBucketPromise) {
		ensureBucketPromise = ensureStorageBucket().catch((error) => {
			ensureBucketPromise = null
			throw error
		})
	}

	await ensureBucketPromise
}

/**
 * Looks up the project's scene-asset folder without creating it.
 *
 * Exported so callers that only read assets (the reclaim sweep) share this
 * module's `(projectId, ASSET_FOLDER_NAME)` lookup instead of repeating the
 * folder name literal.
 */
export async function findAssetFolderId(
	projectId: string,
	executor: DbExecutor = db
): Promise<string | null> {
	const [folder] = await executor
		.select({ id: folders.id })
		.from(folders)
		.where(
			and(eq(folders.projectId, projectId), eq(folders.name, ASSET_FOLDER_NAME))
		)
		.limit(1)

	return folder?.id ?? null
}

/** The project's folder for scene assets, created when it has none yet. */
async function ensureAssetFolder(projectId: string): Promise<string> {
	const existingFolderId = await findAssetFolderId(projectId)
	if (existingFolderId) return existingFolderId

	return db.transaction(async (tx) => {
		await lockProject(tx, projectId)
		const createdMeanwhile = await findAssetFolderId(projectId, tx)
		if (createdMeanwhile) return createdMeanwhile

		const [created] = await tx
			.insert(folders)
			.values({
				id: randomUUID(),
				name: ASSET_FOLDER_NAME,
				projectId,
				parentFolderId: null
			})
			.returning({ id: folders.id })
		return created.id
	})
}

/**
 * How many same-bytes rows to consider before giving up on reuse. Duplicates
 * are the pathology this lookup exists to stop creating, so the list is short
 * by design.
 */
const REUSE_CANDIDATE_LIMIT = 25

/**
 * Computes a deterministic content hash used for de-duplication.
 */
function computeAssetHash(data: Uint8Array): string {
	return createHash('sha256').update(data).digest('hex')
}

/**
 * Finds an already-uploaded asset in this project's folder holding these exact
 * bytes, which some scene already references.
 *
 * Two rules, and both are load-bearing.
 *
 * The content hash is the identity, so it belongs in the predicate. Matching on
 * `(folderId, name)` and checking the hash afterwards looks equivalent but is
 * not: the asset folder is one per project, so every scene writes `scene.gltf`
 * and `scene-thumbnail.webp` into it. Once two rows share a name, an unordered
 * `limit(1)` returns an arbitrary one, the hash check fails against a row that
 * was never the right candidate, and another duplicate is written - which makes
 * the next lookup likelier to miss. That is how one folder came to hold 103
 * rows named `scene.gltf`.
 *
 * An unreferenced row is never reused, even when its bytes match. Such a row
 * belongs to an upload batch that has not committed yet, and handing it to a
 * second batch puts one row under two owners: whichever batch fails first
 * reclaims it, deleting an asset the other is about to link, and because
 * `scene_assets.asset_id` cascades the loser can end up returning success with
 * its glTF silently unlinked. No grace window fixes that, because the two
 * batches overlap for as long as the slower one takes. Sharing only what is
 * already referenced removes that case: a referenced row is one
 * `selectUnreferencedAssetIds` will never let anything delete.
 *
 * It narrows rather than eliminates. A row referenced when it is handed out can
 * lose its last reference before the reusing batch commits - re-save the scene
 * that held it, or delete that scene - and then it is collectable again. That
 * window needs a concurrent unlink of the same asset and costs a failed save
 * that succeeds on retry, where the shared-in-flight case cost a silently
 * unlinked scene. Closing it needs the reuse to take a reference rather than
 * observe one, which is a schema change and is filed, not done here.
 *
 * The cost is a duplicate row when two saves upload identical new bytes at the
 * same time, which is rare and self-correcting. The common case - re-saving a
 * scene whose assets are already linked - still deduplicates.
 */
async function findExistingAsset(
	hash: string,
	fileName: string,
	folderId: string
): Promise<typeof assets.$inferSelect | null> {
	const matches = await db
		.select()
		.from(assets)
		.where(
			and(
				eq(assets.folderId, folderId),
				eq(assets.name, fileName),
				sql`${assets.metadata}->>'contentHash' = ${hash}`
			)
		)
		.orderBy(desc(assets.createdAt))
		.limit(REUSE_CANDIDATE_LIMIT)

	if (matches.length === 0) return null

	const unreferenced = new Set(
		await selectUnreferencedAssetIds(matches.map((asset) => asset.id))
	)

	return matches.find((asset) => !unreferenced.has(asset.id)) ?? null
}

function getErrorMessage(error: unknown): string {
	if (error instanceof Error) {
		return error.message
	}

	return String(error)
}

/**
 * The organization whose storage allowance these bytes count against.
 *
 * Resolved from the project the assets are being written into, not from the
 * uploading user: a member can upload into a project owned by an organization
 * they were invited to, and it is that organization's allowance being spent.
 */
async function getProjectOrganizationId(projectId: string): Promise<string> {
	const [row] = await db
		.select({ organizationId: projects.organizationId })
		.from(projects)
		.where(eq(projects.id, projectId))
		.limit(1)

	if (!row) {
		throw new Error(`Project not found: ${projectId}`)
	}
	return row.organizationId
}

/**
 * Uploads extracted GLTF assets for a scene and persists asset metadata.
 *
 * Existing assets are reused when filename + content hash match, so repeated
 * saves avoid unnecessary uploads.
 */
export async function uploadSceneAssets(
	{ sceneId, userId, projectId }: SceneUploadAccess,
	gltfAssets: GLTFAssetData[],
	requestId?: string
): Promise<AssetUploadResult[]> {
	/*
	  Reads first, writes last. Reuse resolution and the quota check below only
	  need to know which folder to look in, not that one exists, so a request
	  that is about to be refused writes nothing on the way to being told no:
	  no folder row, no bucket, no client. A null id is a project with no folder
	  yet, so there is nothing to reuse and every entry counts as new bytes.
	*/
	const existingFolderId = await findAssetFolderId(projectId)
	const results: AssetUploadResult[] = []

	/*
	  Resolve reuse before uploading anything.

	  Two reasons the quota check has to happen here and not at the caller. The
	  bytes are the server's own `byteLength`, not a figure the client reported;
	  and the content hash already says which of them are new, so a re-save that
	  changes nothing adds nothing. `storage_bytes_total` was briefly enforced in
	  `prepareSceneUpload` against the client's scene size, which double-counted
	  on every update - the organization sum already included the scene being
	  saved - and never ran for `upload-scene-asset`, `upload-scene-gltf` or
	  `upload-published-glb`, which are the three actions that write bytes.

	  Refusing before the first upload also matters: a refusal partway through
	  the loop below would leave objects in the bucket with no row pointing at
	  them, and nothing reclaims those.
	*/
	const resolved = await Promise.all(
		gltfAssets.map(async (asset) => {
			const contentHash = computeAssetHash(asset.data)
			return {
				asset,
				contentHash,
				existingAsset: existingFolderId
					? await findExistingAsset(
							contentHash,
							asset.fileName,
							existingFolderId
						)
					: null
			}
		})
	)

	const incomingBytes = resolved.reduce(
		(total, entry) =>
			entry.existingAsset ? total : total + entry.asset.data.byteLength,
		0
	)

	if (incomingBytes > 0) {
		const organizationId = await getProjectOrganizationId(projectId)
		await assertWithinQuota({
			organizationId,
			limitKey: 'storage_bytes_total',
			adds: incomingBytes,
			measure: async () => {
				const [row] = await db
					.select({ total: sql<null | string>`sum(${assets.fileSize})` })
					.from(assets)
					.innerJoin(folders, eq(folders.id, assets.folderId))
					.innerJoin(projects, eq(projects.id, folders.projectId))
					.where(eq(projects.organizationId, organizationId))
				return Number(row?.total ?? 0)
			},
			message: ({ limit }) =>
				`Storage limit reached for your plan (${Math.round(limit / 1_000_000)} MB). Delete a scene or upgrade for more room.`
		})
	}

	await ensureStorageBucketOnce()
	const storage = getStorageClient()
	const folderId = await ensureAssetFolder(projectId)

	for (const { asset, contentHash, existingAsset } of resolved) {
		const fileName = asset.fileName

		if (existingAsset) {
			// No metadata rewrite here. This row is referenced by something, so it
			// is outside every reclaim scope already, and re-stamping it with this
			// batch's request id would drag it into one.
			results.push({
				assetId: existingAsset.id,
				fileName: existingAsset.name,
				filePath: existingAsset.filePath,
				fileSize: existingAsset.fileSize || asset.data.byteLength,
				mimeType: existingAsset.mimeType || asset.mimeType
			})
			continue
		}

		const assetId = randomUUID()
		/*
		  `name` and `originalFileName` keep the path the asset sat at, which is
		  what the loader matches a glTF's URI against when the scene is read
		  back; only the object key is sanitized. The rule lives in a pure module
		  because this one cannot be imported by a test.
		*/
		const filePath = assetObjectPath(sceneId, assetId, fileName)

		try {
			// Upload first, then persist DB row to avoid dangling records.
			const { error: uploadError } = await storage
				.from(STORAGE_BUCKET)
				.upload(filePath, asset.data, {
					contentType: asset.mimeType,
					upsert: false
				})

			if (uploadError) {
				throw new Error(uploadError.message)
			}

			await db.insert(assets).values({
				id: assetId,
				folderId,
				name: fileName,
				type: asset.type === 'image' ? 'texture' : 'model',
				filePath,
				fileSize: asset.data.byteLength,
				mimeType: asset.mimeType,
				metadata: {
					...asset.metadata,
					sceneId,
					originalFileName: fileName,
					assetType: asset.type,
					contentHash,
					requestId
				},
				ownerId: userId
			})

			results.push({
				assetId,
				fileName,
				filePath,
				fileSize: asset.data.byteLength,
				mimeType: asset.mimeType
			})
		} catch (error) {
			throw new Error(
				`Failed to upload asset ${fileName}: ${getErrorMessage(error)}`,
				error instanceof Error ? { cause: error } : undefined
			)
		}
	}

	return results
}

/** The columns a download needs, for a caller that already selected them. */
export interface DownloadableAssetRow {
	id: string
	filePath: string
	mimeType: string | null
	name: string
}

/**
 * Downloads a single asset payload and returns bytes + metadata for response use.
 */
export class AssetNotFoundError extends Error {
	constructor(assetId: string) {
		super(`Asset not found: ${assetId}`)
		this.name = 'AssetNotFoundError'
	}
}

export async function downloadAsset(assetId: string): Promise<{
	data: Uint8Array
	mimeType: string
	fileName: string
}> {
	const [asset] = await db
		.select()
		.from(assets)
		.where(eq(assets.id, assetId))
		.limit(1)

	if (!asset) {
		throw new AssetNotFoundError(assetId)
	}

	return downloadAssetFromRow(asset)
}

/** `downloadAsset` without the row lookup. */
export async function downloadAssetFromRow(
	asset: DownloadableAssetRow
): Promise<{
	data: Uint8Array
	mimeType: string
	fileName: string
}> {
	await ensureStorageBucketOnce()

	const storage = getStorageClient()

	try {
		const { data, error } = await storage
			.from(STORAGE_BUCKET)
			.download(asset.filePath)

		if (error) {
			throw new Error(error.message)
		}

		return {
			data: new Uint8Array(await data.arrayBuffer()),
			mimeType: asset.mimeType || DEFAULT_MIME_TYPE,
			fileName: asset.name
		}
	} catch (error) {
		throw new Error(
			`Failed to download asset ${asset.id}: ${getErrorMessage(error)}`,
			error instanceof Error ? { cause: error } : undefined
		)
	}
}

/**
 * Best-effort bulk download helper.
 *
 * Failed items are logged and skipped so callers can continue with successful
 * assets instead of failing the full batch.
 */
export async function downloadAssets(
	assetIds: string[]
): Promise<SceneAssetBinaryDataMap> {
	const results: SceneAssetBinaryDataMap = new Map()

	const downloads = assetIds.map(async (assetId) => {
		const assetData = await downloadAsset(assetId)
		return { assetId, assetData }
	})

	const settled = await Promise.allSettled(downloads)
	for (const [index, outcome] of settled.entries()) {
		const assetId = assetIds[index]

		if (outcome.status === 'fulfilled') {
			results.set(outcome.value.assetId, outcome.value.assetData)
			continue
		}

		// Dropped from the results rather than failing the batch, so the caller
		// gets a short list and no indication that it is short.
		reportServerError(outcome.reason, { properties: { assetId } })
	}

	return results
}

/**
 * The asset id a scene's `thumbnail_url` names: the last path segment of
 * `/api/scenes/:sceneId/thumbnail/:assetId`. The URL is the only link a
 * thumbnail is guaranteed to have, so the collectors and the thumbnail route
 * all read it through this one expression.
 */
const thumbnailAssetIdSql = sql<string>`regexp_replace(${scenes.thumbnailUrl}, '^.*/', '')`

/**
 * The asset row for `assetId` when it is the thumbnail `sceneId` currently
 * shows, otherwise undefined.
 *
 * Read from `scenes.thumbnail_url`, not from the asset row. Assets are
 * de-duplicated per project by content hash, so a row's `metadata.sceneId`
 * names only the scene that created it first, and `scene_assets` does not
 * link every thumbnail (see `selectUnreferencedAssetIds`).
 *
 * The URL is client-written and nothing validates it on save, so it alone
 * binds nothing: a member could point their own scene's `thumbnail_url` at any
 * asset id. The folder join below is the guard that the asset sits in the
 * scene's project. A thumbnail the publisher uploads always does: it is linked
 * with the save's other assets, which must all belong to that project.
 */
export async function findSceneThumbnailAsset(
	sceneId: string,
	assetId: string
): Promise<{ updatedAt: Date } | undefined> {
	const [row] = await db
		.select({ updatedAt: assets.updatedAt })
		.from(scenes)
		.innerJoin(assets, eq(sql`${assets.id}::text`, thumbnailAssetIdSql))
		.innerJoin(
			folders,
			and(
				eq(folders.id, assets.folderId),
				eq(folders.projectId, scenes.projectId)
			)
		)
		.where(and(eq(scenes.id, sceneId), eq(thumbnailAssetIdSql, assetId)))
		.limit(1)

	return row
}

/**
 * The asset id of a prepared size of thumbnail `thumbnailAssetId`, found the
 * way the embed policy finds the thumbnail: by its link to the scene's saved
 * settings and its stable name (`scene-thumbnail-sizes.ts`). A save links a
 * size only beside the thumbnail it was made from, so the size counts only
 * while that same thumbnail is linked with it. The links and
 * `scenes.thumbnail_url` are written in separate steps, and without this a
 * thumbnail URL could be answered, and cached for good, with the next
 * thumbnail's size. Undefined for a scene saved before sizes existed.
 */
export async function findSceneThumbnailSizeAssetId(
	sceneId: string,
	thumbnailAssetId: string,
	fileName: string
): Promise<string | undefined> {
	const thumbnailLink = alias(sceneAssets, 'thumbnail_link')
	const [row] = await db
		.select({ id: assets.id })
		.from(sceneSettings)
		.innerJoin(sceneAssets, eq(sceneAssets.sceneSettingsId, sceneSettings.id))
		.innerJoin(assets, eq(assets.id, sceneAssets.assetId))
		.innerJoin(
			thumbnailLink,
			and(
				eq(thumbnailLink.sceneSettingsId, sceneSettings.id),
				eq(thumbnailLink.assetId, thumbnailAssetId)
			)
		)
		.where(and(eq(sceneSettings.sceneId, sceneId), eq(assets.name, fileName)))
		.orderBy(desc(assets.createdAt))
		.limit(1)

	return row?.id
}

/**
 * The blurred placeholder recorded on each of these thumbnails' rows, by
 * asset id, with the project each row is stored in. `scenes.thumbnail_url` is
 * client-written, so the caller checks that project is the scene's, as
 * `findSceneThumbnailAsset` does for the image itself. Read by id, so the
 * primary key serves it.
 */
export async function readThumbnailPlaceholders(
	assetIds: readonly string[]
): Promise<Map<string, { placeholder: string; projectId: string }>> {
	if (assetIds.length === 0) return new Map()

	const rows = await db
		.select({
			id: assets.id,
			projectId: folders.projectId,
			placeholder: sql<
				null | string
			>`${assets.metadata}->>'thumbnailPlaceholder'`
		})
		.from(assets)
		.innerJoin(folders, eq(folders.id, assets.folderId))
		.where(inArray(assets.id, [...assetIds]))

	return new Map(
		rows.flatMap((row) =>
			row.placeholder
				? [[row.id, { placeholder: row.placeholder, projectId: row.projectId }]]
				: []
		)
	)
}

/**
 * Records a scene thumbnail's blurred placeholder on its asset row
 * (`scene-thumbnail-sizes.ts`). Written after the upload rather than with it,
 * because content-hash reuse hands back an existing row without touching its
 * metadata. Only this key changes, so the row's `requestId`, and with it
 * every reclaim scope, stays as it was.
 */
export async function recordThumbnailPlaceholder(
	assetId: string,
	placeholder: string
): Promise<void> {
	await db
		.update(assets)
		.set({
			metadata: sql`(coalesce(${assets.metadata}::jsonb, '{}'::jsonb) || jsonb_build_object('thumbnailPlaceholder', ${placeholder}::text))::json`
		})
		.where(eq(assets.id, assetId))
}

/**
 * Narrows a set of asset ids to the ones nothing points at any more.
 *
 * There are four ways an asset is still in use, and every caller that deletes
 * assets has to respect all of them:
 *
 *  1. `scene_assets` - anything a scene's settings link to.
 *  2. `scene_published` - the live GLB.
 *  3. `scenes.thumbnail_url` - the scene thumbnail.
 *  4. `scene_published_assets` - what the live copy uses beside the GLB.
 *
 * The third is the one that bit us. A thumbnail is referenced by a *URL* rather
 * than a foreign key, so it joins to nothing, and the save-path GC only ever
 * asked `scene_assets`. A save unlinks the thumbnail from the scene's asset set,
 * the GC finds no remaining `scene_assets` row, and deletes the file that
 * `thumbnail_url` still points at - which is why a freshly published scene lost
 * its thumbnail. Some thumbnails are not in `scene_assets` at all, so for those
 * a single GC pass was enough to lose them.
 *
 * Uploads are content-addressed and reused, so an asset is frequently shared;
 * this must run *after* the rows that reference it are gone, and anything still
 * pointing at it belongs to somebody else.
 */
export async function selectUnreferencedAssetIds(
	assetIds: string[]
): Promise<string[]> {
	if (assetIds.length === 0) {
		return []
	}

	const [attached, published, thumbnails, live] = await Promise.all([
		db
			.selectDistinct({ assetId: sceneAssets.assetId })
			.from(sceneAssets)
			.where(inArray(sceneAssets.assetId, assetIds)),
		db
			.selectDistinct({ assetId: scenePublished.assetId })
			.from(scenePublished)
			.where(inArray(scenePublished.assetId, assetIds)),
		db
			.select({ assetId: thumbnailAssetIdSql })
			.from(scenes)
			.where(
				and(
					isNotNull(scenes.thumbnailUrl),
					inArray(thumbnailAssetIdSql, assetIds)
				)
			),
		db
			.selectDistinct({ assetId: scenePublishedAssets.assetId })
			.from(scenePublishedAssets)
			.where(inArray(scenePublishedAssets.assetId, assetIds))
	])

	const referenced = new Set([
		...attached.map((row) => row.assetId),
		...published.map((row) => row.assetId),
		...thumbnails.map((row) => row.assetId),
		...live.map((row) => row.assetId)
	])

	return assetIds.filter((assetId) => !referenced.has(assetId))
}

/**
 * Removes objects from the bucket by path, with no asset row involved.
 *
 * `deleteAssets` cannot serve every caller, because it reads the row to find
 * the path. When a delete cascades - `organizations -> projects -> folders ->
 * assets` is cascading the whole way down - the rows are gone before anything
 * can react, and `file_path` goes with them. After that the objects cannot be
 * located at all, so the paths have to be read before the delete and handed
 * here after it.
 *
 * Chunked because Supabase caps the number of keys per `remove` call. Missing
 * objects are not an error: the point is that the bucket ends up without them.
 */
export async function deleteStorageObjects(filePaths: string[]): Promise<void> {
	if (filePaths.length === 0) return

	await ensureStorageBucketOnce()

	const storage = getStorageClient()
	const CHUNK_SIZE = 100

	for (let i = 0; i < filePaths.length; i += CHUNK_SIZE) {
		const chunk = filePaths.slice(i, i + CHUNK_SIZE)

		try {
			const { error } = await storage.from(STORAGE_BUCKET).remove(chunk)

			if (error && !/not found/i.test(error.message)) {
				throw new Error(error.message)
			}
		} catch (error) {
			reportServerError(error, {
				properties: { objectCount: chunk.length, firstPath: chunk[0] }
			})
		}
	}
}

/**
 * The four ways an asset is still in use, as SQL predicates.
 *
 * `selectUnreferencedAssetIds` and `selectUnreferencedAssetIdsInFolder` answer
 * the same question at different scales, and they share this so the answer
 * cannot drift between them. Splitting the rule is what produced the thumbnail
 * bug described above: a collector that asked only `scene_assets` deleted the
 * file `scenes.thumbnail_url` still pointed at.
 */
function isReferencedSql() {
	return sql`(
		exists (select 1 from ${sceneAssets} where ${sceneAssets.assetId} = ${assets.id})
		or exists (select 1 from ${scenePublished} where ${scenePublished.assetId} = ${assets.id})
		or exists (select 1 from ${scenePublishedAssets} where ${scenePublishedAssets.assetId} = ${assets.id})
		or exists (
			select 1 from ${scenes}
			where ${scenes.thumbnailUrl} is not null
				and ${thumbnailAssetIdSql} = ${assets.id}::text
		)
	)`
}

/**
 * A bounded page of assets in one folder that nothing references.
 *
 * The bound is why the reference test has to be in the query rather than
 * applied to the rows afterwards. Filtering a `limit`ed page of *all* aged rows
 * would stall: the oldest assets in a healthy project belong to its
 * longest-lived scene and are referenced forever, so the same referenced prefix
 * would come back on every call and a newer orphan behind it would never be
 * reached.
 */
export async function selectUnreferencedAssetIdsInFolder(params: {
	folderId: string
	createdBefore: Date
	limit: number
}): Promise<string[]> {
	const rows = await db
		.select({ id: assets.id })
		.from(assets)
		.where(
			and(
				eq(assets.folderId, params.folderId),
				lt(assets.createdAt, params.createdBefore),
				not(isReferencedSql())
			)
		)
		.orderBy(asc(assets.createdAt))
		.limit(params.limit)

	return rows.map((row) => row.id)
}

/**
 * Deletes assets from both storage and database records.
 *
 * Missing assets are treated as non-fatal and logged as warnings.
 */
export async function deleteAssets(assetIds: string[]): Promise<void> {
	await ensureStorageBucketOnce()

	const storage = getStorageClient()

	for (const assetId of assetIds) {
		try {
			const [asset] = await db
				.select()
				.from(assets)
				.where(eq(assets.id, assetId))
				.limit(1)

			if (!asset) {
				console.warn(`Asset not found in database: ${assetId}`)
				continue
			}

			const { error } = await storage
				.from(STORAGE_BUCKET)
				.remove([asset.filePath])

			if (error) {
				// File already gone from storage — still clean up the DB record.
				if (/not found/i.test(error.message)) {
					console.warn(
						`Storage file not found for asset ${assetId}, removing DB record only`
					)
				} else {
					throw new Error(error.message)
				}
			}

			await db.delete(assets).where(eq(assets.id, assetId))
		} catch (error) {
			reportServerError(error, { properties: { assetId } })
		}
	}
}
