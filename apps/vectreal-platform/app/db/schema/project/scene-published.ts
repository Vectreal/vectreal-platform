import { sql } from 'drizzle-orm'
import {
	index,
	json,
	pgPolicy,
	pgTable,
	text,
	timestamp,
	uuid
} from 'drizzle-orm/pg-core'
import { authUid, authenticatedRole } from 'drizzle-orm/supabase'

import { users } from '../core/users'
import { canAccessScene, canManageScene, isUserSelf } from '../rls'
import { assets } from './assets'
import { sceneSettings } from './scene-settings'
import { scenes } from './scenes'

import type { LiveSceneCopy } from '../../../lib/domain/scene/live-scene-copy'

export const scenePublished = pgTable(
	'scene_published',
	{
		sceneId: uuid('scene_id')
			.primaryKey()
			.references(() => scenes.id, { onDelete: 'cascade' }),
		assetId: uuid('asset_id')
			.references(() => assets.id, { onDelete: 'cascade' })
			.notNull(),
		sceneSettingsId: uuid('scene_settings_id').references(
			() => sceneSettings.id,
			{
				onDelete: 'set null'
			}
		),
		/**
		 * What the published GLB was made from, as `describePublishSource` writes
		 * it. Compared with the saved scene's to tell whether publishing again
		 * would ship something different. Null on rows published before it was
		 * recorded, which therefore cannot say.
		 */
		sourceFingerprint: text('source_fingerprint'),
		/**
		 * What visitors see around the GLB. Null when none was taken: the saved
		 * scene is then what they see.
		 */
		liveCopy: json('live_copy').$type<LiveSceneCopy>(),
		/** When what the copy holds last changed for visitors. */
		liveCopyUpdatedAt: timestamp('live_copy_updated_at'),
		publishedAt: timestamp('published_at').defaultNow().notNull(),
		// The work outlives its author's account.
		publishedBy: uuid('published_by').references(() => users.id, {
			onDelete: 'set null'
		})
	},
	(table) => [
		index('scene_published_asset_id_idx').on(table.assetId),
		index('scene_published_scene_settings_id_idx').on(table.sceneSettingsId),
		index('scene_published_published_by_idx').on(table.publishedBy),
		pgPolicy('scene_published_select_project_member', {
			for: 'select',
			to: authenticatedRole,
			using: canAccessScene(table.sceneId)
		}),
		pgPolicy('scene_published_insert_project_member_self_publisher', {
			for: 'insert',
			to: authenticatedRole,
			withCheck: sql`
				${canAccessScene(table.sceneId)}
				and ${isUserSelf(table.publishedBy)}
				and exists (
					select 1
					from assets a
					join folders f on f.id = a.folder_id
					join projects p on p.id = f.project_id
					join scenes s on s.project_id = p.id
					join organization_memberships om on om.organization_id = p.organization_id
					where s.id = ${table.sceneId}
						and a.id = ${table.assetId}
						and om.user_id = ${authUid}
				)
			`
		}),
		pgPolicy('scene_published_update_project_member', {
			for: 'update',
			to: authenticatedRole,
			using: canAccessScene(table.sceneId),
			withCheck: canAccessScene(table.sceneId)
		}),
		pgPolicy('scene_published_delete_project_admin', {
			for: 'delete',
			to: authenticatedRole,
			using: canManageScene(table.sceneId)
		})
	]
).enableRLS()
