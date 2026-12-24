import { createHash } from 'node:crypto'

import { and, eq, gt, isNull, or, sql } from 'drizzle-orm'

import { UUID_REGEX } from '../../../constants/utility-constants'
import { getDbClient } from '../../../db/client'
import { apiKeyProjects } from '../../../db/schema/auth/api-key-projects'
import { apiKeys } from '../../../db/schema/auth/api-keys'
import { projects } from '../../../db/schema/project/projects'
import { scenePublished } from '../../../db/schema/project/scene-published'
import { scenes } from '../../../db/schema/project/scenes'
import {
	checkRateLimit,
	recordRateLimitAttempt
} from '../../http/rate-limit.server'
import {
	decideEmbedAccess,
	decidePublicEmbedAccess,
	getPreviewTokenFromRequest,
	hasPreviewTokenCredential,
	shouldRecordKeyUse,
	type EmbedAccessDecision,
	type EmbedKeyMatch,
	type PublishedEmbedProject
} from '../embed/embed-access-policy'

/**
 * Lookup and rate limiting for embed access, with or without a key. The
 * decisions live in `embed/embed-access-policy.ts`, which has no database
 * import and is therefore testable; this module exists to feed them a row and
 * to record the outcome.
 */

const db = getDbClient()

/*
  Failures only, and 60 in a minute, shared by keyed and keyless requests.

  A storefront page with several embeds makes many legitimate successful
  requests, so counting every request against one per-IP limit would break the
  page it is meant to protect. Counting refusals is what actually distinguishes
  a visitor from something probing tokens.
*/
const EMBED_RATE_LIMIT = {
	bucket: 'embed-auth',
	maxRequests: 60,
	windowMs: 60_000
} as const

/** Stays here rather than in the policy module: it needs `node:crypto`. */
export function hashApiToken(token: string): string {
	return createHash('sha256').update(token).digest('hex')
}

export type PreviewApiKeyValidationResult = EmbedAccessDecision

/**
 * A published scene with this id. The project in an embed's address is where
 * the scene was when the code was copied; where it is now, and so whose keys
 * and sites count, is only on its row.
 */
const isPublishedScene = (sceneId: string) =>
	and(eq(scenes.id, sceneId), eq(scenes.status, 'published'))

/**
 * The one live key matching the hash for the project the scene is in, or null.
 * A scene that is not published is judged by the project its address names, so
 * the answer does not tell a draft that moved from one that does not exist.
 *
 * Revoked, deactivated and expired keys are excluded in SQL rather than after
 * the fact, so a caller cannot forget the check.
 */
async function findLiveKeyForScene(
	hashedToken: string,
	addressed: { projectId: string; sceneId: string },
	now: Date
): Promise<EmbedKeyMatch | null> {
	const currentProject = db
		.select({ projectId: scenes.projectId })
		.from(scenes)
		.innerJoin(scenePublished, eq(scenePublished.sceneId, scenes.id))
		.where(isPublishedScene(addressed.sceneId))
	const matches = await db
		.select({
			apiKeyId: apiKeys.id,
			projectId: apiKeyProjects.projectId,
			userId: apiKeys.userId,
			apiKeyOrganizationId: apiKeys.organizationId,
			projectOrganizationId: projects.organizationId,
			allowedEmbedDomains: projects.allowedEmbedDomains,
			embedRestricted: projects.embedRestricted,
			lastUsedAt: apiKeys.lastUsedAt
		})
		.from(apiKeys)
		.innerJoin(apiKeyProjects, eq(apiKeyProjects.apiKeyId, apiKeys.id))
		.innerJoin(projects, eq(projects.id, apiKeyProjects.projectId))
		.where(
			and(
				eq(apiKeys.hashedKey, hashedToken),
				sql`${apiKeyProjects.projectId} = coalesce((${currentProject}), ${addressed.projectId}::uuid)`,
				eq(apiKeys.active, true),
				isNull(apiKeys.revokedAt),
				or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now))
			)
		)
		.limit(1)

	return matches[0] ?? null
}

