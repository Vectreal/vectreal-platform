import { pluralize } from '@shared/utils'

import { DASHBOARD_CONFIRMATION_TOKEN } from '../../lib/domain/dashboard/dashboard-confirmation'
import { nameProjects } from '../../lib/domain/invitation/invitation-copy'

import type { DashboardConfirmationPlan } from '../../lib/domain/dashboard/dashboard-confirmation'
import type { NamedProject } from '../../lib/domain/organization/organization-projects.server'

/**
 * A destructive organization action waiting on confirmation: the copy to show,
 * and the form fields to post once the user agrees.
 */
export interface PendingOrganizationAction {
	plan: DashboardConfirmationPlan
	fields: Record<string, string>
}

/** "the private project Lounge chairs", "the private projects A and B". */
export const describePrivate = (projects: readonly NamedProject[]) =>
	`the private ${projects.length === 1 ? 'project' : 'projects'} ${nameProjects(projects.map(({ name }) => name))}`

/** `openInvitations` are the ones this person sent and nobody answered yet. */
export const leaveOrganizationAction = (
	openInvitations: number
): PendingOrganizationAction => ({
	plan: {
		tier: 'acknowledge',
		title: 'Leave this organization?',
		description: 'You lose access to everything inside it.',
		consequences: [
			'Its projects, scenes and API keys stop appearing in your dashboard',
			'Rejoining requires an invitation from an owner or admin',
			...withdrawnToo(openInvitations, 'you')
		],
		confirmLabel: 'Leave organization',
		token: null
	},
	fields: { intent: 'leave-organization' }
})

const withdrawnToo = (openInvitations: number, who: 'you' | 'they') =>
	openInvitations > 0
		? [
				`${pluralize(openInvitations, 'open invitation')} ${who} sent will be withdrawn`
			]
		: []

export function withdrawInvitationAction(
	invitationId: string,
	email: string
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Withdraw the invitation for ${email}?`,
			description: 'The link in the email stops working.',
			consequences: ['You can invite them again at any time'],
			confirmLabel: 'Withdraw invitation',
			token: null
		},
		fields: { intent: 'withdraw-invitation', invitationId }
	}
}

export function removeMemberAction(
	targetUserId: string,
	displayName: string,
	openInvitations: number
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Remove ${displayName}?`,
			description: 'They lose access to this organization immediately.',
			consequences: [
				'Their projects and scenes stay with the organization',
				'Coming back takes a new invitation',
				...withdrawnToo(openInvitations, 'they')
			],
			confirmLabel: 'Remove member',
			token: null
		},
		fields: { intent: 'remove-member', targetUserId }
	}
}

export function makeOwnerAction(
	targetUserId: string,
	displayName: string,
	openInvitations: number,
	/** Private projects the viewer opens only as owner. */
	closing: readonly NamedProject[]
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Make ${displayName} the owner?`,
			description: 'You hand over this organization and become a member.',
			consequences: [
				'You lose what only owners and admins can do, such as managing members, billing and API keys, and deleting scenes',
				'Only an owner can make you an owner again',
				...(closing.length > 0
					? [
							`You lose access to ${describePrivate(closing)}, until they add you`
						]
					: []),
				...(openInvitations > 0
					? [
							`${pluralize(openInvitations, 'open invitation')} you sent now come from them`
						]
					: [])
			],
			confirmLabel: 'Make owner',
			token: null
		},
		fields: { intent: 'make-owner', targetUserId }
	}
}

export function deleteOrganizationAction(
	organizationName: string,
	hasPaidSubscription: boolean
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'typed',
			title: `Delete organization "${organizationName}"?`,
			description: 'This removes the organization and every membership in it.',
			consequences: [
				'Every member loses access immediately',
				'API keys scoped to this organization stop working',
				...(hasPaidSubscription
					? ['Its paid subscription is canceled immediately']
					: []),
				'This cannot be undone'
			],
			confirmLabel: 'Delete organization',
			token: DASHBOARD_CONFIRMATION_TOKEN
		},
		fields: { intent: 'delete-organization' }
	}
}
