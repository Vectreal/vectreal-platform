import { and, eq } from 'drizzle-orm'

import { getDbClient } from '../../../db/client'
import { projects } from '../../../db/schema/project/projects'
import { scenePublished } from '../../../db/schema/project/scene-published'
import { scenes } from '../../../db/schema/project/scenes'
import { isEmbedRestricted } from './embed-domain-policy'

const db = getDbClient()

/**
 * The name of a published scene an oEmbed consumer may show, or null.
 *
 * Null for an unknown scene, an unpublished one, one in another project, and
 * one whose project only shows its embeds on its own sites: a consumer such
 * as Notion or Slack is none of those sites, and Iframely renders the frame
 * on its own host, so the embed would be refused there anyway. One answer for
 * all four, so the endpoint tells nobody which ids exist.
 */
export async function findOEmbedSceneTitle(
	projectId: string,
	sceneId: string
): Promise<string | null> {
	const [row] = await db
		.select({
			name: scenes.name,
			allowedEmbedDomains: projects.allowedEmbedDomains,
			embedRestricted: projects.embedRestricted
		})
		.from(scenes)
		.innerJoin(scenePublished, eq(scenePublished.sceneId, scenes.id))
		.innerJoin(projects, eq(projects.id, scenes.projectId))
		.where(
			and(
				eq(scenes.id, sceneId),
				eq(scenes.projectId, projectId),
				eq(scenes.status, 'published')
			)
		)
		.limit(1)

	if (!row || isEmbedRestricted(row)) return null
	return row.name
}
