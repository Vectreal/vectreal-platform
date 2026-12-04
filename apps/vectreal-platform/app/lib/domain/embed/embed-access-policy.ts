import {
	extractHostFromHeader,
	isAllowedEmbedHost,
	isLocalhostLike,
	normalizeHost,
	parseAllowedDomainPatterns
} from './embed-domain-policy'

/**
 * Decides whether a third-party request may load a published scene.
 *
 * This is the security boundary of the product's headline feature, and it lived
 * inside `preview-api-key-auth.server.ts`, which calls `getDbClient()` at module
 * scope. Importing it from a test therefore opened a database connection and
 * threw `Missing DATABASE_URL`, so the decision had no tests at all while the
 * lookup around it was the only thing standing in the way.
 *
 * Splitting decision from lookup is the same move `embed-asset-policy.ts` made
 * for the asset gate, and for the same reason: the rule can then be tested
 * directly, against hostile input, without Postgres.
 *
 * Deliberately free of Node APIs as well as of the database, so nothing here
 * needs a `.server` suffix. Token hashing stays behind in the server module
 * because it needs `node:crypto`.
 */

export type EmbedAccessFailure =
	| 'missing_token'
	| 'invalid_token'
	| 'not_published'
	| 'rate_limited'
	| 'domain_not_allowed'

/** The row the key lookup returns, or null when no live key matched. */
export type EmbedKeyMatch = {
	apiKeyId: string
	projectId: string
	userId: string
	apiKeyOrganizationId: string
	projectOrganizationId: string
	allowedEmbedDomains: string | null
	lastUsedAt: Date | null
}

/**
 * How stale `lastUsedAt` may get before a request writes it again.
 *
 * The column answers "has this key been picked up", which a minute of
 * imprecision does not change. Writing it on every request did: an embed view
 * makes several authenticated requests, each paying a round trip and a row
 * lock on the same key, and a busy storefront serialized on that row.
 */
export const KEY_USE_RECORD_INTERVAL_MS = 60_000

export function shouldRecordKeyUse(
	lastUsedAt: Date | null,
	now: Date
): boolean {
	if (!lastUsedAt) return true
	return now.getTime() - lastUsedAt.getTime() >= KEY_USE_RECORD_INTERVAL_MS
}

/**
 * The row the keyless lookup returns: the project of a scene that is
 * published, or null when the scene is unknown, unpublished or in another
 * project. Null for all three, so a refusal cannot tell them apart.
 */
export type PublishedEmbedProject = {
	projectId: string
	organizationId: string
	allowedEmbedDomains: string | null
}

export type EmbedAccessDecision =
	| {
			ok: true
			/** The key that authorized the request; null for a keyless embed. */
			apiKeyId: string | null
			projectId: string
			/** The key's owner; null for a keyless embed. */
			userId: string | null
			/**
			 * The organization that owns the project, not the one that owns the
			 * key. They are checked to be the same above, so either would do; this
			 * one is named for the question callers ask of it - whose plan governs
			 * what this embed renders.
			 */
			organizationId: string
	  }
	| { ok: false; error: EmbedAccessFailure }

export type RequestHostContext = {
	host: string | null
	source: 'referer' | 'origin' | 'missing'
}

function parseBearerToken(authorizationHeader: string | null): string | null {
	if (!authorizationHeader) return null
	const [scheme, token] = authorizationHeader.split(' ')
	if (!scheme || !token) return null
	if (scheme.toLowerCase() !== 'bearer') return null

	const trimmed = token.trim()
	return trimmed.length > 0 ? trimmed : null
}

export function getPreviewTokenFromRequest(request: Request): string | null {
	const url = new URL(request.url)
	const queryToken = url.searchParams.get('token')?.trim()
	if (queryToken) return queryToken

	return parseBearerToken(request.headers.get('authorization'))
}

/**
 * Whether the request presents a token at all, which decides whether it is
 * judged as an API key holder or by session.
 *
 * Looser than `getPreviewTokenFromRequest` on purpose: any non-empty
 * `Authorization` header counts, Bearer or not, so a malformed one is refused
 * as a bad key rather than silently falling through to the session.
 */
export function hasPreviewTokenCredential(request: Request): boolean {
	return (
		Boolean(new URL(request.url).searchParams.get('token')?.trim()) ||
		Boolean(request.headers.get('authorization')?.trim())
	)
}

/**
 * Which host the request claims to come from.
 *
 * `Referer` first, `Origin` second, and `missing` when neither survives. Missing
 * is a real case rather than an error: `window.open(url, 'noopener,noreferrer')`
 * strips `Referer`, and so does a `no-referrer` policy on the embedding page.
 */
