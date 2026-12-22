import {
	AnimationSettings,
	BoundsProps,
	CameraProps,
	ControlsProps,
	EnvironmentProps,
	LightingSettings,
	MaterialOverride,
	NormalizationOptions,
	ScenePresentationSettings,
	SceneSettings,
	ShadowsProps
} from '@vctrl/core'
import { sql } from 'drizzle-orm'
import {
	index,
	pgPolicy,
	json,
	pgTable,
	timestamp,
	uuid
} from 'drizzle-orm/pg-core'
import { authenticatedRole } from 'drizzle-orm/supabase'

import { users } from '../core/users'
import { canAccessScene, canManageScene, isUserSelf } from '../rls'
import { scenes } from './scenes'

import type { SavedStudioFinish } from '../../../lib/domain/scene/studio-finish'

export const sceneSettings = pgTable(
	'scene_settings',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		sceneId: uuid('scene_id')
			.references(() => scenes.id, { onDelete: 'cascade' })
			.notNull()
			.unique(),

		// Scene configuration data from publisher store
		bounds: json('bounds').$type<BoundsProps>(), // boundsAtom data
		camera: json('camera').$type<CameraProps>(), // cameraAtom data
		controls: json('controls').$type<ControlsProps>(), // controlsAtom data
		environment: json('environment').$type<EnvironmentProps>(), // environmentAtom data
		lighting: json('lighting').$type<LightingSettings>(), // supersedes environment and shadows
		interactions: json('interactions').$type<SceneSettings['interactions']>(), // interactionsAtom data
		shadows: json('shadows').$type<ShadowsProps>(), // shadowsAtom data
		normalization: json('normalization').$type<NormalizationOptions>(), // normalizationAtom data
		presentation: json('presentation').$type<ScenePresentationSettings>(), // presentationAtom data
		materials: json('materials').$type<MaterialOverride[]>(), // materialsAtom data
		animation: json('animation').$type<AnimationSettings>(), // animationAtom data
		// The saved studio finish's fingerprint and reports; its file is the
		// `studio-finish` scene asset. Not a setting: no embed reads it.
		studioFinish: json('studio_finish').$type<SavedStudioFinish>(),

		// Audit fields
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at').defaultNow().notNull(),
		// The work outlives its author's account.
		createdBy: uuid('created_by').references(() => users.id, {
			onDelete: 'set null'
		})
	},
	(table) => [
		index('scene_settings_created_by_idx').on(table.createdBy),
		pgPolicy('scene_settings_select_project_member', {
			for: 'select',
			to: authenticatedRole,
			using: canAccessScene(table.sceneId)
		}),
		pgPolicy('scene_settings_insert_project_member_self_creator', {
			for: 'insert',
			to: authenticatedRole,
			withCheck: sql`${canAccessScene(table.sceneId)} and ${isUserSelf(table.createdBy)}`
		}),
		pgPolicy('scene_settings_update_project_member', {
			for: 'update',
			to: authenticatedRole,
			using: canAccessScene(table.sceneId),
			withCheck: canAccessScene(table.sceneId)
		}),
		pgPolicy('scene_settings_delete_project_admin', {
			for: 'delete',
			to: authenticatedRole,
			using: canManageScene(table.sceneId)
		})
	]
).enableRLS()