export async function validatePreviewApiKey(params: {
	request: Request
	projectId: string
	sceneId: string
}): Promise<PreviewApiKeyValidationResult> {
	const { request, projectId, sceneId } = params

	if (checkRateLimit(request, EMBED_RATE_LIMIT).limited) {
		return { ok: false, error: 'rate_limited' }
	}

	const token = getPreviewTokenFromRequest(request)
	const now = new Date()
	const hashedToken = token ? hashApiToken(token) : null

	// No token means no lookup: an absent token can match no key, and querying
	// for one would let an unauthenticated caller drive database load. A
	// malformed id can match no key either, and Postgres rejects it
	// outright rather than returning no rows, which surfaced as a 500.
	const match =
		hashedToken && UUID_REGEX.test(projectId) && UUID_REGEX.test(sceneId)
			? await findLiveKeyForScene(hashedToken, { projectId, sceneId }, now)
			: null

	const decision = decideEmbedAccess({ request, token, match })

	if (!decision.ok) {
		recordRateLimitAttempt(request, EMBED_RATE_LIMIT)
		return decision
	}

	/*
	  Written only while the secret this request authenticated with is still the
	  one on the row.

	  `now` is captured before the lookup, so a slow request can reach this write
	  long after a rotation has cleared `lastUsedAt` and a newer request has set
	  it. Keyed on the id alone, that stale write lands and drags the column back
	  behind `rotatedAt`, which is exactly the comparison the dashboard uses to
	  say "Unused since rotating". The indicator would then report a key nobody
	  had updated as one nobody had updated - by accident, for a key that was
	  fine.
	*/
	// A decision can only be `ok` when a row matched, which can only happen when
	// a token was present and hashed. The guard is here to say that in types
	// rather than to handle a reachable case.
	if (match && hashedToken && shouldRecordKeyUse(match.lastUsedAt, now)) {
		await db
			.update(apiKeys)
			.set({ lastUsedAt: now })
			.where(
				and(eq(apiKeys.id, match.apiKeyId), eq(apiKeys.hashedKey, hashedToken))
			)
	}

	return decision
}

/**
 * The project a published scene is in, or null.
 *
 * None for an unknown scene and an unpublished one alike, so the keyless path
 * cannot be walked to learn which ids exist.
 */
async function findPublishedEmbedProject(
	sceneId: string
): Promise<PublishedEmbedProject | null> {
	const rows = await db
		.select({
			projectId: projects.id,
			organizationId: projects.organizationId,
			allowedEmbedDomains: projects.allowedEmbedDomains,
			embedRestricted: projects.embedRestricted
		})
		.from(scenes)
		.innerJoin(scenePublished, eq(scenePublished.sceneId, scenes.id))
		.innerJoin(projects, eq(projects.id, scenes.projectId))
		.where(isPublishedScene(sceneId))
		.limit(1)

	return rows[0] ?? null
}

/**
 * Access for an embed that carries no key: a published scene, on any site
 * unless its project lists the sites it may show on.
 */
export async function validatePublicEmbedAccess(params: {
	request: Request
	projectId: string
	sceneId: string
}): Promise<EmbedAccessDecision> {
	const { request, projectId, sceneId } = params

	if (checkRateLimit(request, EMBED_RATE_LIMIT).limited) {
		return { ok: false, error: 'rate_limited' }
	}

	// A malformed id names no scene, and Postgres rejects it outright rather
	// than matching nothing, so it never reaches the query.
	const project =
		UUID_REGEX.test(projectId) && UUID_REGEX.test(sceneId)
			? await findPublishedEmbedProject(sceneId)
			: null

	const decision = decidePublicEmbedAccess({ request, project })
	if (!decision.ok) {
		recordRateLimitAttempt(request, EMBED_RATE_LIMIT)
	}
	return decision
}

/**
 * Who may load a scene from outside Vectreal: a key holder, judged by the key
 * as before, or anyone, for a published scene.
 *
 * A request that presents a key is held to it. A revoked, expired or unknown
 * key is refused rather than falling through to the keyless path, so revoking
 * a key still takes down every embed code that carries it.
 *
 * `projectId` is the one the address names. The decision carries the one the
 * scene is in, and everything read for the request goes by that.
 */
export function authorizeEmbedAccess(params: {
	request: Request
	projectId: string
	sceneId: string
}): Promise<EmbedAccessDecision> {
	return hasPreviewTokenCredential(params.request)
		? validatePreviewApiKey(params)
		: validatePublicEmbedAccess(params)
}