export function resolveRequestHostContext(
	request: Request
): RequestHostContext {
	const refererHost = extractHostFromHeader(request.headers.get('referer'))
	if (refererHost) {
		return { host: refererHost, source: 'referer' }
	}

	const originHost = extractHostFromHeader(request.headers.get('origin'))
	if (originHost) {
		return { host: originHost, source: 'origin' }
	}

	return { host: null, source: 'missing' }
}

/**
 * The host half of the decision, kept as named conditions because each one is
 * a separate product rule and reviewers need to see them individually.
 *
 * An empty list allows every host, including none at all. It used to refuse
 * every third-party site, which made "no domains" mean "embeds nowhere" and
 * broke every host that drops the `Referer`, Notion first among them.
 * Published scenes now embed anywhere by default, and listing a site is how an
 * owner opts into the restriction, so a project that had a list keeps exactly
 * the rule it had.
 *
 * For a restricted project, the localhost fallback is why a request with no `Referer`
 * succeeds in local development and fails in production, and the
 * internal-host rule is why opening an embed URL from Vectreal itself always
 * works and therefore proves nothing about a customer's list.
 */
export function isEmbedRequestHostAllowed(params: {
	request: Request
	allowedEmbedDomains: string | null
}): boolean {
	/*
	  Restricted is read from what is stored, not from what parses. A stored
	  entry the parser rejects (one written before validation, or by hand)
	  parses to nothing, and reading that as "no list" would open a project
	  the owner had locked. It stays locked, matching nothing, as before.
	*/
	const hasStoredEntry = (params.allowedEmbedDomains ?? '')
		.split(/\r?\n|,/)
		.some((entry) => entry.trim().length > 0)
	if (!hasStoredEntry) return true

	const allowedDomains = parseAllowedDomainPatterns(params.allowedEmbedDomains)

	const { host: requesterHost, source: requesterHostSource } =
		resolveRequestHostContext(params.request)
	const applicationHost = normalizeHost(new URL(params.request.url).hostname)

	const allowByLocalhostFallback =
		requesterHostSource === 'missing' && isLocalhostLike(applicationHost)

	const allowByInternalHost =
		requesterHost !== null && requesterHost === applicationHost

	const allowByAllowedDomain =
		requesterHost !== null && isAllowedEmbedHost(requesterHost, allowedDomains)

	return allowByLocalhostFallback || allowByInternalHost || allowByAllowedDomain
}

/**
 * The whole decision, given a request and whatever the key lookup found.
 *
 * A key that resolves to a different organization than the project reports
 * `invalid_token`, not a distinct code. Any separate answer would confirm that
 * the token is real and only mismatched, which is an oracle a caller can walk.
 */
export function decideEmbedAccess(params: {
	request: Request
	token: string | null
	match: EmbedKeyMatch | null
}): EmbedAccessDecision {
	if (!params.token) {
		return { ok: false, error: 'missing_token' }
	}

	const match = params.match
	if (!match) {
		return { ok: false, error: 'invalid_token' }
	}

	if (match.apiKeyOrganizationId !== match.projectOrganizationId) {
		return { ok: false, error: 'invalid_token' }
	}

	if (
		!isEmbedRequestHostAllowed({
			request: params.request,
			allowedEmbedDomains: match.allowedEmbedDomains
		})
	) {
		return { ok: false, error: 'domain_not_allowed' }
	}

	return {
		ok: true,
		apiKeyId: match.apiKeyId,
		projectId: match.projectId,
		userId: match.userId,
		organizationId: match.projectOrganizationId
	}
}

/**
 * The decision for an embed that carries no key: any published scene, on any
 * site unless its project is restricted.
 *
 * The lookup has already required the scene to be published, so a domain
 * refusal here is reached only for a scene anyone holding its URL could see
 * on an unrestricted site, and it names nothing but the requesting page's own
 * host. Unknown, unpublished and mismatched scenes all arrive as `null` and
 * share one answer.
 */
export function decidePublicEmbedAccess(params: {
	request: Request
	project: PublishedEmbedProject | null
}): EmbedAccessDecision {
	const project = params.project
	if (!project) {
		return { ok: false, error: 'not_published' }
	}

	if (
		!isEmbedRequestHostAllowed({
			request: params.request,
			allowedEmbedDomains: project.allowedEmbedDomains
		})
	) {
		return { ok: false, error: 'domain_not_allowed' }
	}

	return {
		ok: true,
		apiKeyId: null,
		projectId: project.projectId,
		userId: null,
		organizationId: project.organizationId
	}
}
