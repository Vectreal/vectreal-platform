import { ApiResponse } from '@shared/utils'

import { UUID_REGEX } from '../../../constants/utility-constants'
import { getAuthUser } from '../../http/auth.server'
import { withNoStore } from '../../http/response-headers.server'
import { canPerformDashboardOperation } from '../dashboard/dashboard-operations'
import { resolveSceneMembership } from '../dashboard/dashboard-permissions.server'
import { hasPreviewTokenCredential } from '../embed/embed-access-policy'
import {
	validatePreviewApiKey,
	validatePublicEmbedAccess
} from './preview-api-key-auth.server'

import type { EmbedAccessDecision } from '../embed/embed-access-policy'

/** A refused embed decision, as this endpoint's `no-store` response. */
function refusalResponse(
	decision: Extract<EmbedAccessDecision, { ok: false }>
) {
	if (decision.error === 'rate_limited') {
		return withNoStore(ApiResponse.error('Too many requests', 429))
	}
	if (decision.error === 'domain_not_allowed') {
		return withNoStore(ApiResponse.forbidden('Forbidden'))
	}
	return withNoStore(ApiResponse.notFound('Scene not found'))
}

/**
 * Who is asking for a scene preview, and the project the scene is in: an API
 * key holder for that project, a signed-in user who can open the scene where
 * its address says it is, or anyone, for a published scene. Anything
 * else is a `no-store` refusal, and a caller with no right to the scene is
 * told it does not exist rather than that it is forbidden, so the endpoint
 * cannot be used to probe for ids. A malformed project id names no project,
 * so it is told the same.
 *
 * A key holder is held to the key: a revoked or unknown one is refused rather
 * than read as a keyless request. A signed-in user who is not a member, or
 * whose address names a project the scene has left, falls through to the
 * keyless rule and sees what a visitor sees, unless the caller
 * serves nothing a keyless request may have (`keyless: false`), when they are
 * told the scene does not exist without a lookup.
 */
export async function authorizePreviewRequest(
	request: Request,
	projectId: string,
	sceneId: string,
	{ keyless = true }: { keyless?: boolean } = {}
) {
	// Checked before every mode: the lookups below compare it to a uuid column, which Postgres rejects rather than matching nothing.
	if (!UUID_REGEX.test(projectId)) {
		return withNoStore(ApiResponse.notFound('Scene not found'))
	}

	if (hasPreviewTokenCredential(request)) {
		const validation = await validatePreviewApiKey({
			request,
			projectId,
			sceneId
		})
		if (!validation.ok) return refusalResponse(validation)

		return {
			mode: 'apiKey' as const,
			userId: null,
			projectId: validation.projectId
		}
	}

	const sessionAuth = await getAuthUser(request)
	if (!(sessionAuth instanceof Response)) {
		const userId = sessionAuth.user.id
		const membership = await resolveSceneMembership(sceneId, userId)
		if (
			membership?.projectId === projectId &&
			canPerformDashboardOperation('scene:read', membership)
		) {
			return { mode: 'session' as const, userId, projectId }
		}
	}

	if (!keyless) {
		return withNoStore(ApiResponse.notFound('Scene not found'))
	}

	const validation = await validatePublicEmbedAccess({
		request,
		projectId,
		sceneId
	})
	if (!validation.ok) return refusalResponse(validation)

	return {
		mode: 'public' as const,
		userId: null,
		projectId: validation.projectId
	}
}
