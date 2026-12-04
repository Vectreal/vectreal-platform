/**
 * GET /api/v1/projects/:projectId/allowed-domains  the sites that may show
 *                                                  the project's embeds.
 * PUT /api/v1/projects/:projectId/allowed-domains  replaces them from
 *                                                  `{ "domains": ["…"] }`.
 *                                                  Needs an `Idempotency-Key`.
 *
 * Both need `embed:manage` and answer `{ allowedDomains, restricted }`: the
 * list as stored (exact hosts or a leading wildcard such as
 * `*.myshopify.com`, normalized and without duplicates), and whether the
 * embeds only show there. A PUT also hands the project's restriction back to
 * the list, so a project that lists sites only shows its embeds there and one
 * that lists none shows them anywhere, whatever the dashboard switch said.
 */

import { ApiResponse } from '@shared/utils'
import { setAllowedDomainsInputSchema } from '@vctrl/sdk'

import { agentActorFrom } from '../../../lib/domain/agent/agent-actor-context'
import { agentApiError } from '../../../lib/domain/agent/agent-api-response'
import { recordAgentAudit } from '../../../lib/domain/agent/agent-audit.server'
import { withIdempotency } from '../../../lib/domain/agent/agent-idempotency.server'
import { AGENT_OPERATION_SCOPES } from '../../../lib/domain/agent/agent-operation-scopes'
import { agentGate } from '../../../lib/domain/agent/agent-request.server'
import { resolveAgentProject } from '../../../lib/domain/agent/agent-resource.server'
import {
	isEmbedRestricted,
	parseAllowedDomainPatterns,
	validateAllowedDomainInput
} from '../../../lib/domain/embed/embed-domain-policy'
import {
	getProject,
	updateProject
} from '../../../lib/domain/project/project-repository.server'

import type { Route } from './+types/projects.$projectId.allowed-domains'
import type { AllowedDomains } from '@vctrl/sdk'

const OPERATION = 'project-embed-domains:update'

export const middleware = [
	agentGate({
		GET: AGENT_OPERATION_SCOPES[OPERATION],
		PUT: AGENT_OPERATION_SCOPES[OPERATION]
	})
]

export async function loader({ params, context }: Route.LoaderArgs) {
	const actor = agentActorFrom(context)
	const { projectId } = await resolveAgentProject(
		params.projectId,
		actor,
		OPERATION
	)

	const project = await getProject(projectId, actor.userId)
	if (!project) throw agentApiError(404, 'not_found', 'No such project.')

	return domainsResponse(project)
}

export async function action({ request, params, context }: Route.ActionArgs) {
	const actor = agentActorFrom(context)
	const { projectId } = await resolveAgentProject(
		params.projectId,
		actor,
		OPERATION
	)

	const payload: unknown = await request.json().catch(() => undefined)
	const input = setAllowedDomainsInputSchema.safeParse(payload)
	if (!input.success) {
		throw agentApiError(
			400,
			'invalid_request',
			'Send a JSON body like {"domains": ["example.com", "*.myshopify.com"]}.',
			{ extra: { issues: input.error.issues } }
		)
	}
	// The dashboard's rule, read from the same text the edit page submits.
	const validation = validateAllowedDomainInput(input.data.domains.join('\n'))
	if (!validation.ok) {
		throw agentApiError(400, 'invalid_request', validation.message)
	}
	const { patterns } = validation

	const stored = {
		allowedEmbedDomains: patterns.length > 0 ? patterns.join('\n') : null,
		// What this endpoint has always meant: listing sites is the lock. Null
		// reads the restriction from the list again.
		embedRestricted: null
	}

	return withIdempotency(
		{ grantId: actor.grantId, request, payload: { projectId, patterns } },
		async (tx) => {
			await updateProject(projectId, stored, actor.userId, tx)
			await recordAgentAudit(tx, actor, OPERATION, projectId)
			return domainsResponse(stored)
		}
	)
}

function domainsResponse(project: {
	allowedEmbedDomains: string | null
	embedRestricted: boolean | null
}): Response {
	return ApiResponse.success(
		{
			allowedDomains: parseAllowedDomainPatterns(project.allowedEmbedDomains),
			restricted: isEmbedRestricted(project)
		} satisfies AllowedDomains,
		200,
		{ headers: { 'Cache-Control': 'no-store' } }
	)
}
