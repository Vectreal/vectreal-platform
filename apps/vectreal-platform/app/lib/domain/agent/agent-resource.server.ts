import { ProjectAccess, SceneAccess } from '../access/resource-access.server'
import { SceneChangedError } from '../access/scene-lock.server'
import {
	DashboardPermissionError,
	type DashboardOperation
} from '../dashboard/dashboard-operations'
import { agentApiError } from './agent-api-response'

import type { AgentActor } from './agent-actor.server'

/**
 * The project an agent names, and what the user may do there.
 *
 * A malformed id, a project the user cannot see and one outside the grant's
 * organization all answer the same 404, so ids cannot be probed. Only then
 * does the role check answer 403.
 */
export async function resolveAgentProject<Op extends DashboardOperation>(
	projectId: string | undefined,
	actor: AgentActor,
	operation: Op
): Promise<ProjectAccess<Op>> {
	const access = await refusingLowRole(() =>
		ProjectAccess.resolve(projectId ?? '', {
			userId: actor.userId,
			organizationId: actor.organizationId,
			operation
		})
	)
	if (!access) throw agentApiError(404, 'not_found', 'No such project.')
	return access
}

/** The scene an agent names, under the same 404 and 403 rule. */
export async function resolveAgentScene<Op extends DashboardOperation>(
	sceneId: string | undefined,
	actor: AgentActor,
	operation: Op
): Promise<SceneAccess<Op>> {
	const access = await refusingLowRole(() =>
		SceneAccess.resolve(sceneId ?? '', {
			userId: actor.userId,
			organizationId: actor.organizationId,
			operation
		})
	)
	if (!access) throw agentApiError(404, 'not_found', 'No such scene.')
	return access
}

async function refusingLowRole<T>(resolve: () => Promise<T>): Promise<T> {
	try {
		return await resolve()
	} catch (error) {
		if (!(error instanceof DashboardPermissionError)) throw error
		throw agentApiError(403, 'insufficient_role', error.message)
	}
}

/**
 * Runs a change to a scene, and answers 409 when the scene moved or went
 * between the access check and the write. The rolled back change frees its
 * Idempotency-Key, so a retry with the same key checks the scene again.
 */
export async function changingScene<T>(change: () => Promise<T>): Promise<T> {
	try {
		return await change()
	} catch (error) {
		if (!(error instanceof SceneChangedError)) throw error
		throw agentApiError(
			409,
			'scene_busy',
			'The scene changed while this was running. Retry with the same Idempotency-Key.',
			{ headers: { 'Retry-After': '1' } }
		)
	}
}
