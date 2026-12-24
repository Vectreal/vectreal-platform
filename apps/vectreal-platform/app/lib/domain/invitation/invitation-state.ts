import type { MembershipRole } from '../dashboard/dashboard-operations'
import type { NamedProject } from '../organization/organization-projects.server'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

/** How long an invitation can be answered after it was last sent. */
export const INVITATION_LIFETIME = 7 * DAY

/** How long an answered or expired one is kept, with its address. */
export const INVITATION_KEPT = 30 * DAY

/**
 * How many emails may go out. Counted from the rows, because the request
 * limiter forgets on every restart, and by address, so that withdrawing an
 * invitation and starting a new one gives nobody a fresh count.
 */
export const INVITATION_LIMITS = {
	/** Between two emails to one address. */
	pause: MINUTE,
	/** To one address, until it has been left alone for a week. */
	perAddress: 5,
	addressWindow: 7 * DAY,
	/** From one organization in a day. */
	perOrganization: 50,
	organizationWindow: DAY
} as const

interface InvitationDates {
	expiresAt: Date
	declinedAt: Date | null
	withdrawnAt: Date | null
	acceptedAt: Date | null
}

export type InvitationState =
	'open' | 'expired' | 'declined' | 'withdrawn' | 'accepted'

/** Worked out rather than stored, so nothing has to run when one expires. */
export function invitationState(
	{ expiresAt, declinedAt, withdrawnAt, acceptedAt }: InvitationDates,
	now = new Date()
): InvitationState {
	if (acceptedAt) return 'accepted'
	if (declinedAt) return 'declined'
	if (withdrawnAt) return 'withdrawn'
	return expiresAt > now ? 'open' : 'expired'
}

/** An address the form offers to invite, and the server then takes. */
export const INVITABLE_ADDRESS =
	/^(?:[\w'+-]+\.)*[\w'+-]+@(?:[a-z\d][a-z\d-]*\.)+[a-z]{2,}$/i

/** One on the organization page, for whoever may invite. */
export interface ListedInvitation {
	id: string
	email: string
	role: MembershipRole
	state: Exclude<InvitationState, 'accepted' | 'withdrawn'>
	emailFailed: boolean
	expiresAt: Date
	/** Who sent it, for what goes when they do. */
	invitedBy: string | null
	/** What it opens for somebody external. None are left if they were deleted. */
	projects: NamedProject[]
}
