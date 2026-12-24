import { and, asc, eq, inArray, notInArray } from 'drizzle-orm'
import { union } from 'drizzle-orm/pg-core'

import { assets } from '../../../db/schema/project/assets'
import { folders } from '../../../db/schema/project/folders'
import { projects } from '../../../db/schema/project/projects'
import { sceneAssets } from '../../../db/schema/project/scene-assets'
import { scenePublished } from '../../../db/schema/project/scene-published'
import { scenePublishedAssets } from '../../../db/schema/project/scene-published-assets'
import { sceneSettings } from '../../../db/schema/project/scene-settings'
import { scenes } from '../../../db/schema/project/scenes'
import { ensureAssetFolder } from '../asset/asset-storage.server'

import type { DbTransaction } from '../../../db/client'

/**
 * Call right before deleting projects, in the same transaction. Returns the
 * storage paths of the files that go with them. Pass those to
 * `deleteStorageObjects` once the transaction has committed, never inside it:
 * a rollback brings the rows back, not the files.
 *
 * Files belong to a project, and the cascade takes them with it. A scene that
 * moved away still uses some of them: what it shows visitors stays in the
 * project it was published in until it is published again. Those files change
 * to the project the scene is in now. They could not go with the scene when it
 * moved, because scenes of one project share files.
 */
export async function releaseProjectFiles(
	tx: DbTransaction,
	projectIds: readonly string[]
): Promise<string[]> {
	if (projectIds.length === 0) return []
	const ending = [...projectIds]

	/*
	  The locks wait for an upload that is just being recorded and stop the next
	  one: projects before folders, because a new folder needs its project and a
	  new file its folder. Then the scenes, which waits for one that is on its
	  way out, so it is found below where it arrived.
	*/
	await tx
		.select({ id: projects.id })
		.from(projects)
		.where(inArray(projects.id, ending))
		.orderBy(asc(projects.id))
		.for('update')
	await tx
		.select({ id: folders.id })
		.from(folders)
		.where(inArray(folders.projectId, ending))
		.for('update')
	await tx
		.select({ id: scenes.id })
		.from(scenes)
		.where(inArray(scenes.projectId, ending))
		.for('update')

	// Held where they are, so the project a file goes to is not deleted first.
	// Read again after it: one of them may just have gone.
	const using = await findFilesInUseElsewhere(tx, ending)
	await tx
		.select({ id: scenes.id })
		.from(scenes)
		.where(
			inArray(
				scenes.id,
				using.map(({ sceneId }) => sceneId)
			)
		)
		.orderBy(asc(scenes.id))
		.for('no key update')

	// Scenes in two projects can share a file. Either keeps it for both.
	const newHomes = new Map(
		(await findFilesInUseElsewhere(tx, ending)).map(
			({ assetId, projectId }) => [assetId, projectId]
		)
	)
	for (const projectId of new Set(newHomes.values())) {
		const moving = [...newHomes.keys()].filter(
			(assetId) => newHomes.get(assetId) === projectId
		)
		await tx
			.update(assets)
			.set({ folderId: await ensureAssetFolder(projectId, tx) })
			.where(inArray(assets.id, moving))
	}

	const files = await tx
		.select({ filePath: assets.filePath })
		.from(assets)
		.innerJoin(folders, eq(folders.id, assets.folderId))
		.where(inArray(folders.projectId, ending))
	return files.map(({ filePath }) => filePath)
}

/**
 * The files of these projects that a scene outside them links, publishes or
 * keeps in its live copy, once for each such scene, with the project it is in.
 *
 * Not what only `scenes.thumbnail_url` names: a thumbnail is served from the
 * scene's own project alone (`findSceneThumbnailAsset`), and a save links it.
 */
async function findFilesInUseElsewhere(
	tx: DbTransaction,
	projectIds: string[]
): Promise<{ assetId: string; sceneId: string; projectId: string }[]> {
	const file = {
		assetId: assets.id,
		sceneId: scenes.id,
		projectId: scenes.projectId
	}
	const usedElsewhere = and(
		inArray(folders.projectId, projectIds),
		notInArray(scenes.projectId, projectIds)
	)

	return union(
		tx
			.select(file)
			.from(scenePublished)
			.innerJoin(assets, eq(assets.id, scenePublished.assetId))
			.innerJoin(folders, eq(folders.id, assets.folderId))
			.innerJoin(scenes, eq(scenes.id, scenePublished.sceneId))
			.where(usedElsewhere),
		tx
			.select(file)
			.from(scenePublishedAssets)
			.innerJoin(assets, eq(assets.id, scenePublishedAssets.assetId))
			.innerJoin(folders, eq(folders.id, assets.folderId))
			.innerJoin(scenes, eq(scenes.id, scenePublishedAssets.sceneId))
			.where(usedElsewhere),
		tx
			.select(file)
			.from(sceneAssets)
			.innerJoin(assets, eq(assets.id, sceneAssets.assetId))
			.innerJoin(folders, eq(folders.id, assets.folderId))
			.innerJoin(
				sceneSettings,
				eq(sceneSettings.id, sceneAssets.sceneSettingsId)
			)
			.innerJoin(scenes, eq(scenes.id, sceneSettings.sceneId))
			.where(usedElsewhere)
	)
}
