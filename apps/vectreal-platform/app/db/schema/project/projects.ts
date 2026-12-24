import { sql } from 'drizzle-orm'
import {
	boolean,
	index,
	pgEnum,
	pgPolicy,
	pgTable,
	text,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core'
import { authenticatedRole } from 'drizzle-orm/supabase'

import { PROJECT_VISIBILITIES } from '../../../lib/domain/project/project-visibility'
import { organizations } from '../core/organizations'
import { users } from '../core/users'
import { canAccessProject, canManageProject, isOrganizationAdmin } from '../rls'

/**
 * Who opens a project besides owners, admins and the people added to it:
 * every member of the organization, or nobody.
 */
export const projectAccessEnum = pgEnum('project_access', PROJECT_VISIBILITIES)

export const projects = pgTable(
	'projects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		organizationId: uuid('organization_id')
			.notNull()
			.references(() => organizations.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		access: projectAccessEnum('access').notNull().default('organization'),
		/*
		  Who may rename it and choose its people beside owners and admins, for
		  as long as they are a member. Empty for projects from before this
		  column, and for good once that person was taken off the project.
		*/
		createdBy: uuid('created_by').references(() => users.id, {
			onDelete: 'set null'
		}),
		/*
		  Unread: nothing looks a project up by slug, and the app no longer
		  writes one. The database fills a unique value instead, so the release
		  before this one, which still reads it as a required string, keeps
		  working through a deploy. Dropped once no deployed release reads it.
		*/
		slug: text('slug')
			.notNull()
			.unique()
			.default(sql`gen_random_uuid()::text`),
		allowedEmbedDomains: text('allowed_embed_domains'),
		/*
		  Whether embeds only show on `allowed_embed_domains`. Null until the
		  owner sets it, and null reads from the list: a project that lists
		  sites is restricted, one that lists none is open. That is how the
		  projects that had a list before this column existed keep their lock
		  with no write. `isEmbedRestricted` is the one reader.
		*/
		embedRestricted: boolean('embed_restricted')
	},
	(table) => [
		index('projects_created_by_idx').on(table.createdBy),
		index('projects_organization_id_idx').on(table.organizationId),
		// What `project_members` points at, so a row cannot cross organizations.
		uniqueIndex('projects_id_organization_id_uidx').on(
			table.id,
			table.organizationId
		),
		pgPolicy('projects_select_org_member', {
			for: 'select',
			to: authenticatedRole,
			using: canAccessProject(table.id)
		}),
		pgPolicy('projects_insert_org_admin', {
			for: 'insert',
			to: authenticatedRole,
			withCheck: isOrganizationAdmin(table.organizationId)
		}),
		pgPolicy('projects_update_org_admin', {
			for: 'update',
			to: authenticatedRole,
			using: canManageProject(table.id),
			withCheck: canManageProject(table.id)
		}),
		pgPolicy('projects_delete_org_admin', {
			for: 'delete',
			to: authenticatedRole,
			using: canManageProject(table.id)
		})
	]
).enableRLS()
