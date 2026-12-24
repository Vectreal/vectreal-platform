import { sql } from 'drizzle-orm'
import {
	boolean,
	check,
	foreignKey,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core'

import { projects } from '../project/projects'
import { membershipRoleEnum } from './organization-memberships'
import { organizations } from './organizations'
import { users } from './users'

/**
 * Who was asked into an organization, by address, because they may have no
 * account yet. Nobody is in it before they say yes.
 *
 * What became of one is worked out from its dates, see `invitation-state.ts`.
 *
 * RLS enabled with no policy, like every internal table: only the app's own
 * connection reads or writes it.
 */
export const organizationInvitations = pgTable(
	'organization_invitations',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		organizationId: uuid('organization_id')
			.notNull()
			.references(() => organizations.id, { onDelete: 'cascade' }),
		/** In lower case, which is how addresses are compared. */
		email: text('email').notNull(),
		role: membershipRoleEnum('role').notNull(),
		/** Empty once they deleted their account. The row still counts as sent. */
		invitedBy: uuid('invited_by').references(() => users.id, {
			onDelete: 'set null'
		}),
		createdAt: timestamp('created_at', { withTimezone: true })
			.defaultNow()
			.notNull(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		/** With `sent_count`, what limits how many emails go out. */
		lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull(),
		sentCount: integer('sent_count').notNull().default(1),
		emailFailed: boolean('email_failed').notNull().default(false),
		declinedAt: timestamp('declined_at', { withTimezone: true }),
		withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
		acceptedAt: timestamp('accepted_at', { withTimezone: true }),
		acceptedBy: uuid('accepted_by').references(() => users.id, {
			onDelete: 'set null'
		})
	},
	(table) => [
		// What the projects below point at, so a row cannot cross organizations.
		unique('organization_invitations_id_organization_id_key').on(
			table.id,
			table.organizationId
		),
		// An expired one still counts: inviting the address again renews it.
		uniqueIndex('organization_invitations_unanswered_uidx')
			.on(table.organizationId, table.email)
			.where(
				sql`${table.acceptedAt} is null and ${table.declinedAt} is null and ${table.withdrawnAt} is null`
			),
		index('organization_invitations_organization_id_idx').on(
			table.organizationId
		),
		index('organization_invitations_invited_by_idx').on(table.invitedBy),
		index('organization_invitations_accepted_by_idx').on(table.acceptedBy),
		check(
			'organization_invitations_email_lower_check',
			sql`${table.email} = lower(${table.email})`
		),
		check('organization_invitations_role_check', sql`${table.role} <> 'owner'`)
	]
).enableRLS()

/** The projects an external person is invited to. */
export const organizationInvitationProjects = pgTable(
	'organization_invitation_projects',
	{
		invitationId: uuid('invitation_id').notNull(),
		organizationId: uuid('organization_id').notNull(),
		projectId: uuid('project_id').notNull()
	},
	(table) => [
		primaryKey({ columns: [table.invitationId, table.projectId] }),
		foreignKey({
			name: 'organization_invitation_projects_invitation_fk',
			columns: [table.invitationId, table.organizationId],
			foreignColumns: [
				organizationInvitations.id,
				organizationInvitations.organizationId
			]
		}).onDelete('cascade'),
		foreignKey({
			name: 'organization_invitation_projects_project_fk',
			columns: [table.projectId, table.organizationId],
			foreignColumns: [projects.id, projects.organizationId]
		}).onDelete('cascade'),
		index('organization_invitation_projects_project_idx').on(
			table.projectId,
			table.organizationId
		)
	]
).enableRLS()
