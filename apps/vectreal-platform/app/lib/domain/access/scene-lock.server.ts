import { eq } from 'drizzle-orm'

import { scenes } from '../../../db/schema/project/scenes'

import type { DbTransaction } from '../../../db/client'
import type { SceneAccess } from './resource-access.server'

/**
 * The scene is no longer where it was when access to it was checked. Asking
 * again checks it where it is now.
 */
export class SceneChangedError extends Error {
	constructor() {
		super('The scene changed while this was running. Try again.')
		this.name = 'SceneChangedError'
	}
}

/**
 * Holds the scene's row until `tx` ends and answers it, or null for a scene
 * still to be created. Every change to a scene that takes a `SceneAccess` calls
 * it first in its transaction. Storing a file does not: the file belongs to a
 * project, and the save that links it calls this.
 *
 * Access was checked before this transaction, against the project the scene
 * was in then. A scene that has moved, gone or appeared since is one nobody
 * checked, so the write stops here.
 */
export async function lockScene(
	tx: DbTransaction,
	scene: SceneAccess
): Promise<typeof scenes.$inferSelect | null> {
	const [stored] = await tx
		.select()
		.from(scenes)
		.where(eq(scenes.id, scene.sceneId))
		.for('no key update')

	if ((stored?.projectId ?? null) !== scene.storedProjectId) {
		throw new SceneChangedError()
	}
	return stored ?? null
}
