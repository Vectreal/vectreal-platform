import { UUID_REGEX } from '../../../../constants/utility-constants'
import { ProjectAccess, SceneAccess } from '../../access/resource-access.server'
import {
	getOrCreateDefaultProject,
	userExists
} from '../../user/user-repository.server'
import {
	SceneSaveRefusedError,
	sceneSettingsService
} from './scene-settings-service.server'

import type { SceneSettingsRequest } from '../../../../types/api'
import type { SceneSaveAccess } from '../../access/resource-access.server'

export function assertParsed<T>(value: T, message: string): asserts value is T {
	if (!value) {
		throw new Error(message)
	}
}

/**
 * The scene a save or an upload writes to, and the project it ends up in.
 *
 * - A stored scene stays where it is, or moves to `targetProjectId`.
 * - A scene id without a row is a first save under way: `prepare-scene-upload`
 *   mints the id and nothing writes the row until the commit. It goes to
 *   `targetProjectId`, else `projectId`.
 * - No scene id starts a scene in `targetProjectId`, else in the person's own
 *   default project. `projectId` alone is not a destination there.
 *
 * Null when the scene or the project it names is not there for this person.
 */
export async function resolveSaveAccess(
	request: Pick<
		SceneSettingsRequest,
		'sceneId' | 'projectId' | 'targetProjectId'
	>,
	userId: string
): Promise<SceneSaveAccess | null> {
	// The publisher answers this message with a way to sign in again.
	if (!(await userExists(userId))) {
		throw new Error(
			'User not found in local database. Please sign out and sign back in.'
		)
	}

	const sceneId = request.sceneId?.trim()
	if (sceneId && !UUID_REGEX.test(sceneId)) return null

	const destination = (projectId: string) =>
		ProjectAccess.resolve(projectId, { userId, operation: 'scene:create' })

	if (!sceneId) {
		const projectId =
			request.targetProjectId ?? (await getOrCreateDefaultProject(userId))?.id
		if (!projectId) {
			throw new SceneSaveRefusedError('Choose a project for this scene.')
		}
		const project = await destination(projectId)
		return project && SceneAccess.startIn(project)
	}

	// Asked before the lookup, so a row that appears in between is found by it.
	const isStored = await sceneSettingsService.getProjectIdFromScene(sceneId)
	const scene = await SceneAccess.resolve(sceneId, {
		userId,
		operation: 'scene:update'
	})
	if (scene) {
		if (!request.targetProjectId) return scene
		const project = await destination(request.targetProjectId)
		return project && scene.moveTo(project)
	}

	if (isStored) return null

	const projectId = request.targetProjectId ?? request.projectId
	const project = projectId ? await destination(projectId) : null
	return project && SceneAccess.startIn(project, sceneId)
}
