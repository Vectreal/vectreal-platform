/**
 * The access a service under test takes, resolved the way the routes resolve
 * it. Imported lazily: these modules open the database at module scope.
 */

import type { SceneAccess } from '../../app/lib/domain/access/resource-access.server'
import type { DashboardOperation } from '../../app/lib/domain/dashboard/dashboard-operations'
import type { SceneSettingsRequest } from '../../app/types/api'

export async function sceneAccess<Op extends DashboardOperation>(
	sceneId: string,
	userId: string,
	operation: Op
): Promise<SceneAccess<Op>> {
	const { SceneAccess } =
		await import('../../app/lib/domain/access/resource-access.server')
	const scene = await SceneAccess.resolve(sceneId, { userId, operation })
	if (!scene) throw new Error(`${userId} has no access to scene ${sceneId}`)
	return scene
}

export async function saveAccess(
	request: Pick<
		SceneSettingsRequest,
		'sceneId' | 'projectId' | 'targetProjectId'
	>,
	userId: string
) {
	const { resolveSaveAccess } =
		await import('../../app/lib/domain/scene/server/scene-operation-context.server')
	const scene = await resolveSaveAccess(request, userId)
	if (!scene) throw new Error(`${userId} cannot save there`)
	return scene
}
