import { and, eq, sql } from 'drizzle-orm'

import { getDbClient } from '../../../db/client'
import { projects } from '../../../db/schema/project/projects'
import { scenePublished } from '../../../db/schema/project/scene-published'
import { scenes } from '../../../db/schema/project/scenes'
import { isEmbedRestricted } from './embed-domain-policy'

const db = getDbClient()

export type OEmbedScene =
	| { found: true; title: string }
	/**
	 * `unknown` matches no published scene in that project (unknown,
	 * unpublished or in another project); `restricted` is a published scene
	 * whose project only shows its embeds on its own sites. The endpoint
	 * answers both with the same 404, so it tells nobody which ids exist; the
	 * difference is only for its limiter.
	 */
	| { found: false; reason: 'unknown' | 'restricted' }

/**
 * A published scene an oEmbed consumer may show.
 *
 * Refused when its project only shows its embeds on its own sites: a
 * consumer such as Notion or Slack is none of those sites, and Iframely
 * renders the frame on its own host, so the embed would be refused there
 * anyway.
 */
export async function findOEmbedScene(
	projectId: string,
	sceneId: string
): Promise<OEmbedScene> {
	const [row] = await db
		.select({
			// The name visitors get: a live scene's until its next publish.
			name: sql<string>`coalesce(${scenePublished.liveCopy} ->> 'name', ${scenes.name})`,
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

	if (!row) return { found: false, reason: 'unknown' }
	if (isEmbedRestricted(row)) return { found: false, reason: 'restricted' }
	return { found: true, title: row.name }
}
