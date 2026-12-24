import { index, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core'

import { assets } from './assets'
import { scenePublished } from './scene-published'

/**
 * The files a scene's live copy uses beside its published GLB: the shadow
 * image, the loading thumbnail and its sizes, marker artwork. They outlive the
 * saved scene's own links, which a later save may drop. Only files an embed
 * may fetch belong here (`selectEmbedServableAssets`): the scene page lists no
 * other file of a copy.
 *
 * RLS enabled with no policy, like every internal table.
 */
export const scenePublishedAssets = pgTable(
	'scene_published_assets',
	{
		sceneId: uuid('scene_id')
			.references(() => scenePublished.sceneId, { onDelete: 'cascade' })
			.notNull(),
		assetId: uuid('asset_id')
			.references(() => assets.id, { onDelete: 'cascade' })
			.notNull()
	},
	(table) => [
		primaryKey({ columns: [table.sceneId, table.assetId] }),
		index('scene_published_assets_asset_id_idx').on(table.assetId)
	]
).enableRLS()
