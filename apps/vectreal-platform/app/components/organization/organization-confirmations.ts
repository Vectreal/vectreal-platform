import { DASHBOARD_CONFIRMATION_TOKEN } from '../../lib/domain/dashboard/dashboard-confirmation'

import type { DashboardConfirmationPlan } from '../../lib/domain/dashboard/dashboard-confirmation'

/**
 * A destructive organization action waiting on confirmation: the copy to show,
 * and the form fields to post once the user agrees.
 */
export interface PendingOrganizationAction {
	plan: DashboardConfirmationPlan
	fields: Record<string, string>
}

export const LEAVE_ORGANIZATION_ACTION: PendingOrganizationAction = {
	plan: {
		tier: 'acknowledge',
		title: 'Leave this organization?',
		description: 'You lose access to everything inside it.',
		consequences: [
			'Its projects, scenes and API keys stop appearing in your dashboard',
			'Rejoining requires an invitation from an owner or admin'
		],
		confirmLabel: 'Leave organization',
		token: null
	},
	fields: { intent: 'leave-organization' }
}

export function removeMemberAction(
	targetUserId: string,
	displayName: string
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Remove ${displayName}?`,
			description: 'They lose access to this organization immediately.',
			consequences: [
				'Their projects and scenes stay with the organization',
				'Coming back takes a new invitation'
			],
			confirmLabel: 'Remove member',
			token: null
		},
		fields: { intent: 'remove-member', targetUserId }
	}
}

export function makeOwnerAction(
	targetUserId: string,
	displayName: string
): PendingOrganizationAction {
	return {
		plan: {
			tier: 'acknowledge',
			title: `Make ${displayName} the owner?`,
			description: 'You hand over this organization and become a member.',
			consequences: [
				'You lose what only owners and admins can do, such as managing members, billing and API keys, and deleting scenes',
				'Only an owner can make you an owner again'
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
