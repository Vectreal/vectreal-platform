import {
	foreignKey,
	index,
	pgTable,
	primaryKey,
	timestamp,
	uuid
} from 'drizzle-orm/pg-core'

import { organizationMemberships } from '../core/organization-memberships'
import { projects } from './projects'

/**
 * Who was added to a project. It opens the project for them when it is
 * private, and is the only way an external person opens one at all.
 *
 * Both references carry the organization, so a row can only join a project to
 * somebody in its own organization, and ends with either.
 *
 * RLS enabled with no policy, like every internal table: only the app's own
 * connection reads or writes it.
 */
export const projectMembers = pgTable(
	'project_members',
	{
		projectId: uuid('project_id').notNull(),
		organizationId: uuid('organization_id').notNull(),
		userId: uuid('user_id').notNull(),
		addedAt: timestamp('added_at', { withTimezone: true })
			.defaultNow()
			.notNull()
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.userId] }),
		foreignKey({
			name: 'project_members_project_fk',
			columns: [table.projectId, table.organizationId],
			foreignColumns: [projects.id, projects.organizationId]
		}).onDelete('cascade'),
		foreignKey({
			name: 'project_members_membership_fk',
			columns: [table.userId, table.organizationId],
			foreignColumns: [
				organizationMemberships.userId,
				organizationMemberships.organizationId
			]
		}).onDelete('cascade'),
		index('project_members_user_organization_idx').on(
			table.userId,
			table.organizationId
		)
	]
).enableRLS()
