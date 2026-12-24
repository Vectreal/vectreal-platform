import type {
	AssignableRole,
	MembershipRole
} from '../dashboard/dashboard-operations'

/**
 * Whether someone who may manage members may manage this one: owners manage
 * everyone, admins only plain members and external people. Client-safe, so the
 * member list and the server share the rule.
 */
export function mayManageMember(
	actorRole: MembershipRole,
	targetRole: MembershipRole
): boolean {
	return (
		actorRole === 'owner' ||
		targetRole === 'member' ||
		targetRole === 'external'
	)
}

/**
 * Whether a person's role may change to this one. An external person becomes a
 * member first: running the organization is never one step from outside it.
 */
export function mayBecome(
	currentRole: MembershipRole,
	nextRole: AssignableRole
): boolean {
	return currentRole !== 'external' || nextRole === 'member'
}
