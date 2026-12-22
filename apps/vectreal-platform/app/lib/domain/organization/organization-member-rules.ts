import type { MembershipRole } from '../dashboard/dashboard-operations'

/**
 * Whether someone who may manage members may manage this one: owners manage
 * everyone, admins only plain members. Client-safe, so the member list offers
 * exactly what the server accepts.
 */
export function mayManageMember(
	actorRole: MembershipRole,
	targetRole: MembershipRole
): boolean {
	return actorRole === 'owner' || targetRole === 'member'
}
